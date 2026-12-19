"""icons/ içindeki PWA simgelerinden Android başlatıcı simgelerini ve açılış görsellerini üretir.
Kullanım: python3 tools/android-simgeler.py  (simge değişince yeniden çalıştırın)"""
from pathlib import Path
from PIL import Image, ImageDraw

KOK = Path(__file__).resolve().parent.parent
RES = KOK / 'android/app/src/main/res'
ZEMIN = (255, 253, 247, 255)  # #fffdf7, manifest background_color
simge = Image.open(KOK / 'icons/icon-512.png').convert('RGBA')
maskeli = Image.open(KOK / 'icons/icon-maskable-512.png').convert('RGBA')
OLCEK = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}

for ad, k in OLCEK.items():
    d = RES / f'mipmap-{ad}'
    n = round(48 * k)
    kare = Image.new('RGBA', (n, n), ZEMIN)
    kare.alpha_composite(simge.resize((n, n), Image.LANCZOS))
    kare.save(d / 'ic_launcher.png')
    m = Image.new('L', (n * 4, n * 4), 0)
    ImageDraw.Draw(m).ellipse((0, 0, n * 4 - 1, n * 4 - 1), fill=255)
    yuv = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    yuv.paste(kare, (0, 0), m.resize((n, n), Image.LANCZOS))
    yuv.save(d / 'ic_launcher_round.png')
    maskeli.resize((round(108 * k),) * 2, Image.LANCZOS).save(d / 'ic_launcher_foreground.png')
    for yon in ('port', 'land'):
        p = RES / f'drawable-{yon}-{ad}' / 'splash.png'
        w, h = Image.open(p).size
        s = Image.new('RGBA', (w, h), ZEMIN)
        t = round(min(w, h) * 0.3)
        s.alpha_composite(simge.resize((t, t), Image.LANCZOS), ((w - t) // 2, (h - t) // 2))
        s.convert('RGB').save(p)
s = Image.new('RGB', (480, 320), ZEMIN[:3])
s.paste(simge.resize((96, 96), Image.LANCZOS), (192, 112), simge.resize((96, 96), Image.LANCZOS))
s.save(RES / 'drawable/splash.png')
print('Android simgeleri hazır')
