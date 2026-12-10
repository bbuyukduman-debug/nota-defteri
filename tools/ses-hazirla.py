#!/usr/bin/env python3
"""Çalgı örneklerini uygulamaya hazırlar: tek kanal, başı kırpılmış, döngülü (çapraz geçişli), gürlüğü eşitlenmiş FLAC.

Kullanım: python3 tools/ses-hazirla.py <kaynak-klasör> <çıkış-klasör> <ad> <kaynak> <lisans>
Kaynak klasörde notaların adlarıyla WAV dosyaları (G3.wav, A3.wav, C4.wav ...) bulunur.
Her örneğin gerçek perdesi ölçülür (sent sapması index.json'a yazılır), böylece koma perdeleri tam çalınır.
Gerekenler: numpy, ffmpeg.
"""
import json, os, subprocess, sys
import numpy as np

SR = 44100
LEN = 3.6          # saniye: örneğin uzunluğu (döngü sonu)
LOOP_START = 1.3   # saniye: döngü başı (yay oturduktan sonra)
XFADE = 0.35       # saniye: döngü sonunda çapraz geçiş
NAMES = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}


def midi_of(name):
    return 12 * (int(name[-1]) + 1) + NAMES[name[0]] + (1 if '#' in name else 0)


def read(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).astype(np.float64)


def pitch(x, f_nom):
    """Özilinti ile temel frekans (beklenen perdenin çevresinde arar)"""
    lo, hi = int(SR / (f_nom * 1.15)), int(SR / (f_nom / 1.15)) + 2
    x = x - x.mean()
    n = len(x)
    spec = np.fft.rfft(x, 2 * n)
    ac = np.fft.irfft(spec * np.conj(spec))[:n]
    lag = lo + int(np.argmax(ac[lo:hi]))
    a, b, c = ac[lag - 1], ac[lag], ac[lag + 1]
    off = (a - c) / (2 * (a - 2 * b + c))
    return SR / (lag + off)


def main():
    src, out, name, source, lic = sys.argv[1:6]
    os.makedirs(out, exist_ok=True)
    notes = []
    for fn in sorted(os.listdir(src), key=lambda f: midi_of(f[:-4])):
        if not fn.endswith('.wav'):
            continue
        nn = fn[:-4]
        midi = midi_of(nn)
        x = read(os.path.join(src, fn))
        peak = np.max(np.abs(x))
        on = int(np.argmax(np.abs(x) > peak * 0.01))
        x = x[max(0, on - int(0.004 * SR)):]
        n = int(LEN * SR)
        x = x[:n].copy()
        # perde: oturmuş bölümde birkaç pencerenin ortancası (vibratonun ortası)
        f_nom = 440 * 2 ** ((midi - 69) / 12)
        fs = [pitch(x[int(t * SR):int(t * SR) + 8192], f_nom) for t in (0.6, 0.9, 1.2, 1.5, 1.8, 2.1, 2.4)]
        cents = 1200 * np.log2(np.median(fs) / f_nom)
        # döngü: [LOOP_START, LEN); sondaki XFADE, döngü başından öncesiyle eşit güçte karışır
        l0, l1, xf = int(LOOP_START * SR), n, int(XFADE * SR)
        w = np.linspace(0, 1, xf)
        x[l1 - xf:l1] = x[l1 - xf:l1] * np.sqrt(1 - w) + x[l0 - xf:l0] * np.sqrt(w)
        # gürlük: oturmuş bölümün RMS'i eşitlenir
        rms = np.sqrt(np.mean(x[int(0.5 * SR):l1] ** 2))
        x = x * (0.2 / rms)
        x = np.clip(x, -1, 1)
        pcm = (x * 32767).astype('<i2').tobytes()
        path = os.path.join(out, nn + '.flac')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', '-',
                        '-compression_level', '12', path], input=pcm, check=True)
        notes.append({'file': nn + '.flac', 'midi': midi, 'cents': round(float(cents), 1),
                      'loopStart': LOOP_START, 'loopEnd': round(l1 / SR, 4)})
        print(nn, f'{cents:+.1f} sent', os.path.getsize(path) // 1024, 'KB')
    with open(os.path.join(out, 'index.json'), 'w') as f:
        json.dump({'name': name, 'source': source, 'license': lic, 'sampleRate': SR, 'notes': notes}, f, ensure_ascii=False, indent=1)


if __name__ == '__main__':
    main()
