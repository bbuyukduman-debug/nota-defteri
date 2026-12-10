// Yeni eser → Özel: kullanıcının seçtiği çalgılardan partisyon şablonu (şablon biçimi: scoretemplates.js).
// Partiler MuseScore'un orkestra sırasıyla dizilir (aile sırası: instruments.js FAMILIES); aynı çalgıdan birden
// çoksa numaralanır (Flüt 1, Flüt 2). Ailelere ayraç konur; göçüren çalgılar Do'daki partisyona göre donanımla açılır.

import { INSTRUMENTS, FAMILIES, instrument, scoreRank } from './instruments.js';
import { keyAccsFromMap } from './model.js';
import { staffOf } from './parts.js';

/** Seçicide gösterilen çalgılar (tek partili eserin 'melodi' partisi hariç), aile sırasıyla */
export const PICKABLE = INSTRUMENTS.filter(i => i.id !== 'melodi');
/** Seçicinin aileleri (boş aile gösterilmez) */
export const PICK_FAMILIES = FAMILIES.filter(f => PICKABLE.some(i => i.family === f.id));

/** Çalgı kimliklerini partisyon sırasına dizer (aynı sıradakiler seçiliş sırasını korur) */
export function scoreOrder(ids) {
  return ids.map((id, i) => ({ id, i, r: scoreRank(id) })).sort((a, b) => a.r - b.r || a.i - b.i).map(x => x.id);
}

/** Aramada Türkçe büyük/küçük harf ve şapka farkı gözetilmez */
export const fold = s => String(s).toLocaleLowerCase('tr').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i');
/** Arama: adında, kısaltmasında ya da ailesinin adında geçen çalgılar */
export function searchInstruments(q) {
  const words = fold(q).split(/\s+/).filter(Boolean);
  if (!words.length) return PICKABLE;
  return PICKABLE.filter(i => {
    const fam = (FAMILIES.find(f => f.id === i.family) || {}).name || '';
    const hay = fold(`${i.name} ${i.abbr} ${fam} ${i.id.replace(/-/g, ' ')}`);
    return words.every(w => hay.includes(w));
  });
}

// yarım ses göçürmesinin (yazılan = duyulan − göçürme) Do majörde yazılı donanımı: beşli sayısı
const FIFTHS_OF_SEMIS = [0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5];
const SHARP_L = [3, 0, 4, 1, 5, 2, 6], FLAT_L = [6, 2, 5, 1, 4, 0, 3];
/** Göçüren çalgının Do'daki partisyonda yazılı donanımı (arıza listesi, porte yerleriyle) */
export function writtenKeyAccs(ins, clef) {
  const c = ins.transpose ? ins.transpose.chromatic : 0;
  const fifths = FIFTHS_OF_SEMIS[((-c % 12) + 12) % 12];
  if (!fifths) return [];
  const map = {};
  (fifths > 0 ? SHARP_L : FLAT_L).slice(0, Math.abs(fifths)).forEach(l => { map[l] = fifths > 0 ? 'sharp' : 'flat'; });
  return keyAccsFromMap(map, clef);
}

// ayraçlı aileler ve ölçü çizgisinin portelerin arasından geçip geçmediği (seslerde geçmez: güfte yeri)
const BRACKETS = { woodwind: true, brass: true, perc: true, drums: true, plucked: true, voice: false, turkish: true, strings: true };
// akortlu ve akortsuz vurmalılar tek ayraçta
const BRACKET_OF = f => (f === 'drums' ? 'perc' : f);

/**
 * Seçilen çalgılardan şablon. ids: çalgı kimlikleri (sıra korunur; partisyon sırası için önce scoreOrder).
 * Döndürür: { cat: 'Özel', name, parts, staves, groups, keysigs, custom: true }
 */
export function customTemplate(ids) {
  const list = ids.map(id => instrument(id)).filter(i => i.id !== 'melodi');
  const total = new Map(), seen = new Map();
  for (const i of list) total.set(i.id, (total.get(i.id) || 0) + 1);
  const parts = [], staves = [], keysigs = [];
  list.forEach((ins, k) => {
    const id = 'p' + (k + 1);
    const n = (seen.get(ins.id) || 0) + 1;
    seen.set(ins.id, n);
    const many = total.get(ins.id) > 1;
    const part = { id, instr: ins.id, name: many ? `${ins.name} ${n}` : ins.name, abbr: many ? `${ins.abbr} ${n}` : ins.abbr };
    if (ins.transpose) part.transpose = { ...ins.transpose };
    parts.push(part);
    ins.clefs.forEach(clef => {
      const accs = ins.unpitched ? [] : writtenKeyAccs(ins, clef);
      if (accs.length) keysigs.push({ staff: staves.length, x: 3.8, accs });
      staves.push(staffOf(ins, clef, id));
    });
  });
  // ayraçlar: aynı ailenin art arda gelen en az iki partisi
  const groups = [];
  let run = null;
  const close = () => { if (run && run.n >= 2) groups.push({ kind: 'bracket', first: run.first, last: run.last, bar: run.bar }); run = null; };
  list.forEach((ins, k) => {
    const fam = BRACKET_OF(ins.family), pid = parts[k].id;
    if (!(fam in BRACKETS) && !(ins.family in BRACKETS)) { close(); return; }
    if (run && run.fam === fam) { run.last = pid; run.n++; return; }
    close();
    run = { fam, first: pid, last: pid, n: 1, bar: BRACKETS[fam] !== false };
  });
  close();
  const name = list.length === 1 ? list[0].name : 'Özel partisyon';
  return { cat: 'Özel', name, parts, staves, groups, keysigs, custom: true };
}
