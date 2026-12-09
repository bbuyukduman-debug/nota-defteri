// PDF yazıcı testi: başlık, sayfa sayısı ve xref konumları doğru (sayfalar tam sayfa görüntü).
import { buildPdf, inkBounds } from '../js/pdf.js';
let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };
const img = { data: new Uint8Array([120, 156, 1, 2, 0, 253, 255, 255, 255, 0, 255, 2, 0, 1]), filter: 'FlateDecode', cs: 'DeviceGray' };
const blob = buildPdf([img, img], 1, 2, 'Şarkı');
const buf = new Uint8Array(await blob.arrayBuffer());
const txt = new TextDecoder('latin1').decode(buf);
// resim kırpma: beyaz olmayan piksellerin sınırı
{
  const w = 5, h = 4, px = new Uint8ClampedArray(w * h * 4).fill(255);
  const dot = (x, y) => { const i = (y * w + x) * 4; px[i] = px[i + 1] = px[i + 2] = 0; };
  dot(1, 1); dot(3, 2);
  check('mürekkep sınırları', inkBounds(px, w, h), { x0: 1, y0: 1, x1: 3, y1: 2 });
  check('boş tuval', inkBounds(new Uint8ClampedArray(16).fill(255), 2, 2), null);
}
check('PDF başlığı', txt.slice(0, 8), '%PDF-1.4');
check('ikili işaret satırı', [...buf.slice(10, 14)], [0xE2, 0xE3, 0xCF, 0xD3]);
check('iki sayfa', (txt.match(/\/Type \/Page /g) || []).length, 2);
check('sayfa sayısı', /\/Count (\d+)/.exec(txt)[1], '2');
const start = +/startxref\n(\d+)/.exec(txt)[1];
check('startxref xref\'i gösteriyor', txt.slice(start, start + 4), 'xref');
const offs = [...txt.slice(start).matchAll(/^(\d{10}) 00000 n $/gm)].map(m => +m[1]);
check('her nesnenin konumu doğru', offs.every((o, i) => txt.slice(o).startsWith(`${i + 1} 0 obj`)), true);
check('görüntü uzunluğu', [...txt.matchAll(/\/Subtype \/Image [^>]*\/Length (\d+)/g)].map(m => +m[1]), [14, 14]);
check('başlık UTF-16', /\/Title <FEFF015E/.test(txt), true);
check('A4 sayfa', /\/MediaBox \[0 0 595\.28 841\.89\]/.test(txt), true);
console.log(`\n${pass} geçti, ${fail} kaldı`);
process.exit(fail ? 1 : 0);
