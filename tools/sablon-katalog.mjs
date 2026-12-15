// Kullanıcının MuseScore şablonlarından (Çok Partili Yazım Şablonları/) js/scoretemplates.js kataloğunu üretir.
// Şablon klasörü depoya girmez; bu betik yalnız katalog güncellenirken çalıştırılır:
//   node tools/sablon-katalog.mjs "Çok Partili Yazım Şablonları"
// Her şablondan yalnız yapı alınır: partiler (Türkçe çalgı adlarıyla), porteler, ayraçlar ve göçüren çalgıların
// porte başı donanımları. Sus, ölçü çizgisi ve ölçü işareti alınmaz (eser boş açılır).
import { readFileSync, writeFileSync } from 'fs';
import { importMuseScore } from '../js/importmscx.js';
import { instrument } from '../js/instruments.js';

const root = process.argv[2] || 'Çok Partili Yazım Şablonları';
// sıra ve kapsam (SATB Kapalı Partisyon: porte başına iki ses; S/A ve T/B birer parti)
const LIST = [
  ['Genel', ['Sol Anahtarı', 'Fa Anahtarı', 'Birleşik Dizek']],
  ['Oda Müziği', ['Yaylı Dörtlüsü', 'Nefesli Dörtlüsü', 'Nefesli Beşlisi', 'Bakır Üflemeliler Dörtlüsü', 'Bakır Üflemeliler Beşlisi']],
  ['Koral', ['SATB', 'SATB Kapalı Partisyon', 'SATB+Piyano']],
  ['Orkestral', ['Yaylı Orkestrası', 'Klasik Orkestra', 'Senfoni Orkestrası']],
];
const SINGLE = { 'Sol Anahtarı': 'treble', 'Fa Anahtarı': 'bass' };

// "Violin I" → "Keman I", "Flutes" → "Flüt", "Clarinet in B♭ 2" → "Klarnet (Si♭) 2"
function trName(p) {
  const ins = instrument(p.instr);
  const m = /\s((?:\d+|I{1,3}|IV)(?: & \d+)?)$/.exec(p.name || '');
  const suf = m ? ' ' + m[1].replace(' & ', ', ') : '';
  return { name: ins.name + suf, abbr: ins.abbr + suf };
}

const out = [];
for (const [cat, names] of LIST) for (const name of names) {
  if (SINGLE[name]) {
    out.push({ cat, name, parts: [{ id: 'p1', instr: 'melodi', name: '', abbr: '' }], staves: [{ clef: SINGLE[name], part: 'p1' }], groups: [], keysigs: [] });
    continue;
  }
  const b = readFileSync(`${root}/${cat}/${name}.mscz`);
  const { doc, warnings } = await importMuseScore('a.mscz', b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), 60);
  if (doc.layout !== 'scroll' || !doc.parts) throw new Error(name + ': çok partili okunamadı');
  const parts = doc.parts.map(p => {
    const q = { id: p.id, instr: p.instr, ...trName(p) };
    if (p.transpose) q.transpose = p.transpose;
    if (p.program != null && p.program !== instrument(p.instr).program) q.program = p.program;
    return q;
  });
  const keysigs = doc.symbols.filter(s => s.type === 'keysig').map(({ staff, x, accs }) => ({ staff, x, accs }));
  out.push({ cat, name, parts, staves: doc.staves, groups: doc.groups, keysigs });
  if (warnings.length) console.log(name + ': ' + warnings.join(' '));
}
// elle eklenen şablonlar (MuseScore dosyasından gelmez)
// usûl yazımı: vurmalı anahtarı, iki çizgili porte; düm üst çizgide (sap yukarı), tek/te/ke alt çizgide (sap aşağı)
out.push({ cat: 'Türk Müziği', name: 'Usûl Yazımı', parts: [{ id: 'p1', instr: 'usul', name: '', abbr: '' }], staves: [{ clef: 'perc', part: 'p1', lines: 2 }], groups: [], keysigs: [] });

const body = out.map(t => '  ' + JSON.stringify(t)).join(',\n');
writeFileSync(new URL('../js/scoretemplates.js', import.meta.url), `// Yeni eser → Şablondan: hazır partisyon kadroları (kullanıcının MuseScore şablonlarından).
// tools/sablon-katalog.mjs ile üretilir; elle düzenlemeyin.
// Her şablon: { cat, name, parts, staves, groups, keysigs } (biçim için bkz. model.js ensureParts).
// keysigs: göçüren çalgıların Do'daki partisyona göre porte başı donanımı.

export const SCORE_TEMPLATES = [
${body},
];

/** Şablon kategorileri, sırasıyla */
export const TEMPLATE_CATS = [...new Set(SCORE_TEMPLATES.map(t => t.cat))];

/** Şablondan boş eser: base (newDoc('scroll') ile açılmış belge) yerinde doldurulur */
export function applyTemplate(base, t) {
  const c = JSON.parse(JSON.stringify(t));
  base.parts = c.parts;
  base.staves = c.staves;
  base.groups = c.groups;
  base.symbols = c.keysigs.map(k => ({ id: 's' + (base.nextId++), type: 'keysig', ...k }));
  return base;
}
`);
console.log(out.length + ' şablon yazıldı');
