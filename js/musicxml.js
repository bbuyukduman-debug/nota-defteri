// MusicXML 3.1 dışa aktarma (MuseScore 4 AEU koma arızalarını SMuFL adlarıyla doğru okur).
// Duyulan yükseklik <alter> ile (yarım ton cinsinden ondalık), görünen işaret <accidental smufl="…"> ile taşınır.

import { kunyeOf, creditsXml } from './kunye.js';
import { buildEvents, letterOf, octaveOf, diatonic, navRoles, navEventIndex, tupletRatio, textRole, spanEnd, isMultiDoc, secondaryBreaks, scoreEvents, isGlobal, tremOf } from './model.js';
import { partName, partTranspose, partProgram, partStaves } from './parts.js';
import { instrument } from './instruments.js';
const timeMod = s => { const { n, normal } = tupletRatio(s); return `<time-modification><actual-notes>${n}</actual-notes><normal-notes>${normal}</normal-notes></time-modification>`; };
import { ACCS, accCents, ornAccs } from './accidentals.js';
import { courtesyAccs } from './measures.js';
import { harmonyXml } from './chords.js';
import { getLyric, verseCount } from './lyrics.js';

// MusicXML 4'ün kendi öğesi olan nüanslar; ötekiler (sff, sfff, sfffz, m, r, s, z) <other-dynamics> ile yazılır
const XML_DYN = new Set(['p', 'pp', 'ppp', 'pppp', 'ppppp', 'pppppp', 'f', 'ff', 'fff', 'ffff', 'fffff', 'ffffff', 'mp', 'mf',
  'sf', 'sfp', 'sfpp', 'fp', 'rf', 'rfz', 'sfz', 'sffz', 'fz', 'n', 'pf', 'sfzp']);
const DIV = 96; // dörtlük başına bölüm (üçlemeler ve otuzikilikler tam sayı olsun)
const TYPE = { w: 'whole', h: 'half', q: 'quarter', '8': 'eighth', '16': '16th', '32': '32nd' };
const STEP = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const BEAMS = { '8': 1, '16': 2, '32': 3 };
const SHARP_ORDER = [3, 0, 4, 1, 5, 2, 6]; // F C G D A E B
const FLAT_ORDER = [6, 2, 5, 1, 4, 0, 3];

