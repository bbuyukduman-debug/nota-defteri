# tools/tarama-olcum.py çıktısının özeti: tire başların boy/açı dağılımı, tanıyıcı sınıf eşiklerine göre (bkz. classifyPart)
import json, sys, math, numpy as np
src = {}
for l in open(sys.argv[1]):
    r = json.loads(l)
    if not r.get('bas'): continue
    f = r['file'].split('/')[-1]
    g = f.split('-')[0].split('_')[0]  # kaynak: dosya adının ilk parçası
    src.setdefault(g, []).extend([(b, r['kalem']) for b in r['bas']])
for g in src:
    rows = []
    for b, k in src[g]:
        if b['en'] / b['boy'] > 0.6: continue  # tire olmayan (yuvarlak/dolu) başları ayır
        Lc = max(0.2, b['boy'] - k)
        a = abs(b['aci']); w = Lc * math.cos(math.radians(a)); h = Lc * math.sin(math.radians(a))
        rows.append((Lc, max(w, h), a, b['sapBoy'], b['sapEgim']))
    if not rows: continue
    R = np.array(rows)
    print(f'== {g}: tire baş n={len(R)} / {len(src[g])}')
    pc = lambda c: ' / '.join(f'{v:.2f}' for v in np.percentile(R[:, c], [10, 25, 50, 75, 90]))
    print(' uzunluk (orta çizgi)', pc(0)); print(' kutu maxDim        ', pc(1)); print(' |açı|              ', pc(2)); print(' sap boyu           ', pc(3))
    md = R[:, 1]
    print(' maxDim ≤0.8: %.0f%%  0.8–1.1: %.0f%%  1.1–1.3: %.0f%%  >1.3: %.0f%%' % tuple(100 * np.mean(c) for c in [md <= .8, (md > .8) & (md <= 1.1), (md > 1.1) & (md <= 1.3), md > 1.3]))
    a = R[:, 2]
    print(' açı sınıfı: hline(<35) %.0f%%  diag(35–62) %.0f%%  short(>62) %.0f%%' % tuple(100 * np.mean(c) for c in [a < 35, (a >= 35) & (a <= 62), a > 62]))
