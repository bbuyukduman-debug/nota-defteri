#!/usr/bin/env python3
"""Çalgı örneklerini uygulamaya hazırlar: tek kanal, başı kırpılmış, gürlüğü eşitlenmiş FLAC.
Uzun sesli çalgılarda çapraz geçişli döngü; tek vuruşlularda (piyano, arp, glockenspiel) sönümlü tek parça.

Kullanım:
  python3 tools/ses-hazirla.py <kaynak> <çıkış> <ad> <kaynak-adresi> <lisans> [--oneshot SN] [--len SN] [--loop SN]
Kaynak klasörde WAV dosyaları nota adıyla (G3.wav, F#4.wav) ya da MIDI numarasıyla (55.wav) durur.
Adlandırmada oktav kayması olabilir (VSCO setlerinde sık): her örneğin gerçek perdesi ölçülür, setin oktav kayması
çoğunluğa göre bulunur ve sent sapması index.json'a yazılır; böylece koma perdeleri tam çalınır.
Gerekenler: numpy, ffmpeg.
"""
import argparse, json, os, subprocess
from collections import Counter
import numpy as np

SR = 44100
NAMES = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}
LETTERS = ['C', 'Cs', 'D', 'Ds', 'E', 'F', 'Fs', 'G', 'Gs', 'A', 'As', 'B']  # '#' adreste parça işaretidir: diyez 's'


def midi_of(name):
    if name.lstrip('-').isdigit():
        return int(name)
    try:
        return float(name)
    except ValueError:
        pass
    return 12 * (int(name[-1]) + 1) + NAMES[name[0]] + (1 if '#' in name else 0)


