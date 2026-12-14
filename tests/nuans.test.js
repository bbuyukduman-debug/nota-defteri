// MuseScore Dinamikler paletinin tamamı: nüans listesi, palet, çalma gücü, cresc./dim. çizgisi, MusicXML gidiş-dönüş.
import { newDoc, buildEvents, textRole, DYNAMICS } from '../js/model.js';
import { PALETTE_TABS, applyMark } from '../js/palette.js';
import { toMusicXML } from '../js/musicxml.js';
import { importMusicXML } from '../js/importxml.js';
import { renderSheet } from '../js/render.js';
let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };

const MS = ['pppppp', 'ppppp', 'pppp', 'ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff', 'ffff', 'fffff', 'ffffff',
  'fp', 'pf', 'sf', 'sfz', 'sff', 'sffz', 'sfff', 'sfffz', 'sfp', 'sfpp', 'rfz', 'rf', 'fz', 'm', 'r', 's', 'z', 'n'];
check('MuseScore listesinin tamamı', DYNAMICS, MS);
check('hepsi nüans sayılır', MS.every(t => textRole(t).kind === 'dyn'), true);
check('sözcük nüans değil', textRole('sempre').kind, 'words');
const dynTab = PALETTE_TABS.find(t => t.id === 'dyn').items;
check('palette 32 nüans', dynTab.filter(i => i.dyn).map(i => i.text), MS);
check('palette çizgi ve çatallar', dynTab.filter(i => i.kind === 'hairpin').map(i => i.label), ['cresc. - - -', 'dim. - - -', '< çatal', 'çatal >']);

const mk = () => {
  const d = newDoc();
  let x = 12;
  for (let i = 0; i < 8; i++) { d.symbols.push({ id: 'n' + i, type: 'note', staff: 0, x, heads: [{ p: 4 }], dur: 'q', dots: 0 }); x += 3; }
  return d;
};
const txt = (d, x, text) => d.symbols.push({ id: 't' + x, type: 'text', staff: 0, x, place: 'below', text });

{ // sfz yalnız altındaki notayı vurgular, sonra önceki düzey
  const d = mk(); txt(d, 12, 'p'); txt(d, 18, 'sfz');
  const v = buildEvents(d).map(e => e.vel);
  check('sfz: tek nota güçlü, sonra p', [v[0], v[1], v[2], v[3]], [0.52, 0.52, 1, 0.52]);
}
{ // fp: vuruş f, sonrası p
  const d = mk(); txt(d, 12, 'ff'); txt(d, 15, 'fp');
  const v = buildEvents(d).map(e => e.vel);
  check('fp: f vurup p sürer', [v[0], v[1], v[2]], [1, 0.92, 0.52]);
}
{ // sfpp sonrası pp; ffff ve pppp düzeyleri
  const d = mk(); txt(d, 12, 'sfpp'); txt(d, 18, 'ffff'); txt(d, 24, 'pppp');
  const v = buildEvents(d).map(e => e.vel);
  check('sfpp → pp, ffff, pppp', [v[0], v[1], v[2], v[4]], [1, 0.4, 1.12, 0.24]);
}
{ // m, r, s, z yapı harfleri çalmayı etkilemez
  const d = mk(); txt(d, 12, 'mf'); txt(d, 15, 'z');
  check('yapı harfi etkisiz', buildEvents(d).slice(0, 3).map(e => e.vel), [0.8, 0.8, 0.8]);
}
{ // dim. çizgisi niente'ye
  const d = mk(); txt(d, 12, 'f');
  d.symbols.push({ id: 'h', type: 'hairpin', staff: 0, x: 13, endX: 32, kind: 'dim', line: true, place: 'below' });
  txt(d, 33, 'n');
  const v = buildEvents(d).map(e => e.vel);
  check('dim. çizgisi azalarak n\'ye', v[2] < v[1] && v[4] < v[3] && v[6] < 0.2, true);
}
{ // paletten cresc. çizgisi
  const d = mk(); d.nextId = 50;
  applyMark(d, dynTab.find(i => i.line && i.hair === 'cresc'), { staff: 0, x: 15 }, () => 'h1');
  const h = d.symbols.at(-1);
  check('çizgi sembolü', [h.type, h.kind, h.line, h.endX - h.x], ['hairpin', 'cresc', true, 8]);
  const svg = renderSheet(d, 80, {}).staffSvgs.join('');
  check('çizgi çizilir: cresc. ve kesik çizgi', /cresc\./.test(svg) && /stroke-dasharray="0\.45 0\.45"/.test(svg), true);
}
{ // MusicXML: MusicXML'de öğesi olmayan nüans other-dynamics; çizgi words + dashes; geri okunur
  const d = mk(); txt(d, 12, 'sff'); txt(d, 18, 'sfz'); txt(d, 24, 'r');
  d.symbols.push({ id: 'h', type: 'hairpin', staff: 0, x: 13, endX: 20, kind: 'dim', line: true, place: 'below' });
  d.symbols.push({ id: 'h2', type: 'hairpin', staff: 0, x: 25, endX: 32, kind: 'cresc', place: 'below' });
  const xml = toMusicXML(d);
  check('sff → other-dynamics', /<other-dynamics>sff<\/other-dynamics>/.test(xml), true);
  check('sfz kendi öğesi', /<dynamics><sfz\/><\/dynamics>/.test(xml), true);
  check('dim. çizgisi words + dashes', /<words font-style="italic">dim\.<\/words><\/direction-type><direction-type><dashes type="start"/.test(xml) && /<dashes type="stop"/.test(xml), true);
  const r = importMusicXML(xml, 60).doc;
  const texts = r.symbols.filter(s => s.type === 'text').map(s => s.text).sort();
  check('nüanslar geri okunur', texts, ['r', 'sff', 'sfz']);
  const hs = r.symbols.filter(s => s.type === 'hairpin').map(s => [s.kind, !!s.line, s.endX > s.x + 1]);
  check('çizgi ve çatal geri okunur', hs, [['dim', true, true], ['cresc', false, true]]);
}

console.log(`nuans: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
