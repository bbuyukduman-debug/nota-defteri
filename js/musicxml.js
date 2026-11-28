// MusicXML 3.1 dışa aktarma (MuseScore, Finale, Sibelius vb. açabilir).

import { buildEvents, letterOf, octaveOf, diatonic } from './model.js';

const DIV = 32; // dörtlük başına bölüm
const TYPE = { w: 'whole', h: 'half', q: 'quarter', '8': 'eighth', '16': '16th', '32': '32nd' };
const STEP = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const BEAMS = { '8': 1, '16': 2, '32': 3 };
const ACC = { sharp: 'sharp', flat: 'flat', natural: 'natural' };

const esc = s => String(s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));

function fifthsXml(doc) { return `<key><fifths>${doc.keySig}</fifths></key>`; }
function clefXml(clef) {
  return clef === 'bass' ? '<clef><sign>F</sign><line>4</line></clef>' : '<clef><sign>G</sign><line>2</line></clef>';
}

export function toMusicXML(doc) {
  const events = buildEvents(doc);
  const capacity = doc.time[0] * 4 / doc.time[1];
  const hasBars = events.some(e => e.kind === 'bar');

  // ölçülere böl
  const measures = [[]];
  let fill = 0;
  for (const ev of events) {
    if (ev.kind === 'bar') {
      const cur = measures[measures.length - 1];
      if (cur.length) { cur.barKind = ev.barKind; measures.push([]); fill = 0; }
      continue;
    }
    if (!hasBars && fill >= capacity - 1e-6) { measures.push([]); fill = 0; }
    measures[measures.length - 1].push(ev);
    fill += ev.beats;
  }
  if (measures.length > 1 && measures[measures.length - 1].length === 0) measures.pop();

  // kiriş durumlarını hesapla
  const beamState = new Map(); // symId -> [{num, val}]
  const noteSyms = events.filter(e => e.kind === 'note').map(e => e.syms[0]);
  const groups = new Map();
  noteSyms.forEach(s => { if (s.beam) { if (!groups.has(s.beam)) groups.set(s.beam, []); groups.get(s.beam).push(s); } });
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
    if (mi === 0) {
      xml += `      <attributes><divisions>${DIV}</divisions>${fifthsXml(doc)}<time><beats>${doc.time[0]}</beats><beat-type>${doc.time[1]}</beat-type></time>${clefXml(currentClef)}</attributes>\n`;
      xml += `      <direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${doc.tempo}</per-minute></metronome></direction-type><sound tempo="${doc.tempo}"/></direction>\n`;
    }
    for (const ev of m) {
      const clef = (doc.staves[ev.staff] || {}).clef || 'treble';
      if (clef !== currentClef) { currentClef = clef; xml += `      <attributes>${clefXml(clef)}</attributes>\n`; }
      const dur = Math.round(ev.beats * DIV);
      if (ev.kind === 'rest') {
        const s = ev.syms[0];
        xml += `      <note><rest/><duration>${dur}</duration><voice>1</voice><type>${TYPE[s.dur]}</type>${'<dot/>'.repeat(s.dots || 0)}</note>\n`;
        continue;
      }
      // akor: olayın tüm başları (ilk notanın süresiyle)
      const first = ev.syms[0];
      ev.pitches.forEach((p, k) => {
        const sym = ev.syms.find(s => s.id === p.symId) || first;
        const head = sym.heads.find(h => headMatches(h, p, doc, ev.staff));
        const acc = head && head.acc ? `<accidental>${ACC[head.acc]}</accidental>` : '';
        const beams = k === 0 ? (beamState.get(first.id) || []).map(b => `<beam number="${b.num}">${b.val}</beam>`).join('') : '';
        xml += `      <note>${k > 0 ? '<chord/>' : ''}<pitch><step>${STEP[letterOf(p.d)]}</step>${p.alter ? `<alter>${p.alter}</alter>` : ''}<octave>${octaveOf(p.d)}</octave></pitch>` +
          `<duration>${dur}</duration><voice>1</voice><type>${TYPE[first.dur]}</type>${'<dot/>'.repeat(first.dots || 0)}${acc}${beams}</note>\n`;
      });
    }
    if (mi === measures.length - 1) xml += `      <barline location="right"><bar-style>light-heavy</bar-style></barline>\n`;
    else if (m.barKind === 'double') xml += `      <barline location="right"><bar-style>light-light</bar-style></barline>\n`;
    xml += `    </measure>\n`;
  });
  xml += `  </part>\n</score-partwise>\n`;
  return xml;
}

function headMatches(h, p, doc, staff) {
  const clef = (doc.staves[staff] || { clef: 'treble' }).clef;
  return diatonic(clef, h.p) === p.d;
}