def name_of(midi):
    return LETTERS[midi % 12] + str(midi // 12 - 1)


def read(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float64 if False else np.float32).astype(np.float64)


def autocorr(x):
    x = x - x.mean()
    n = len(x)
    spec = np.fft.rfft(x, 2 * n)
    ac = np.fft.irfft(spec * np.conj(spec))[:n]
    # yanlılığı düzelt (uzun gecikmelerde örtüşme az)
    ac = ac / np.arange(n, 0, -1)
    return ac / ac[0] if ac[0] > 0 else ac


def peak_near(ac, f):
    """f çevresinde (±6%) özilinti tepesi: (değer, kesirli gecikme)"""
    lo, hi = int(SR / (f * 1.06)), int(SR / (f / 1.06)) + 2
    if hi + 1 >= len(ac) or lo < 2:
        return -1, None
    lag = lo + int(np.argmax(ac[lo:hi]))
    a, b, c = ac[lag - 1], ac[lag], ac[lag + 1]
    d = a - 2 * b + c
    off = (a - c) / (2 * d) if d != 0 else 0
    return b, lag + off


def windows(x, t0, step, count, size=8192):
    for k in range(count):
        s = int((t0 + k * step) * SR)
        if s + size <= len(x):
            yield x[s:s + size]


def octave_shift(x, f_nom, t0):
    """Adın gösterdiğine göre kaç oktav kayık: güçlü tepelerden en tizini seçer (pes oktav da tepe verir)"""
    scores = {}
    for sh in (-1, 0, 1, 2):
        vals = [peak_near(autocorr(w), f_nom * 2 ** sh)[0] for w in windows(x, t0, 0.15, 4)]
        scores[sh] = float(np.median(vals)) if vals else -1
    best = max(scores.values())
    return max(sh for sh, v in scores.items() if v >= 0.85 * best), scores


def measure(x, f, t0):
    fs = []
    for w in windows(x, t0, 0.2, 8):
        v, lag = peak_near(autocorr(w), f)
        if lag:
            fs.append(SR / lag)
    return float(np.median(fs))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('src'); ap.add_argument('out'); ap.add_argument('name'); ap.add_argument('source'); ap.add_argument('license')
    ap.add_argument('--oneshot', type=float, default=0, help='tek vuruşlu: örnek uzunluğu (sn), döngü yok')
    ap.add_argument('--len', type=float, default=3.6, help='döngülü: örnek uzunluğu = döngü sonu (sn)')
    ap.add_argument('--loop', type=float, default=1.3, help='döngülü: döngü başı (sn)')
    ap.add_argument('--xfade', type=float, default=0.35)
    ap.add_argument('--shift', type=int, default=None, help='oktav kayması (verilmezse ölçülür)')
    ap.add_argument('--exact', action='store_true', help='dosya adı ölçülmüş (kesirli) MIDI perdesidir (41.45.wav) ya da '
                    'perdesiz vurmalının GM tuşudur: perde ölçülmez (timpani, zil)')
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)
    files = sorted((f for f in os.listdir(a.src) if f.endswith('.wav')), key=lambda f: midi_of(f[:-4]))
    data = []
    for fn in files:
        x = read(os.path.join(a.src, fn))
        peak = np.max(np.abs(x))
        on = int(np.argmax(np.abs(x) > peak * 0.01))
        x = x[max(0, on - int(0.004 * SR)):]
        data.append((fn, midi_of(fn[:-4]), x))
    t0 = 0.08 if a.oneshot else 0.6
    if a.exact:
        shift = 0
    elif a.shift is None:
        shifts = []
        for fn, m, x in data:
            sh, sc = octave_shift(x, 440 * 2 ** ((m - 69) / 12), t0)
            shifts.append(sh)
        shift = Counter(shifts).most_common(1)[0][0]
        odd = [(fn, sh) for (fn, _, _), sh in zip(data, shifts) if sh != shift]
        print(f'oktav kayması: {shift:+d}' + (f' (aykırı: {odd})' if odd else ''))
    else:
        shift = a.shift
    notes = []
    for fn, m0, x in data:
        if a.exact:
            midi = int(round(m0))
            cents = (m0 - midi) * 100
        else:
            midi = m0 + 12 * shift
            f_nom = 440 * 2 ** ((midi - 69) / 12)
            cents = 1200 * np.log2(measure(x, f_nom, t0) / f_nom)
        if not a.exact and abs(cents) > 50:  # dosya adı bir yarım ses yanlış: ölçülen perdeye göre adlandır
            k = int(round(cents / 100))
            print(f'  düzeltme: {fn} {k:+d} yarım ses')
            midi += k
            cents -= 100 * k
        if a.oneshot:
            n = min(len(x), int(a.oneshot * SR))
            x = x[:n].copy()
            fade = int(0.3 * SR)
            if n > fade:
                x[n - fade:] *= np.linspace(1, 0, fade) ** 2
            ref = np.sqrt(np.mean(x[:int(0.4 * SR)] ** 2))
            entry = {}
        else:
            n = int(a.len * SR)
            if len(x) < n:
                raise SystemExit(f'{fn}: örnek kısa ({len(x) / SR:.2f} sn < {a.len} sn)')
            x = x[:n].copy()
            # döngü bölgesi oturmuş seste mi: sondaki gürlük ortadakinden çok düşükse uyar
            mid = np.sqrt(np.mean(x[int(0.5 * SR):int(1.0 * SR)] ** 2))
            tail = np.sqrt(np.mean(x[n - int(0.4 * SR):n] ** 2))
            if tail < 0.5 * mid:
                print(f'  uyarı: {fn} döngü sonunda ses sönüyor ({20 * np.log10(tail / mid):.1f} dB)')
            l0, xf = int(a.loop * SR), int(a.xfade * SR)
            w = np.linspace(0, 1, xf)
            x[n - xf:n] = x[n - xf:n] * np.sqrt(1 - w) + x[l0 - xf:l0] * np.sqrt(w)
            ref = np.sqrt(np.mean(x[int(0.5 * SR):n] ** 2))
            entry = {'loopStart': a.loop, 'loopEnd': round(n / SR, 4)}
        x = np.clip(x * (0.2 / ref), -1, 1)
        nn = name_of(midi)
        path = os.path.join(a.out, nn + '.flac')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', '-',
                        '-compression_level', '12', path], input=(x * 32767).astype('<i2').tobytes(), check=True)
        notes.append({'file': nn + '.flac', 'midi': midi, 'cents': round(float(cents), 1), **entry})
        print(nn, f'{cents:+.1f} sent', os.path.getsize(path) // 1024, 'KB')
    with open(os.path.join(a.out, 'index.json'), 'w') as f:
        json.dump({'name': a.name, 'source': a.source, 'license': a.license, 'sampleRate': SR,
                   'oneshot': bool(a.oneshot), 'notes': notes}, f, ensure_ascii=False, indent=1)


if __name__ == '__main__':
    main()
