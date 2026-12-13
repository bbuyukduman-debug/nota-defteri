"""El yazması nota taramalarından tire/dolu baş ve sap ölçüleri (porte aralığı birimiyle).
Taramada kalem izi yoktur; yalnız şekil oranları çıkar (baş boyu, eğimi, sap boyu, başın sap ucuna göre yeri).
Kullanım: pip install opencv-python-headless numpy
  pdftoppm -r 150 -png tarama.pdf sayfa   (porte aralığı ~40 piksel olacak çözünürlük)
  python3 -I tools/tarama-olcum.py [--dbg=klasör] sayfa-*.png > olcumler.jsonl
  python3 -I tools/tarama-ozet.py olcumler.jsonl
  node tools/tarama-sahte-iz.mjs olcumler.jsonl   (ölçülen geometriden sahte iz → tanıyıcı)
Kaynak taramalar (El Yazım Kütüphanesi/) depoya girmez."""
import sys, json, math
import numpy as np, cv2


def load(path):
    g = cv2.imread(path, cv2.IMREAD_GRAYSCALE).astype(np.float32)
    bg = cv2.GaussianBlur(cv2.dilate(g, np.ones((25, 25), np.uint8)), (0, 0), 25)
    n = np.clip(g / np.maximum(bg, 1) * 255, 0, 255).astype(np.uint8)  # aydınlatmayı düzle
    return n