const esc = s => String(s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
const round = n => Math.round(n * 10000) / 10000;

function alterOf(acc, system) { return acc ? round(accCents(acc, system) / 100) : 0; }

/** Süsleme arızası: <accidental-mark placement="above|below"> (üst / alt yardımcı ses) */
function accidentalMarkXml(acc, place, system) {
  const pl = ` placement="${place}"`;
  if ((system === 'west' && ['flat', 'sharp', 'natural'].includes(acc)) || acc === 'natural') return `<accidental-mark${pl}>${acc}</accidental-mark>`;
  return `<accidental-mark${pl} smufl="${ACCS[acc].smufl}">other</accidental-mark>`;
}

function accidentalXml(acc, system, courtesy = false) {
  if (!acc) return '';
  const c = courtesy ? ' cautionary="yes" parentheses="yes"' : '';
  if (system === 'west' && ['flat', 'sharp', 'natural'].includes(acc)) return `<accidental${c}>${acc}</accidental>`;
  if (acc === 'natural') return `<accidental${c}>natural</accidental>`;
  return `<accidental${c} smufl="${ACCS[acc].smufl}">other</accidental>`;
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

function clefXml(clef, no = 0) {
  const n = no ? ` number="${no}"` : '';
  if (clef === 'bass') return `<clef${n}><sign>F</sign><line>4</line></clef>`;
  if (clef === 'alto') return `<clef${n}><sign>C</sign><line>3</line></clef>`;
  if (clef === 'tenor') return `<clef${n}><sign>C</sign><line>4</line></clef>`;
  if (clef === 'perc') return `<clef${n}><sign>percussion</sign></clef>`;
  return `<clef${n}><sign>G</sign><line>2</line></clef>`;
}
/**
 * Perdesiz vurmalı partinin notaları: <pitch> → <unpitched> (porte yeri display-step/octave; arıza yok).
 * Tek çizgili portede MuseScore gibi çizgi Mi4'tür.
 */
function unpitchedXml(x, oneLine) {
  return x.replace(/<pitch><step>([A-G])<\/step>(?:<alter>[^<]*<\/alter>)?<octave>(-?\d+)<\/octave><\/pitch>/g,
    (m, st, oc) => `<unpitched><display-step>${oneLine ? 'E' : st}</display-step><display-octave>${oneLine ? 4 : oc}</display-octave></unpitched>`)
    .replace(/<accidental[^>]*>[^<]*<\/accidental>/g, '');
}
/** Göçürme → <transpose> (oktavlar octave-change ile) */
function transposeXml(t) {
  if (!t.chromatic && !t.diatonic) return '';
  const oct = Math.trunc(t.chromatic / 12);
  const c = t.chromatic - 12 * oct, d = t.diatonic - 7 * oct;
  return `<transpose><diatonic>${d}</diatonic><chromatic>${c}</chromatic>${oct ? `<octave-change>${oct}</octave-change>` : ''}</transpose>`;
}

/**
 * Bir portenin ölçüleri, parça parça: { left, right (ölçü çizgileri), key, time (değişiklikler; ilk ölçüde hep),
 * clef0 (ilk anahtar), tempo (ilk ölçüdeki metronom), navStart, navEnd, body (yazılar ve notalar), dur (bölüm) }.
 * o: { staffNo (çok porteli partide portenin numarası, yoksa 0), voice, first (eserin ilk portesi: tempo ve
 * partisyon yazıları yalnız onda), pad (olaylar ölçü ölçü eşitlenmiş, dolgu susları var) }
 */
function staffMeasures(doc, events, o = {}) {
  const system = doc.system || 'aeu';
  const staffEl = o.staffNo ? `<staff>${o.staffNo}</staff>` : '';
  const voiceEl = `<voice>${o.voice || 1}</voice>`;
  const onStaff = d => (o.staffNo ? d.replace(/<\/direction-type>(?![\s\S]*<\/direction-type>)/, `</direction-type>${staffEl}`) : d);
  const courtesy = courtesyAccs(doc, events);
  const hasBars = events.some(e => e.kind === 'bar');
  let time = [4, 4];
  const firstTs = events.find(e => e.kind === 'timesig' && e.num && e.den);
  if (firstTs) time = [firstTs.num, firstTs.den];

  // ölçülere böl; donanım/ölçü değişiklikleri ölçünün başına taşınır
  const measures = [{ evs: [], attrs: [] }];
  let fill = 0, capacity = time[0] * 4 / time[1];
  const cur = () => measures[measures.length - 1];
  const evMeasure = new Map(); // olay → ölçü sırası (dönüş işaretleri için)
  for (const ev of events) {
    if (ev.kind === 'bar') {
      const k = ev.barKind;
      evMeasure.set(ev, cur().evs.length ? measures.length - 1 : Math.max(0, measures.length - 2));
      const brk = ev.syms[0] && ev.syms[0].brk;
      if (cur().evs.length) {
        cur().barKind = k; cur().brk = brk;
        measures.push({ evs: [], attrs: [] }); fill = 0;
      } else if (measures.length > 1) { measures[measures.length - 2].barKind = k; if (brk) measures[measures.length - 2].brk = brk; }
      if (k === 'repStart' || k === 'repBoth') cur().repStart = true;
      continue;
    }
    if (ev.kind === 'keysig' || ev.kind === 'timesig') {
      if (ev.kind === 'timesig' && ev.num && ev.den) capacity = ev.num * 4 / ev.den;
      cur().attrs.push(ev);
      continue;
    }
    if (!hasBars && fill >= capacity - 1e-6) { measures.push({ evs: [], attrs: [] }); fill = 0; }
    evMeasure.set(ev, measures.length - 1);
    cur().evs.push(ev);
    fill += ev.beats;
  }
  if (measures.length > 1 && !cur().evs.length && !cur().attrs.length) measures.pop();

  // 1./2. son: ölçünün ilk olayı bir son parantezi içindeyse
  const voltas = doc.symbols.filter(s => s.type === 'volta').map(v => {
    let end = v.endX;
    if (end == null) {
      const bar = doc.symbols.filter(b => b.type === 'bar' && b.staff === v.staff && b.x > v.x + 0.5).sort((a, b) => a.x - b.x)[0];
      end = bar ? bar.x : Infinity;
    }
    return { staff: v.staff, x0: v.x - 0.5, x1: end + 0.01, n: v.n };
  });
  const voltaOfEv = ev => {
    if (!ev) return null;
    const s = ev.syms[0];
    const v = voltas.find(v => v.staff === s.staff && s.x > v.x0 && s.x <= v.x1);
    return v ? v.n : null;
  };
  measures.forEach(m => { m.volta = voltaOfEv(m.evs[0]); });

  // dönüş işaretleri: ölçü başı (senyö, coda bölümü) ve ölçü sonu (senyöye dön, coda'ya atla, D.C., Fin/Son)
  const NAV_XML = {
    segno: '<direction placement="above"><direction-type><segno/></direction-type><sound segno="segno"/></direction>',
    coda: '<direction placement="above"><direction-type><coda/></direction-type><sound coda="coda"/></direction>',
    dalsegno: '<direction placement="above"><direction-type><segno/></direction-type><sound dalsegno="segno"/></direction>',
    tocoda: '<direction placement="above"><direction-type><coda/></direction-type><sound tocoda="coda"/></direction>',
    dacapo: '<direction placement="below"><direction-type><words>D.C.</words></direction-type><sound dacapo="yes"/></direction>',
  };
  measures.forEach(m => { m.navStart = []; m.navEnd = []; });
  const roled = new Set();
  const measureOfNav = r => {
    let i = navEventIndex(doc, events, r);
    if (i < 0) return null;
    while (i < events.length && !evMeasure.has(events[i])) i++; // donanım/ölçü sayısı olayları atlanır
    return i < events.length ? measures[evMeasure.get(events[i])] : null;
  };
  // Seç modunda elle yukarı/aşağı taşınmış yazı/çatal/dönüş işareti: ilk <direction-type> öğesine relative-y (onda biri aralık, yukarı +)
  const lift = (t, xml) => (t.dy ? xml.replace(/<direction-type><([\w-]+)/, (m, tag) => `${m} relative-y="${Math.round(-t.dy * 10)}"`) : xml);
  for (const r of navRoles(doc)) {
    roled.add(r.sym);
    const m = measureOfNav(r);
    if (!m) continue;
    const x = r.role === 'fine' ? `<direction placement="below"><direction-type><words>${esc(r.sym.text || 'Son')}</words></direction-type><sound fine="yes"/></direction>` : NAV_XML[r.role];
    (r.at === 'start' ? m.navStart : m.navEnd).push(lift(r.sym, x));
  }
  // eşi olmayan coda: yalnız işaret
  for (const n of doc.symbols.filter(s => s.type === 'nav' && !roled.has(s))) {
    const m = measureOfNav({ sym: n, at: 'start' });
    if (m) m.navStart.push(lift(n, `<direction placement="above"><direction-type><${n.kind === 'segno' ? 'segno' : 'coda'}/></direction-type></direction>`));
  }

  // yazılar ve çatallar: en yakın nota/sus olayının önüne <direction> (çatal sonu: bittiği yerdeki olayın önüne)
  const dirsBefore = new Map(), dirsAfter = new Map();
  {
    const key = s => (s.staff || 0) * 1e6 + s.x;
    const mus = events.filter(e => e.kind === 'note' || e.kind === 'rest');
    const nearest = k => mus.reduce((b, e) => (!b || Math.abs(key(e.syms[0]) - k) < Math.abs(key(b.syms[0]) - k) ? e : b), null);
    const lastUpTo = k => mus.filter(e => key(e.syms[0]) <= k + 0.01).pop() || mus[0];
    const add = (ev, x) => { if (ev) dirsBefore.set(ev, (dirsBefore.get(ev) || []).concat(x)); };
    let wn = 0, on = 0;
    // 8va/8vb/15ma ve pedal: başladığı notanın önüne, bittiği yerdeki son notanın ardına
    const addAfter = (ev, x) => { if (ev) dirsAfter.set(ev, (dirsAfter.get(ev) || []).concat(x)); };
    const firstFrom = k => mus.find(e => key(e.syms[0]) >= k - 0.3) || null;
    for (const t of doc.symbols.filter(q => q.type === 'ottava' || q.type === 'pedal').sort((a, b) => key(a) - key(b))) {
      const a = firstFrom(key(t)), b = lastUpTo((t.staff || 0) * 1e6 + spanEnd(t));
      if (!a || !b || key(b.syms[0]) < key(a.syms[0])) continue;
      if (t.type === 'pedal') {
        add(a, lift(t, '<direction placement="below"><direction-type><pedal type="start" line="yes" sign="yes"/></direction-type></direction>'));
        addAfter(b, '<direction placement="below"><direction-type><pedal type="stop" line="yes" sign="no"/></direction-type></direction>');
        continue;
      }
      const n = (on++ % 6) + 1, sh = t.shift || 1, size = Math.abs(sh) === 2 ? 15 : 8;
      add(a, lift(t, `<direction placement="${sh > 0 ? 'above' : 'below'}"><direction-type><octave-shift type="${sh > 0 ? 'down' : 'up'}" size="${size}" number="${n}"/></direction-type></direction>`));
      addAfter(b, `<direction><direction-type><octave-shift type="stop" size="${size}" number="${n}"/></direction-type></direction>`);
    }
    for (const t of doc.symbols.filter(q => q.type === 'text' || q.type === 'hairpin').sort((a, b) => key(a) - key(b))) {
      const place = t.place === 'above' ? 'above' : t.type === 'hairpin' || t.place === 'below' ? 'below' : 'above';
      if (t.type === 'hairpin') {
        const n = (wn++ % 6) + 1, end = lastUpTo((t.staff || 0) * 1e6 + (t.endX != null ? t.endX : t.x + 6));
        if (t.line) { // cresc./dim. çizgisi: MuseScore gibi sözcük + kesik çizgi
          add(nearest(key(t)), lift(t, `<direction placement="${place}"><direction-type><words font-style="italic">${t.kind === 'dim' ? 'dim.' : 'cresc.'}</words></direction-type><direction-type><dashes type="start" number="${n}"/></direction-type></direction>`));
          add(end, `<direction placement="${place}"><direction-type><dashes type="stop" number="${n}"/></direction-type></direction>`);
          continue;
        }
        add(nearest(key(t)), lift(t, `<direction placement="${place}"><direction-type><wedge type="${t.kind === 'dim' ? 'diminuendo' : 'crescendo'}" number="${n}"/></direction-type></direction>`));
        add(end, `<direction placement="${place}"><direction-type><wedge type="stop" number="${n}"/></direction-type></direction>`);
        continue;
      }
      if (t.chord && harmonyXml(t.text)) { add(nearest(key(t)), harmonyXml(t.text)); continue; } // akor sembolü
      const role = textRole(t.text);
      let dt;
      if (t.reh) dt = `<rehearsal enclosure="square">${esc(t.text)}</rehearsal>`;
      else if (role.kind === 'dyn') dt = XML_DYN.has(t.text) ? `<dynamics><${t.text}/></dynamics>` : `<dynamics><other-dynamics>${esc(t.text)}</other-dynamics></dynamics>`;
      else {
        const m = String(t.text).match(/^\s*(?:♩|q)\s*=\s*(\d{2,3})\s*$/);
        const bold = t.bold != null ? t.bold : role.kind === 'tempo';
        dt = m ? `<metronome><beat-unit>quarter</beat-unit><per-minute>${m[1]}</per-minute></metronome>`
          : `<words${bold ? ' font-weight="bold"' : ''}${t.italic ? ' font-style="italic"' : ''}${t.box ? ' enclosure="rectangle"' : ''}>${esc(t.text)}</words>`;
      }
      const snd = role.kind === 'tempo' ? `<sound tempo="${role.bpm}"/>` : role.kind === 'pizz' ? '<sound pizzicato="yes"/>' : role.kind === 'arco' ? '<sound pizzicato="no"/>' : '';
      add(nearest(key(t)), lift(t, `<direction placement="${place}"><direction-type>${dt}</direction-type>${snd}</direction>`));
    }
  }

  // legato yayları: başlangıç/bitiş notaları
  const slurStart = new Map(), slurStop = new Map(), graceSlur = new Map(), graceTieStop = new Map();
  doc.symbols.filter(s => s.type === 'slur').forEach((s, i) => {
    const num = (i % 6) + 1;
    if (s.fromGrace != null) { // çarpmadan çıkan yay: asıl notasına aynı perdeyse bağ (tie), değilse legato yayı
      const own = doc.symbols.find(o => o.id === s.from), gr = own && own.graces && own.graces[s.fromGrace];
      if (!gr) return;
      const tie = s.to === s.from && own.heads.some(h => h.p === gr.p);
      graceSlur.set(s.from + ':' + s.fromGrace, tie ? { tie: true } : { num });
      if (tie) graceTieStop.set(s.from, gr.p);
      else slurStop.set(s.to, (slurStop.get(s.to) || []).concat(num));
      return;
    }
    slurStart.set(s.from, (slurStart.get(s.from) || []).concat(num));
    slurStop.set(s.to, (slurStop.get(s.to) || []).concat(num));
  });

  // glissando / portamento: başladığı nota ve bir sonraki nota
  const glissStop = new Map();
  {
    const ns = events.filter(e => e.kind === 'note').map(e => e.syms[0]);
    ns.forEach((s, i) => { if (s.gliss && ns[i + 1]) glissStop.set(ns[i + 1].id, s.gliss); });
  }
  const glissEl = (kind, type) => kind === 'port' ? `<slide type="${type}" line-type="solid" number="1"/>` : `<glissando type="${type}" line-type="wavy" number="1"/>`;

  // n'leme grupları: ilk ve son nota (sus da olabilir)
  const tupletPos = new Map();
  const tg = new Map();
  events.filter(e => e.kind === 'note' || e.kind === 'rest').map(e => e.syms[0]).forEach(s => { if (s.tuplet) { if (!tg.has(s.tuplet)) tg.set(s.tuplet, []); tg.get(s.tuplet).push(s.id); } });
  for (const ids of tg.values()) { tupletPos.set(ids[0], 'start'); tupletPos.set(ids[ids.length - 1], 'stop'); }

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
    const brk = secondaryBreaks(grp);
    for (let lv = 1; lv <= Math.max(...levels); lv++) {
      for (let i = 0; i < grp.length; i++) {
        if (levels[i] < lv) continue;
        // elle kırılmış ikincil kiriş (sym.bk): 2. düzey ve üstü o notadan sonra sürmez
        const prev = i > 0 && levels[i - 1] >= lv && !(lv >= 2 && brk.has(grp[i - 1])), next = i < grp.length - 1 && levels[i + 1] >= lv && !(lv >= 2 && brk.has(grp[i]));
        const val = prev && next ? 'continue' : prev ? 'end' : next ? 'begin' : (i > 0 && !(lv >= 2 && brk.has(grp[i - 1])) || i === grp.length - 1 ? 'backward hook' : 'forward hook');
        beamState.get(grp[i].id).push({ num: lv, val });
      }
    }
  }

  // güfte: her kıta ayrı <lyric number="v">; hece türü (tek / baş / orta / son) ve uzatma çizgisi
  const lyricInfo = new Map(); // id → [{v, syl, extend, text}]
  const noteSyms = events.filter(e => e.kind === 'note').map(e => e.syms[0]);
  for (let v = 1; v <= verseCount(doc); v++) {
    const lyricNotes = noteSyms.filter(s => getLyric(s, v));
    let prevHy = false;
    lyricNotes.forEach((s, i) => {
      const L = getLyric(s, v);
      if (L.cont) return;
      const hy = !!L.hyphen;
      const syl = hy ? (prevHy ? 'middle' : 'begin') : (prevHy ? 'end' : 'single');
      const extend = !hy && !!(lyricNotes[i + 1] && getLyric(lyricNotes[i + 1], v).cont); // uzatma çizgisi yalnız kelime sonunda
      if (!lyricInfo.has(s.id)) lyricInfo.set(s.id, []);
      lyricInfo.get(s.id).push({ v, syl, extend, text: L.text });
      prevHy = hy;
    });
  }
  const lyricXml = s => (lyricInfo.get(s.id) || []).map(L =>
    `<lyric number="${L.v}"><syllabic>${L.syl}</syllabic><text>${esc(L.text)}</text>${L.extend ? '<extend/>' : ''}</lyric>`).join('');

  let currentClef = (doc.staves[0] || {}).clef || 'treble';
  let lastKey = null, lastTime = firstTs ? `${firstTs.num}/${firstTs.den}` : null;
  const out = [];
  measures.forEach((m, mi) => {
    // elle düzen kırılması: önceki ölçüden sonra yeni satır/sayfa (satırda tut: new-system="no")
    const pb = mi > 0 && measures[mi - 1].brk;
    const print = pb === 'page' ? '      <print new-page="yes"/>\n' : pb === 'line' ? '      <print new-system="yes"/>\n' : pb === 'keep' ? '      <print new-system="no"/>\n' : '';
    const r = { print, left: '', right: '', key: '', time: '', clef0: mi === 0 ? currentClef : null, tempo: '', navStart: m.navStart.map(d => `      ${onStaff(d)}\n`).join(''), navEnd: m.navEnd.map(d => `      ${onStaff(d)}\n`).join(''), body: '', dur: 0 };
    out.push(r);
    let xml = '';
    const voltaStarts = m.volta && (mi === 0 || measures[mi - 1].volta !== m.volta);
    const voltaStops = m.volta && (mi === measures.length - 1 || measures[mi + 1].volta !== m.volta);
    if (m.repStart || voltaStarts) {
      r.left = `      <barline location="left">${m.repStart ? '<bar-style>heavy-light</bar-style>' : ''}${voltaStarts ? `<ending number="${m.volta}" type="start">${m.volta}.</ending>` : ''}${m.repStart ? '<repeat direction="forward"/>' : ''}</barline>\n`;
    }
    // donanım ve ölçü yalnız gerçekten değiştiklerinde yazılır (satır başlarında tekrarlanan donanım yeni donanım değildir)
    let keyEv = m.attrs.filter(a => a.kind === 'keysig').pop();
    let tsEv = m.attrs.filter(a => a.kind === 'timesig' && a.num && a.den).pop();
    const keySig = keyEv ? JSON.stringify(keyEv.keyMap) : null;
    if (keyEv && keySig === lastKey) keyEv = null;
    if (keyEv) lastKey = keySig;
    const tsSig = tsEv ? `${tsEv.num}/${tsEv.den}` : null;
    if (tsEv && tsSig === lastTime) tsEv = null;
    if (tsEv) lastTime = tsSig;
    if (mi === 0) {
      r.key = keyXml(keyEv ? keyEv.keyMap : {}, system);
      r.time = `<time${firstTs ? '' : ' print-object="no"'}><beats>${time[0]}</beats><beat-type>${time[1]}</beat-type></time>`;
      if (o.first !== false) r.tempo = `      <direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${doc.tempo}</per-minute></metronome></direction-type>${staffEl}<sound tempo="${doc.tempo}"/></direction>\n`;
    } else {
      if (keyEv) r.key = keyXml(keyEv.keyMap, system);
      if (tsEv) r.time = `<time><beats>${tsEv.num}</beats><beat-type>${tsEv.den}</beat-type></time>`;
    }
    // usûl toplamı (Zencir: "(120/4) 16/4"): MusicXML'de karşılığı yok, işaretin üstüne yazı olarak
    const tot = (m.attrs.filter(a => a.kind === 'timesig').pop() || { syms: [] }).syms[0];
    if (tot && tot.total && o.first !== false) xml += `      ${onStaff(`<direction placement="above"><direction-type><words>(${tot.total.num}/${tot.total.den})</words></direction-type></direction>`)}\n`;
    // ölçü tekrarı: işaret + ölçü boyu sus (çalınan notalar önceki ölçüdedir)
    const isRep = mm => !!mm && mm.evs.length > 0 && mm.evs.every(e => e.mrep);
    const mlen = Math.round(m.evs.reduce((a, e) => a + e.beats, 0) * DIV);
    r.dur = mlen;
    if (isRep(m) !== isRep(measures[mi - 1])) xml += isRep(m) ? '      <attributes><measure-style><measure-repeat type="start">1</measure-repeat></measure-style></attributes>\n'
      : '      <attributes><measure-style><measure-repeat type="stop"/></measure-style></attributes>\n';
    if (isRep(m)) {
      for (const ev of m.evs) for (const d of dirsBefore.get(ev) || []) xml += `      ${onStaff(d)}\n`;
      xml += `      <note><rest measure="yes"/><duration>${mlen}</duration>${voiceEl}${staffEl}</note>\n`;
      for (const ev of m.evs) for (const d of dirsAfter.get(ev) || []) xml += `      ${onStaff(d)}\n`;
    }
    // çok partili: bu portede hiç yazılmamış ölçü bütün ölçülük sus
    const allPad = o.pad && m.evs.length > 0 && m.evs.every(e => e.pad);
    // 2. ses: yazılmamış ölçü ve dolgu görünmez ilerlemedir (sus çizilmez)
    if (allPad) xml += o.second ? `      <forward><duration>${mlen}</duration>${voiceEl}${staffEl}</forward>\n`
      : `      <note><rest measure="yes"/><duration>${mlen}</duration>${voiceEl}${staffEl}</note>\n`;
    for (const ev of isRep(m) || allPad ? [] : m.evs) {
      for (const d of dirsBefore.get(ev) || []) xml += `      ${onStaff(d)}
`;
      const clef = ev.clef || (doc.staves[ev.staff] || {}).clef || 'treble';
      if (clef !== currentClef) { currentClef = clef; xml += `      <attributes>${clefXml(clef, o.staffNo)}</attributes>\n`; }
      const dur = Math.round(ev.beats * DIV);
      if (ev.pad) { // kısa kalan ölçünün dolgusu: görünmez sus
        xml += o.second ? `      <forward><duration>${dur}</duration>${voiceEl}${staffEl}</forward>\n`
          : `      <note print-object="no"><rest/><duration>${dur}</duration>${voiceEl}${staffEl}</note>\n`;
        continue;
      }
      if (ev.kind === 'rest') {
        const s = ev.syms[0];
        if (s.measure) xml += `      <note><rest measure="yes"/><duration>${dur}</duration>${voiceEl}${staffEl}</note>\n`;
        else xml += `      <note><rest/><duration>${dur}</duration>${voiceEl}<type>${TYPE[s.dur]}</type>${'<dot/>'.repeat(s.dots || 0)}${s.tuplet ? timeMod(s) : ''}${staffEl}</note>\n`;
        for (const d of dirsAfter.get(ev) || []) xml += `      ${onStaff(d)}\n`;
        continue;
      }
      const first = ev.syms[0];
      const tup = first.tuplet ? timeMod(first) : '';
      // çarpmalar asıl notadan önce (süresiz)
      (ev.graces || []).forEach((g, gi) => {
        const gh = (first.graces || [])[gi] || (first.graces || []).find(x => diatonic(clef, x.p) === g.d);
        const galt = alterOf(g.acc, system);
        const gs = graceSlur.get(first.id + ':' + gi);
        const gTie = gs && gs.tie ? '<tie type="start"/>' : '';
        const gNota = gs ? `<notations>${gs.tie ? '<tied type="start"/>' : `<slur type="start" number="${gs.num}" placement="below"/>`}</notations>` : '';
        xml += `      <note><grace slash="yes"/><pitch><step>${STEP[letterOf(g.d)]}</step>${galt ? `<alter>${galt}</alter>` : ''}<octave>${octaveOf(g.d)}</octave></pitch>` +
          `${gTie}${voiceEl}<type>eighth</type>${gh && gh.acc ? accidentalXml(gh.acc, system) : ''}${staffEl}${gNota}</note>\n`;
      });
      const HEAD_XML = { x: 'x', diamond: 'diamond', triangle: 'triangle', slash: 'slash' };
      const ORN_XML = { trill: '<trill-mark/>', mordent: '<inverted-mordent/>', mordentLower: '<mordent/>', turn: '<turn/>' };
      ev.pitches.forEach((p, k) => {
        const sym = ev.syms.find(s => s.id === p.symId) || first;
        const gStop = !p.tieCont && graceTieStop.has(sym.id) && diatonic(clef, graceTieStop.get(sym.id)) === p.d;
        const tieEl = (p.tieCont || gStop ? '<tie type="stop"/>' : '') + (p.tieStart ? '<tie type="start"/>' : '');
        let nota = (p.tieCont || gStop ? '<tied type="stop"/>' : '') + (p.tieStart ? '<tied type="start"/>' : '');
        if (k === 0) {
          for (const n of slurStop.get(first.id) || []) nota += `<slur type="stop" number="${n}"/>`;
          for (const n of slurStart.get(first.id) || []) nota += `<slur type="start" number="${n}" placement="above"/>`;
          if (glissStop.get(first.id)) nota += glissEl(glissStop.get(first.id), 'stop');
          if (first.gliss) nota += glissEl(first.gliss, 'start');
          if (tupletPos.get(first.id)) nota += `<tuplet type="${tupletPos.get(first.id)}" bracket="${first.beam ? 'no' : 'yes'}"/>`;
          // Seç modunda elle kaydırılmış işaret: relative-x/relative-y (onda biri aralık, yukarı +)
          const mo = k => { const o = first.markOff && first.markOff[k]; return o ? ` relative-x="${Math.round(o[0] * 10)}" relative-y="${Math.round(-o[1] * 10)}"` : ''; };
          const trem = tremOf(first), tk = (first.artic || []).find(a => /^trem\d$/.test(a));
          const tremEl = trem ? `<tremolo type="single"${tk ? mo(tk) : ''}>${trem}</tremolo>` : '';
          if (first.orn && ORN_XML[first.orn]) {
            const oa = ornAccs(first);
            nota += `<ornaments>${ORN_XML[first.orn].replace('/>', mo('orn') + '/>')}${oa.up ? accidentalMarkXml(oa.up, 'above', system) : ''}${oa.down ? accidentalMarkXml(oa.down, 'below', system) : ''}${tremEl}</ornaments>`;
          } else if (tremEl) nota += `<ornaments>${tremEl}</ornaments>`;
          const art = (first.artic || []).filter(a => ['staccato', 'tenuto', 'accent'].includes(a));
          if ((first.artic || []).includes('breath')) art.push('breath-mark');
          if (art.length) nota += `<articulations>${art.map(a => `<${a}${mo(a === 'breath-mark' ? 'breath' : a)}/>`).join('')}</articulations>`;
          const bow = (first.artic || []).filter(a => a === 'downbow' || a === 'upbow');
          if (bow.length) nota += `<technical>${bow.map(a => `<${a === 'downbow' ? 'down-bow' : 'up-bow'}${mo(a)}/>`).join('')}</technical>`;
          if ((first.artic || []).includes('fermata')) nota += `<fermata type="upright"${mo('fermata')}/>`;
        }
        if (first.arp && ev.pitches.length > 1) nota += '<arpeggiate/>'; // akorun her sesinde
        const notations = nota ? `<notations>${nota}</notations>` : '';
        const lyric = k === 0 ? lyricXml(first) : '';
        const head = sym.heads.find(h => diatonic(clef, h.p) === p.d);
        const cour = head && !head.acc && !p.tieCont ? (courtesy.get(sym.id) || []).find(c => c.p === head.p) : null;
        const shown = head && head.acc ? accidentalXml(head.acc, system) : cour ? accidentalXml(cour.acc, system, true) : '';
        const alter = alterOf(p.acc, system);
        const beams = k === 0 ? (beamState.get(first.id) || []).map(b => `<beam number="${b.num}">${b.val}</beam>`).join('') : '';
        xml += `      <note>${k > 0 ? '<chord/>' : ''}<pitch><step>${STEP[letterOf(p.d)]}</step>${alter ? `<alter>${alter}</alter>` : ''}<octave>${octaveOf(p.d)}</octave></pitch>` +
          `<duration>${dur}</duration>${tieEl}${voiceEl}<type>${TYPE[first.dur]}</type>${'<dot/>'.repeat(first.dots || 0)}${shown}${tup}${first.stem && first.dur !== 'w' ? `<stem>${first.stem}</stem>` : ''}${sym.head && HEAD_XML[sym.head] ? `<notehead>${HEAD_XML[sym.head]}</notehead>` : ''}${staffEl}${beams}${notations}${lyric}</note>\n`;
      });
      for (const d of dirsAfter.get(ev) || []) xml += `      ${onStaff(d)}\n`;
    }
    r.body = xml;
    const repEnd = m.barKind === 'repEnd' || m.barKind === 'repBoth';
    const stopType = voltaStops ? (m.volta === 1 || repEnd ? 'stop' : 'discontinue') : null;
    // kesik ölçü çizgisi (Zencir'in iç usûlleri): MuseScore'daki gibi ölçü bölünür, çizgi "dashed", sonraki parça sayılmaz (implicit)
    r.implicit = mi > 0 && measures[mi - 1].barKind === 'dashed';
    if (repEnd || stopType || mi === measures.length - 1 || m.barKind === 'double' || m.barKind === 'dashed') {
      const style = repEnd || mi === measures.length - 1 ? 'light-heavy' : m.barKind === 'double' ? 'light-light' : m.barKind === 'dashed' ? 'dashed' : 'regular';
      r.right = `      <barline location="right"><bar-style>${style}</bar-style>${stopType ? `<ending number="${m.volta}" type="${stopType}"/>` : ''}${repEnd ? '<repeat direction="backward"/>' : ''}</barline>\n`;
    }
  });
  return out;
}

const HEAD = (doc, partList) => {
  const cx = creditsXml(doc);
  return `<?xml version="1.0" encoding="UTF-8" standalone="no"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="3.1">
  <work><work-title>${esc(kunyeOf(doc).title)}</work-title></work>
  <identification>${cx.creators}<encoding><software>Nota Defteri</software></encoding>${cx.misc}</identification>
  ${cx.credits}
  ${partList}
`;
};

export function toMusicXML(doc) {
  if (isMultiDoc(doc)) return multiXML(doc);
  const ms = staffMeasures(doc, buildEvents(doc));
  let xml = HEAD(doc, '<part-list><score-part id="P1"><part-name>Melodi</part-name></score-part></part-list>') + '  <part id="P1">\n';
  ms.forEach((r, mi) => {
    xml += `    <measure number="${mi + 1}"${r.implicit ? ' implicit="yes"' : ''}>\n` + r.print + r.left;
    if (mi === 0) xml += `      <attributes><divisions>${DIV}</divisions>${r.key}${r.time}${clefXml(r.clef0)}</attributes>\n` + r.tempo;
    else if (r.key || r.time) xml += `      <attributes>${r.key}${r.time}</attributes>\n`;
    xml += r.navStart + r.body + r.navEnd + r.right + '    </measure>\n';
  });
  return xml + `  </part>\n</score-partwise>\n`;
}

const GROUP_SYMBOL = { bracket: 'bracket', brace: 'brace', line: 'line' };
/** Çok partili eser: her parti bir <part>; çok porteli partide <staves>, portelerin arasında <backup> */
function multiXML(doc) {
  const { lanes, lviews, lstreams } = scoreEvents(doc);
  const pid = i => `P${i + 1}`;
  // 2. sesin görünümünde portenin yazıları, çatalları vb. yok (1. seste bir kez yazılır)
  const SECOND_SKIP = new Set(['text', 'hairpin', 'ottava', 'pedal', 'volta', 'nav']);
  const idx = id => doc.parts.findIndex(p => p.id === id);
  // parti listesi: gruplar (ayraç, ölçü çizgisi) ve partiler
  let list = '<part-list>';
  doc.parts.forEach((p, i) => {
    (doc.groups || []).forEach((g, gi) => {
      if (idx(g.first) === i) list += `<part-group type="start" number="${gi + 1}"><group-symbol>${GROUP_SYMBOL[g.kind] || 'bracket'}</group-symbol><group-barline>${g.bar !== false ? 'yes' : 'no'}</group-barline></part-group>`;
    });
    const ins = instrument(p.instr);
    const name = partName(p) || 'Melodi', abbr = partName(p, true);
    list += `<score-part id="${pid(i)}"><part-name>${esc(name)}</part-name>${abbr ? `<part-abbreviation>${esc(abbr)}</part-abbreviation>` : ''}` +
      `<score-instrument id="${pid(i)}-I1"><instrument-name>${esc(ins.name)}</instrument-name></score-instrument>` +
      (ins.unpitched
        ? `<midi-instrument id="${pid(i)}-I1"><midi-channel>10</midi-channel><midi-program>1</midi-program>${ins.drum ? `<midi-unpitched>${ins.drum + 1}</midi-unpitched>` : ''}</midi-instrument></score-part>`
        : `<midi-instrument id="${pid(i)}-I1"><midi-channel>${(i % 15) + (i % 15 >= 9 ? 2 : 1)}</midi-channel><midi-program>${partProgram(p) + 1}</midi-program></midi-instrument></score-part>`);
    (doc.groups || []).forEach((g, gi) => { if (idx(g.last) === i) list += `<part-group type="stop" number="${gi + 1}"/>`; });
  });
  list += '</part-list>';
  let xml = HEAD(doc, list);
  let firstDone = false;
  doc.parts.forEach((p, i) => {
    const ks = partStaves(doc, p.id);
    const multi = ks.length > 1;
    // porte başına şeritler (1. ses, varsa 2. ses); MusicXML sesleri: j. portede 1 + 4j ve 2 + 4j
    const lanesOf = ks.flatMap((k, j) => lanes.map((l, li) => ({ ...l, li, j })).filter(l => l.staff === k));
    const twoVoices = lanesOf.some(l => l.voice === 2);
    const staffEl = j => (multi ? `<staff>${j + 1}</staff>` : '');
    const per = lanesOf.map(({ li, j, voice }) => {
      const view = lviews[li];
      // partisyon yazıları (tempo, prova harfi) yalnız eserin ilk portesinde
      let v = firstDone ? { ...view, symbols: view.symbols.filter(s => !(s.type === 'text' && isGlobal(s))) } : view;
      if (voice === 2) v = { ...v, symbols: v.symbols.filter(s => !SECOND_SKIP.has(s.type)) };
      const r = staffMeasures(v, lstreams[li], { staffNo: multi ? j + 1 : 0, voice: (multi || twoVoices ? 4 * j : 0) + voice, first: !firstDone, pad: true, second: voice === 2 });
      if (voice === 1) firstDone = true;
      r.lane = { j, voice };
      return r;
    });
    const M = Math.max(...per.map(r => r.length));
    const pxStart = xml.length;
    xml += `  <part id="${pid(i)}">\n`;
    for (let mi = 0; mi < M; mi++) {
      const r0 = per[0][mi] || { print: '', left: '', right: '', key: '', time: '', tempo: '', navStart: '', navEnd: '', body: '', dur: 0 };
      xml += `    <measure number="${mi + 1}"${r0.implicit ? ' implicit="yes"' : ''}>\n` + r0.print + r0.left;
      if (mi === 0) {
        xml += `      <attributes><divisions>${DIV}</divisions>${r0.key}${r0.time}${multi ? `<staves>${ks.length}</staves>` : ''}` +
          per.filter(r => r.lane.voice === 1).map(r => clefXml(r[0] ? r[0].clef0 : 'treble', multi ? r.lane.j + 1 : 0)).join('') +
          ks.map((k, j) => doc.staves[k].lines && doc.staves[k].lines !== 5 ? `<staff-details${multi ? ` number="${j + 1}"` : ''}><staff-lines>${doc.staves[k].lines}</staff-lines></staff-details>` : '').join('') + transposeXml(partTranspose(p)) + '</attributes>\n' + r0.tempo;
      } else if (r0.key || r0.time) xml += `      <attributes>${r0.key}${r0.time}</attributes>\n`;
      xml += r0.navStart;
      per.forEach((r, j) => {
        const rm = r[mi];
        if (j > 0) xml += `      <backup><duration>${(per[j - 1][mi] || r0).dur}</duration></backup>\n`;
        const { j: sj, voice } = r.lane, vn = (multi || twoVoices ? 4 * sj : 0) + voice;
        if (rm) xml += rm.body;
        else if (voice === 2) xml += `      <forward><duration>${r0.dur}</duration><voice>${vn}</voice>${staffEl(sj)}</forward>\n`;
        else xml += `      <note><rest measure="yes"/><duration>${r0.dur}</duration><voice>${vn}</voice>${staffEl(sj)}</note>\n`;
      });
      xml += r0.navEnd + r0.right + '    </measure>\n';
    }
    xml += '  </part>\n';
    if (instrument(p.instr).unpitched) xml = xml.slice(0, pxStart) + unpitchedXml(xml.slice(pxStart), doc.staves[ks[0]].lines === 1);
  });
  return xml + '</score-partwise>\n';
}
