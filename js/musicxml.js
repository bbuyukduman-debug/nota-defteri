// MusicXML 3.1 dışa aktarma (MuseScore 4 AEU koma arızalarını SMuFL adlarıyla doğru okur).
// Duyulan yükseklik <alter> ile (yarım ton cinsinden ondalık), görünen işaret <accidental smufl="…"> ile taşınır.

import { buildEvents, letterOf, octaveOf, diatonic } from './model.js';
import { ACCS, accCents } from './accidentals.js';

const DIV = 32; // dörtlük başına bölüm
const TYPE = { w: 'whole', h: 'half', q: 'quarter', '8': 'eighth', '16': '16th', '32': '32nd' };
const STEP = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const BEAMS = { '8': 1, '16': 2, '32': 3 };
const SHARP_ORDER = [3, 0, 4, 1, 5, 2, 6]; // F C G D A E B
const FLAT_ORDER = [6, 2, 5, 1, 4, 0, 3];

const esc = s => String(s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
const round = n => Math.round(n * 10000) / 10000;

function alterOf(acc, system) { return acc ? round(accCents(acc, system) / 100) : 0; }

function accidentalXml(acc, system) {
  if (!acc) return '';
  if (system === 'west' && ['flat', 'sharp', 'natural'].includes(acc)) return `<accidental>${acc}</accidental>`;
  if (acc === 'natural') return '<accidental>natural</accidental>';
  return `<accidental smufl="${ACCS[acc].smufl}">other</accidental>`;
}

/** Donanım → <key>. Batı düzenine uyan donanım "fifths" ile, diğerleri (AEU) arıza arıza yazılır. */
function keyXml(keyMap, system) {
  const letters = Object.keys(keyMap).map(Number);
  if (!letters.length) return '<key><fifths>0</fifths></key>';
  if (system === 'west') {
    const allSharp = letters.every(l => keyMap[l] === 'sharp'), allFlat = letters.every(l => keyMap[l] === 'flat');
    const n = letters.length;
    if (allSharp && SHARP_ORDER.slice(0, n).every(l => letters.includes(l))) return `<key><fifths>${n}</fifths></key>`;
    if (allFlat && FLAT_ORDER.slice(0, n).every(l => letters.includes(l))) return `<key><fifths>${-n}</fifths></key>`;
  }
  const parts = letters.map(l => {
    const acc = keyMap[l];
    const smufl = acc === 'natural' ? '' : ` smufl="${ACCS[acc].smufl}"`;
    return `<key-step>${STEP[l]}</key-step><key-alter>${alterOf(acc, system)}</key-alter><key-accidental${smufl}>${acc === 'natural' ? 'natural' : 'other'}</key-accidental>`;
  });
  return `<key>${parts.join('')}</key>`;
}

function clefXml(clef) {
  return clef === 'bass' ? '<clef><sign>F</sign><line>4</line></clef>' : '<clef><sign>G</sign><line>2</line></clef>';
}

export function toMusicXML(doc) {
  const system = doc.system || 'aeu';
  const events = buildEvents(doc);
  const hasBars = events.some(e => e.kind === 'bar');
  let time = [4, 4];
  const firstTs = events.find(e => e.kind === 'timesig' && e.num && e.den);
  if (firstTs) time = [firstTs.num, firstTs.den];

  // ölçülere böl; donanım/ölçü değişiklikleri ölçünün başına taşınır
  const measures = [{ evs: [], attrs: [] }];
  let fill = 0, capacity = time[0] * 4 / time[1];
  const cur = () => measures[measures.length - 1];
  for (const ev of events) {
    if (ev.kind === 'bar') {
      if (cur().evs.length) { cur().barKind = ev.barKind; measures.push({ evs: [], attrs: [] }); fill = 0; }
      continue;
    }
    if (ev.kind === 'keysig' || ev.kind === 'timesig') {
      if (ev.kind === 'timesig' && ev.num && ev.den) capacity = ev.num * 4 / ev.den;
      cur().attrs.push(ev);
      continue;
    }
    if (!hasBars && fill >= capacity - 1e-6) { measures.push({ evs: [], attrs: [] }); fill = 0; }
    cur().evs.push(ev);
    fill += ev.beats;
  }
  if (measures.length > 1 && !cur().evs.length && !cur().attrs.length) measures.pop();

  // kiriş durumları
  const beamState = new Map();
  const groups = new Map();
  events.filter(e => e.kind === 'note').map(e => e.syms[0]).forEach(s => {
    if (s.beam) { if (!groups.has(s.beam)) groups.set(s.beam, []); groups.get(s.beam).push(s); }
  });
  for (const grp of groups.values()) {
    if (grp.length < 2) continue;
    const levels = grp.map(s => BEAMS[s.dur] || 1);
    grp.forEach(s => beamState.set(s.id, []));
    for (let lv = 1; lv <= Math.max(...levels); lv++) {
      for (let i = 0; i < grp.length; i++) {
        if (levels[i] < lv) continue;
        const prev = i > 0 && levels[i - 1] >= lv, next = i < grp.length - 1 && levels[i + 1] >= lv;
        const val = prev && next ? 'continue' : prev ? 'end' : next ? 'begin' : (i > 0 ? 'backward hook' : 'forward hook');
        beamState.get(grp[i].id).push({ num: lv, val });
      }
    }
  }

  let currentClef = (doc.staves[0] || {}).clef || 'treble';
  let xml = `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="3.1">
  <work><work-title>${esc(doc.title)}</work-title></work>
  <identification><encoding><software>Nota Defteri</software></encoding></identification>
  <part-list><score-part id="P1"><part-name>Melodi</part-name></score-part></part-list>
  <part id="P1">
`;
  measures.forEach((m, mi) => {
    xml += `    <measure number="${mi + 1}">\n`;
    const keyEv = m.attrs.filter(a => a.kind === 'keysig').pop();
    const tsEv = m.attrs.filter(a => a.kind === 'timesig' && a.num && a.den).pop();
    if (mi === 0) {
      xml += `      <attributes><divisions>${DIV}</divisions>${keyXml(keyEv ? keyEv.keyMap : {}, system)}` +
        `<time${firstTs ? '' : ' print-object="no"'}><beats>${time[0]}</beats><beat-type>${time[1]}</beat-type></time>${clefXml(currentClef)}</attributes>\n`;
      xml += `      <direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${doc.tempo}</per-minute></metronome></direction-type><sound tempo="${doc.tempo}"/></direction>\n`;
    } else if (keyEv || tsEv) {
      xml += `      <attributes>${keyEv ? keyXml(keyEv.keyMap, system) : ''}${tsEv ? `<time><beats>${tsEv.num}</beats><beat-type>${tsEv.den}</beat-type></time>` : ''}</attributes>\n`;
    }
    for (const ev of m.evs) {
      const clef = (doc.staves[ev.staff] || {}).clef || 'treble';
      if (clef !== currentClef) { currentClef = clef; xml += `      <attributes>${clefXml(clef)}</attributes>\n`; }
      const dur = Math.round(ev.beats * DIV);
      if (ev.kind === 'rest') {
        const s = ev.syms[0];
        xml += `      <note><rest/><duration>${dur}</duration><voice>1</voice><type>${TYPE[s.dur]}</type>${'<dot/>'.repeat(s.dots || 0)}</note>\n`;
        continue;
      }
      const first = ev.syms[0];
      ev.pitches.forEach((p, k) => {
        const sym = ev.syms.find(s => s.id === p.symId) || first;
        const head = sym.heads.find(h => diatonic(clef, h.p) === p.d);
        const shown = head && head.acc ? accidentalXml(head.acc, system) : '';
        const alter = alterOf(p.acc, system);
        const beams = k === 0 ? (beamState.get(first.id) || []).map(b => `<beam number="${b.num}">${b.val}</beam>`).join('') : '';
        xml += `      <note>${k > 0 ? '<chord/>' : ''}<pitch><step>${STEP[letterOf(p.d)]}</step>${alter ? `<alter>${alter}</alter>` : ''}<octave>${octaveOf(p.d)}</octave></pitch>` +
          `<duration>${dur}</duration><voice>1</voice><type>${TYPE[first.dur]}</type>${'<dot/>'.repeat(first.dots || 0)}${shown}${beams}</note>\n`;
      });
    }
    if (mi === measures.length - 1) xml += `      <barline location="right"><bar-style>light-heavy</bar-style></barline>\n`;
    else if (m.barKind === 'double') xml += `      <barline location="right"><bar-style>light-light</bar-style></barline>\n`;
    xml += `    </measure>\n`;
  });
  xml += `  </part>\n</score-partwise>\n`;
  return xml;
}