def staff(n):
    """Porte çizgilerini bul: yatay açma + satır izdüşümü, şeritler hâlinde (fotoğraf eğikliği)."""
    H, W = n.shape
    light = (n < 215).astype(np.uint8)
    hk = cv2.getStructuringElement(cv2.MORPH_RECT, (max(30, W // 25), 1))
    lines = cv2.morphologyEx(light, cv2.MORPH_OPEN, hk)
    strips, gaps = 6, []
    for i in range(strips):
        x0, x1 = i * W // strips, (i + 1) * W // strips
        prof = lines[:, x0:x1].sum(1).astype(float)
        if prof.max() == 0: continue
        pk = [y for y in range(1, H - 1) if prof[y] > 0.35 * (x1 - x0) and prof[y] >= prof[y - 1] and prof[y] >= prof[y + 1]]
        # yakın tepeleri birleştir
        m = []
        for y in pk:
            if m and y - m[-1][-1] <= 2: m[-1].append(y)
            else: m.append([y])
        c = [sum(a) / len(a) for a in m]
        d = np.diff(c)
        gaps += [x for x in d if 6 < x < 80]
    if not gaps: return None, lines
    # en sık aralık
    hist = np.histogram(gaps, bins=np.arange(6, 81, 1))
    s0 = hist[1][np.argmax(hist[0])]
    s = float(np.median([g for g in gaps if abs(g - s0) <= 1.5]))
    return s, lines


def line_kernels(L, angles):
    ks = []
    for a in angles:
        r = math.radians(a)
        sz = int(L) | 1
        k = np.zeros((sz, sz), np.uint8)
        c = sz // 2
        dx, dy = math.sin(r) * c, math.cos(r) * c
        cv2.line(k, (int(round(c - dx)), int(round(c - dy))), (int(round(c + dx)), int(round(c + dy))), 1, 1)
        ks.append(k)
    return ks


def measure(path, dbg=None):
    n = load(path)
    s, lines = staff(n)
    if not s: return {'file': path, 'err': 'porte yok'}
    th,_ = cv2.threshold(n, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    ink = (n < min(th, 170)).astype(np.uint8)
    # çizgi kalınlığı: yatay çizgi maskesindeki dikey koşuların ortancası
    runs = []
    for xc in range(lines.shape[1] // 10, lines.shape[1], lines.shape[1] // 10):
        col = lines[:, xc]; d = np.diff(np.concatenate([[0], col, [0]]).astype(int))
        st, en = np.nonzero(d == 1)[0], np.nonzero(d == -1)[0]
        runs += list(en - st)
    lt = max(1, int(np.median(runs))) if runs else max(1, int(round(s * 0.12)))
    # porte çizgisini sil: yalnız çizgi kalınlığındaki dikey koşular
    lmask = cv2.dilate(lines, np.ones((lt + 2, 1), np.uint8))
    vthin = ink - cv2.morphologyEx(ink, cv2.MORPH_OPEN, np.ones((lt + 3, 1), np.uint8))
    ink2 = ink.copy(); ink2[(lmask > 0) & (vthin > 0)] = 0
    # saplar: dikeye ±18° düz çizgi, ≥ 2 aralık
    stems = np.zeros_like(ink2)
    for k in line_kernels(1.7 * s, range(-18, 19, 3)):
        stems |= cv2.morphologyEx(ink2, cv2.MORPH_OPEN, k)
    nS, labS, stS, _ = cv2.connectedComponentsWithStats(stems, 8)
    rest = ink2.copy(); rest[cv2.dilate(stems, np.ones((3, 3), np.uint8)) > 0] = 0
    nR, labR, stR, cenR = cv2.connectedComponentsWithStats(rest, 8)
    ends = []
    for i in range(1, nS):
        x, y, w, h, a = stS[i]
        if h < 1.8 * s or h > 6 * s or w > 1.2 * s: continue
        ends.append((i, x + w / 2, y)); ends.append((i, x + w / 2, y + h))
    def nstems(j):
        jx, jy, jw, jh, ja = stR[j]
        return len({i for i, ex, ey in ends if jx - 0.4 * s <= ex <= jx + jw + 0.4 * s and jy - 0.4 * s <= ey <= jy + jh + 0.4 * s})
    zone = cv2.dilate(lines, np.ones((int(3.2 * s) * 2 + 1, int(2 * s) * 2 + 1), np.uint8))
    out = []
    pw = []
    for i in range(1, nS):
        x, y, w, h, a = stS[i]
        if h < 1.8 * s or h > 6 * s or w > 1.2 * s: continue
        ys, xs = np.nonzero(labS[y:y + h, x:x + w] == i)
        pw.append(a / h)
        # uçlar
        top = (xs[ys < 3].mean() + x, y); bot = (xs[ys > h - 4].mean() + x, y + h)
        slant = math.degrees(math.atan2(bot[0] - top[0], h))
        cands = []
        for end, ex in (('alt', bot), ('ust', top)):
            r = int(s * 0.9)
            x0, y0 = max(0, int(ex[0] - 1.6 * s)), max(0, int(ex[1] - r))
            sub = labR[y0:int(ex[1] + r), x0:int(ex[0] + 1.6 * s)]
            for j in np.unique(sub):
                if j == 0: continue
                jx, jy, jw, jh, ja = stR[j]
                if max(jw, jh) > 2.6 * s or ja < 0.08 * s * s: continue
                # baş sapın ucunda olmalı: yukarı sap → baş altta solda, aşağı sap → üstte sağda (ya da ortada)
                cy = cenR[j][1]
                if end == 'alt' and cy < ex[1] - 0.9 * s: continue
                if end == 'ust' and cy > ex[1] + 0.9 * s: continue
                ys3, xs3 = np.nonzero(labR[jy:jy + jh, jx:jx + jw] == j)
                dmin = np.min(np.hypot(xs3 + jx - ex[0], ys3 + jy - ex[1])) / s
                if dmin > 0.4: continue
                cands.append((end, j, dmin))
        # her uç için en büyük aday
        best = {}
        dist = {}
        for end, j, dm in cands:
            if end not in best or dm < dist[end]: best[end] = j; dist[end] = dm
        if len(best) == 2:
            # iki uçta da aday: bayrak/kiriş artığı olmayan, daha tıknaz olanı baş say
            ka = lambda j: max(stR[j][2], stR[j][3]) ** 2 / max(stR[j][4], 1)
            e = min(best, key=lambda e: ka(best[e]))
            best = {e: best[e]}
        for end, j in best.items():
            # başka bir sapa da değiyorsa kiriştir
            jx, jy, jw, jh, ja = stR[j]
            if jw > 1.7 * s or nstems(j) >= 2: continue
            ys2, xs2 = np.nonzero(labR == j) if False else np.nonzero(labR[jy:jy + jh, jx:jx + jw] == j)
            P = np.stack([xs2 + jx, ys2 + jy], 1).astype(float)
            m = P.mean(0); C = np.cov((P - m).T)
            ev, evec = np.linalg.eigh(C)
            v = evec[:, 1]
            u = (P - m) @ v; t = (P - m) @ evec[:, 0]
            Lmaj = u.max() - u.min() + 1; Lmin = t.max() - t.min() + 1
            ang = math.degrees(math.atan2(-v[1], v[0]))
            if ang > 90: ang -= 180
            if ang < -90: ang += 180
            ex = bot if end == 'alt' else top
            if not zone[int(m[1]), int(m[0])]: continue
            out.append({'j': int(j), 'd': float(dist[end]), 'uc': end, 'boy': Lmaj / s, 'en': Lmin / s, 'aci': ang, 'alan': ja / s / s,
                        'sapBoy': h / s, 'sapEgim': slant, 'dx': (m[0] - ex[0]) / s, 'dy': (m[1] - ex[1]) / s,
                        'box': [int(jx), int(jy), int(jw), int(jh)], 'sap': [int(x), int(y), int(w), int(h)]})
    blobs = []
    for j in range(1, nR):
        jx, jy, jw, jh, ja = stR[j]
        cx, cy = cenR[j]
        if not zone[int(cy), int(cx)]: continue
        md = max(jw, jh) / s
        if md < 0.5 or md > 2.0 or ja / (jw * jh) < 0.5: continue
        blobs.append({'w': jw / s, 'h': jh / s, 'alan': ja / s / s})
    keep = {}
    for o in out:
        if o['j'] not in keep or o['d'] < keep[o['j']]['d']: keep[o['j']] = o
    out = list(keep.values())
    penw = float(np.median(pw)) / s if pw else None
    if dbg:
        im = cv2.cvtColor(n, cv2.COLOR_GRAY2BGR)
        im[stems > 0] = (255, 120, 0)
        for o in out:
            x, y, w, h = o['box']
            cv2.rectangle(im, (x, y), (x + w, y + h), (0, 0, 255) if o['uc'] == 'alt' else (0, 160, 0), 2)
        cv2.imwrite(dbg, im)
    return {'file': path, 's': s, 'cizgi': lt, 'kalem': penw, 'bas': out, 'leke': blobs}


if __name__ == '__main__':
    dbg = next((a.split('=', 1)[1] for a in sys.argv[1:] if a.startswith('--dbg=')), None)
    for p in [a for a in sys.argv[1:] if not a.startswith('--')]:
        r = measure(p, dbg and dbg + '/' + p.replace('\\', '/').split('/')[-1].rsplit('.', 1)[0] + '.png')
        print(json.dumps(r, ensure_ascii=False))
