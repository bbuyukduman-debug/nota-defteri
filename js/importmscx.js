// MuseScore (.mscz / .mscx) içe aktarma — MuseScore 4 biçimi hedeflenir, MuseScore 3 elden geldiğince.
// Yol: .mscx okunur → MusicXML'e çevrilir → importMusicXML ile deftere alınır (yerleşim ve işaret mantığı tek yerde).
// Türk mûsikîsi dosyalarında koma bemolü çoğu kez "Stein çeyrek ton bemolü" (ters bemol) glifiyle yazılır;
// bu glif AEU koma bemolü olarak okunur.

import { harmonyXml } from './chords.js';
import { parseCredits, creditsXml } from './kunye.js';
import { parseXML, unzipEntries, importMusicXML, assembleScore, guessInstrument, isAeuXml } from './importxml.js';
import { ACCS } from './accidentals.js';

const kids = (el, name) => el ? el.children.filter(c => c.name === name) : [];
const kid = (el, name) => el ? el.children.find(c => c.name === name) : undefined;
const txt = (el, name) => { const k = kid(el, name); return k ? k.text.trim() : undefined; };
/** MuseScore ölçüsünün düzen kırılması (MuseScore 3/4: <Measure><LayoutBreak><subtype>…) */
function layoutBreakOf(meas) {
  const els = [...kids(meas, 'LayoutBreak'), ...kids(meas, 'voice').flatMap(v => kids(v, 'LayoutBreak'))];
  const subs = els.map(e => txt(e, 'subtype'));
  if (subs.includes('page')) return 'page';
  if (subs.includes('line') || subs.includes('section')) return 'line';
  if (subs.includes('noBreak')) return 'keep';
  return null;
}
const esc = s => String(s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));

// MuseScore yazı öğesinin düz metni (<b>, <i>, <font> içi dahil; nota simgeleri ♩ olur)
const SYMS = { metNoteQuarterUp: '♩', metNoteHalfUp: '𝅗𝅥', metNote8thUp: '♪', metAugmentationDot: '.' };
function plain(el) {
  if (!el) return '';
  if (el.name === 'sym') return SYMS[(el.text || '').trim()] || '';
  return el.children.map(plain).join('') + (el.text || '');
}
const dirXml = (place, dt, extra = '') => `<direction placement="${place}"><direction-type>${dt}</direction-type>${extra}</direction>`;
/** Ölçüdeki nüans, sahne yazısı, ifade, tempo ve çatal öğeleri → MusicXML <direction> */
function msDirection(el, firstTempo) {
  const pl = txt(el, 'placement');
  if (el.name === 'Dynamic') {
    const t = (txt(el, 'subtype') || plain(kid(el, 'text'))).trim();
    return t ? dirXml(pl || 'below', /^[pmfsrzn]+$/.test(t) ? `<dynamics><${t}/></dynamics>` : `<dynamics><other-dynamics>${esc(t)}</other-dynamics></dynamics>`) : '';
  }
  if (el.name === 'StaffText' || el.name === 'Expression' || el.name === 'SystemText') {
    const t = plain(kid(el, 'text')).trim();
    const k = kid(el, 'text');
    const b = k && k.children.some(c => c.name === 'b') ? ' font-weight="bold"' : '';
    const i = el.name === 'Expression' || (k && k.children.some(c => c.name === 'i')) ? ' font-style="italic"' : '';
    return t ? dirXml(pl || (el.name === 'Expression' ? 'below' : 'above'), `<words${b}${i}>${esc(t)}</words>`) : '';
  }
  if (el.name === 'Tempo') {
    if (firstTempo) return ''; // eserin temposu
    const bpm = Math.round(parseFloat(txt(el, 'tempo') || '0') * 60);
    const words = plain(kid(el, 'text')).replace(/[♩♪𝅗𝅥]/gu, '').replace(/=\s*\d+(\.\d+)?/, '').replace(/\s+/g, ' ').trim(); // simgenin yeri metinde korunmaz
    const dt = words ? `<words font-weight="bold">${esc(words)}${bpm ? ` ♩ = ${bpm}` : ''}</words>` : `<metronome><beat-unit>quarter</beat-unit><per-minute>${bpm}</per-minute></metronome>`;
    return bpm ? dirXml('above', dt, `<sound tempo="${bpm}"/>`) : '';
  }
  if (el.name === 'Spanner' && el.attrs.type === 'HairPin') {
    const hp = kid(el, 'HairPin');
    const n = 1;
    if (hp && kid(el, 'next')) {
      const st = txt(hp, 'subtype') || '0', dim = st === '1' || st === '3';
      // 2 / 3: cresc. / dim. çizgisi (sözcük + kesik çizgi)
      if (st === '2' || st === '3') return `<direction placement="${txt(hp, 'placement') || 'below'}"><direction-type><words>${dim ? 'dim.' : 'cresc.'}</words></direction-type><direction-type><dashes type="start" number="${n}"/></direction-type></direction>`;
      return dirXml(txt(hp, 'placement') || 'below', `<wedge type="${dim ? 'diminuendo' : 'crescendo'}" number="${n}"/>`);
    }
    // bitiş öğesi türünü taşımaz: hem çatalı hem çizgiyi kapatır (hangisi açıksa)
    if (kid(el, 'prev')) return dirXml('below', `<wedge type="stop" number="${n}"/>`) + dirXml('below', `<dashes type="stop" number="${n}"/>`);
  }
  return '';
}

// MuseScore arıza adı → bizim arıza kodu
const MS_ACC = {
  accidentalSharp: 'sharp', accidentalFlat: 'flat', accidentalNatural: 'natural',
  accidentalDoubleSharp: 'sharp', accidentalDoubleFlat: 'flat',
  accidentalQuarterToneFlatStein: 'b1', accidentalQuarterToneSharpStein: 'd1',
  accidentalNarrowReversedFlat: 'b1', accidentalReversedFlatArrowDown: 'b1',
  accidentalThreeQuarterTonesFlatZimmermann: 'b8', accidentalThreeQuarterTonesSharpStein: 'd8',
  accidentalQuarterToneFlatArrowUp: 'b1', accidentalQuarterToneSharpArrowDown: 'd1',
};
for (const [code, a] of Object.entries(ACCS)) MS_ACC[a.smufl] = MS_ACC[a.smufl] || code; // AEU SMuFL adları doğrudan
const AEU_ONLY = new Set(['b1', 'b4', 'b8', 'd1', 'd5', 'd8']);
function msAcc(name, warn) {
  if (!name) return null;
  if (MS_ACC[name]) {
    if (/Double/.test(name)) warn('Çift diyez/bemol tek arıza olarak alındı.');
    return MS_ACC[name];
  }
  warn(`Tanınmayan arıza (${name}) en yakın düz arızaya çevrildi.`);
  return /Flat/i.test(name) ? 'flat' : /Sharp/i.test(name) ? 'sharp' : 'natural';
}

const STEP = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const SEMI = [0, 2, 4, 5, 7, 9, 11];
const FIFTHS_LETTER = [3, 0, 4, 1, 5, 2, 6]; // F C G D A E B
const TYPE = { whole: 'whole', half: 'half', quarter: 'quarter', eighth: 'eighth', '16th': '16th', '32nd': '32nd', '64th': '32nd', breve: 'whole', long: 'whole' };
const BEATS = { whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25, '32nd': 0.125 };

/** tpc (beşliler çizgisi) → harf ve yarım ton arıza */
function fromTpc(tpc) {
  const letter = FIFTHS_LETTER[((tpc + 1) % 7 + 7) % 7];
  const alter = Math.floor((tpc + 1) / 7) - 2;
  return { letter, alter };
}

/** "3/4" gibi süreyi (birlik cinsinden) nota türüne çevir */
function fracToType(frac) {
  const [a, b] = frac.split('/').map(Number);
  const beats = 4 * a / b;
  for (const [t, v] of Object.entries(BEATS)) {
    if (Math.abs(v - beats) < 1e-6) return { type: t, dots: 0 };
    if (Math.abs(v * 1.5 - beats) < 1e-6) return { type: t, dots: 1 };
    if (Math.abs(v * 1.75 - beats) < 1e-6) return { type: t, dots: 2 };
  }
  return { type: 'whole', dots: 0 };
}

// Usûl düzümüne göre kiriş grupları (sekizlik sayısı) — Türk mûsikîsi ezgi yazım alışkanlığı
const GROUPS_8 = { 2: [2], 3: [3], 4: [2, 2], 5: [2, 3], 6: [3, 3], 7: [3, 2, 2], 8: [3, 2, 3], 9: [2, 2, 2, 3], 10: [3, 2, 2, 3], 12: [3, 3, 3, 3] };
/** Ölçüdeki kiriş grubu sınırları (dörtlük cinsinden, birikimli) */
function beamGrid([num, den]) {
  let sizes; // dörtlük cinsinden grup uzunlukları
  if (den === 8) sizes = (GROUPS_8[num] || Array.from({ length: Math.ceil(num / 2) }, (_, i) => Math.min(2, num - 2 * i))).map(n => n / 2);
  else if (den === 16) sizes = Array.from({ length: Math.ceil(num / 4) }, (_, i) => Math.min(4, num - 4 * i) / 4);
  else sizes = Array.from({ length: Math.max(1, Math.round(num * 4 / den)) }, () => 1); // x/4, x/2: her dörtlük
  const out = [];
  let acc = 0;
  for (const s of sizes) { acc += s; out.push(acc); }
  return out;
}

/** .mscx metnini MusicXML'e çevir */
/** MuseScore anahtar adı → yazılı anahtar (G8vb gibi oktav işaretli olanlar sol/fa) ve MusicXML'i */
function msClef(code) {
  const c = String(code || 'G');
  const clef = c.startsWith('F') ? 'bass' : c === 'C3' ? 'alto' : c === 'C4' ? 'tenor' : 'treble';
  return { clef, octave: /8vb/.test(c) ? -1 : /8va/.test(c) ? 1 : 0 };
}
const CLEF_XML = { treble: '<clef><sign>G</sign><line>2</line></clef>', bass: '<clef><sign>F</sign><line>4</line></clef>',
  alto: '<clef><sign>C</sign><line>3</line></clef>', tenor: '<clef><sign>C</sign><line>4</line></clef>' };

/**
 * .mscx → tek porteli MusicXML. staffIndex: dönüştürülecek porte (çok partili içe aktarmada her porte ayrı);
 * unit: { clef (porte başı anahtarı), chromatic (göçürme: notalar ve donanım yazıldığı gibi alınır) } — verilmezse
 * eski davranış: ilk porte, öteki porteler için uyarı.
 */
export function mscxToMusicXML(mscxText, staffIndex = 0, unit = null) {
  const warnings = new Set();
  const warn = w => warnings.add(w);
  const root = parseXML(mscxText);
  const ms = kid(root, 'museScore');
  if (!ms) throw new Error('MuseScore dosyası değil');
  const version = parseFloat(ms.attrs.version || '0');
  if (version && version < 3) warn(`Eski MuseScore sürümü (${version}); bazı öğeler eksik gelebilir.`);
  const score = kid(ms, 'Score');
  if (!score) throw new Error('Score bulunamadı');

  const meta = {};
  for (const m of kids(score, 'metaTag')) meta[m.attrs.name] = m.text.trim();
  const parts = kids(score, 'Part');
  const staves = kids(score, 'Staff').filter(s => s.attrs.id);
  if (!staves.length) throw new Error('porte bulunamadı');
  if (!unit && staves.length > 1) warn(`Yalnız ilk porte alındı; ${staves.length - 1} porte (${parts.slice(1).map(p => txt(p, 'trackName')).filter(Boolean).join(', ') || 'diğer bölümler'}) atlandı.`);
  const staff = staves[staffIndex];
  const tr = unit && unit.chromatic ? unit.chromatic : 0; // göçüren çalgı: yazılı perde = duyulan − göçürme

  // başlık: VBox içindeki başlık/alt başlık, yoksa üst bilgiler
  let title = '', subtitle = '';
  const kun = {};
  for (const t of kids(kid(staves[0], 'VBox'), 'Text')) {
    const style = txt(t, 'style'), val = (kid(t, 'text') || { text: '' }).text.trim();
    if (style === 'title' && val) title = val;
    if (style === 'subtitle' && val) subtitle = val.replace(/^\(|\)$/g, '');
    // bestekâr sağda, söz yazarı (poet/lyricist) solda; "Usûl:", "Beste:", "Güfte:" önekleri her yerde tanınır
    if (style === 'composer') parseCredits(val, 'composer', kun);
    if (style === 'poet' || style === 'lyricist') parseCredits(val, 'lyricist', kun);
    if (!['title', 'subtitle', 'composer', 'poet', 'lyricist'].includes(style)) parseCredits(val, null, kun);
  }
  title = title || meta.workTitle || meta.movementTitle || 'MuseScore eseri';
  subtitle = subtitle || meta.subtitle || '';
  // üst bilgiler (metaTag) yalnız sayfada yazı yoksa; onlarda da önek tanınır (ör. lyricist = "Usûl: Düyek")
  parseCredits(meta.composer, 'composer', kun);
  parseCredits(meta.lyricist || meta.poet, 'lyricist', kun);
  const head = creditsXml({ title, subtitle, usul: kun.usul, composer: kun.composer, lyricist: kun.lyricist, copyright: meta.copyright });

  let isAeu = false;
  let keyMap = {};          // harf → arıza (donanım; ölçü içi kural importMusicXML'de)
  let time = [4, 4];
  let tempo = null;
  const measuresXml = [];
  const voltaStops = new Map(); // ölçü no → son numarası
  let multiVoice = false;
  const measures = kids(staff, 'Measure');

  // dönüş işaretleri: sıraları görevlerini belirler (1. senyö başta, 2. senyö sonda; 1. coda sonda, 2. coda başta)
  const navEls = meas => [...meas.children, ...kids(meas, 'voice').flatMap(v => v.children)].filter(e => e.name === 'Marker' || e.name === 'Jump');
  const markerText = el => { const t = kid(el, 'text'); return t ? t.text.trim() : ''; };
  const totalSegno = measures.flatMap(navEls).filter(e => e.name === 'Marker' && /segno/i.test(txt(e, 'label') || '')).length;
  let segnoN = 0, codaN = 0;
  const NAV_DIR = {
    segno: { start: '<direction placement="above"><direction-type><segno/></direction-type><sound segno="segno"/></direction>', end: '<direction placement="above"><direction-type><segno/></direction-type><sound dalsegno="segno"/></direction>' },
    coda: { start: '<direction placement="above"><direction-type><coda/></direction-type><sound coda="coda"/></direction>', end: '<direction placement="above"><direction-type><coda/></direction-type><sound tocoda="coda"/></direction>' },
  };

  measures.forEach((meas, mi) => {
    let navStart = '', navEnd = '';
    for (const el of navEls(meas)) {
      const label = (txt(el, 'label') || '').toLowerCase();
      if (el.name === 'Marker') {
        if (/segno/.test(label)) { navStart += segnoN === 0 ? NAV_DIR.segno.start : ''; navEnd += segnoN === 0 ? '' : NAV_DIR.segno.end; segnoN++; }
        else if (/coda/.test(label)) { if (codaN === 0) navEnd += NAV_DIR.coda.end; else navStart += NAV_DIR.coda.start; codaN++; }
        else if (label === 'fine') {
          const w = markerText(el);
          navEnd += `<direction placement="below"><direction-type><words>${/^fin/i.test(w) ? 'Fin' : 'Son'}</words></direction-type><sound fine="yes"/></direction>`;
        }
      } else {
        const to = (txt(el, 'jumpTo') || '').toLowerCase();
        if (to === 'start') navEnd += '<direction placement="below"><direction-type><words>D.C.</words></direction-type><sound dacapo="yes"/></direction>';
        else if (/segno/.test(to) && totalSegno < 2) navEnd += NAV_DIR.segno.end;
      }
    }
    const voices = kids(meas, 'voice');
    if (voices.length > 1 && voices.slice(1).some(v => kids(v, 'Chord').length)) multiVoice = true;
    const voice = voices[0] || meas; // MuseScore 3'te öğeler doğrudan ölçü altında olabilir
    let attrs = '', left = '', right = '', notes = '';
    if (kid(meas, 'startRepeat')) left += '<repeat direction="forward"/>';
    const endRep = kid(meas, 'endRepeat');

    // önce donanım/ölçü/anahtar
    for (const el of voice.children) {
      if (el.name === 'KeySig') {
        let keyXml;
        if (txt(el, 'custom') === '1' || kids(el, 'CustDef').length) {
          keyMap = {};
          const parts = [];
          for (const cd of kids(el, 'CustDef')) {
            const def = kid(cd, 'def');
            const letter = def ? parseInt(def.attrs.degree, 10) : 0;
            const acc = msAcc(txt(cd, 'sym'), warn);
            if (AEU_ONLY.has(acc)) isAeu = true;
            keyMap[letter] = acc;
            parts.push(`<key-step>${STEP[letter]}</key-step><key-alter>${(ACCS[acc].cents / 100).toFixed(4)}</key-alter><key-accidental smufl="${ACCS[acc].smufl}">other</key-accidental>`);
          }
          keyXml = `<key>${parts.join('')}</key>`;
        } else {
          const n = parseInt((tr ? txt(el, 'actualKey') : undefined) ?? txt(el, 'concertKey') ?? txt(el, 'accidental') ?? '0', 10) || 0;
          keyMap = {};
          (n > 0 ? [3, 0, 4, 1, 5, 2, 6] : [6, 2, 5, 1, 4, 0, 3]).slice(0, Math.abs(n)).forEach(l => { keyMap[l] = n > 0 ? 'sharp' : 'flat'; });
          keyXml = `<key><fifths>${n}</fifths></key>`;
        }
        attrs += keyXml;
      }
      if (el.name === 'TimeSig') {
        time = [parseInt(txt(el, 'sigN'), 10) || 4, parseInt(txt(el, 'sigD'), 10) || 4];
        attrs += `<time><beats>${time[0]}</beats><beat-type>${time[1]}</beat-type></time>`;
      }
      if (el.name === 'Clef') {
        const t = (unit ? txt(el, 'transposingClefType') : undefined) || txt(el, 'concertClefType') || txt(el, 'clefType') || 'G';
        attrs += unit ? CLEF_XML[msClef(t).clef] : t.startsWith('F') ? '<clef><sign>F</sign><line>4</line></clef>' : '<clef><sign>G</sign><line>2</line></clef>';
      }
      if (el.name === 'Tempo' && txt(el, 'tempo') && tempo === null) tempo = Math.round(parseFloat(txt(el, 'tempo')) * 60);
      if (el.name === 'Spanner' && el.attrs.type === 'Volta' && kid(el, 'Volta')) {
        const v = kid(el, 'Volta');
        const n = parseInt(txt(v, 'endings') || (txt(v, 'beginText') || '1').replace(/\D/g, ''), 10) || 1;
        const len = parseInt(txt(kid(kid(el, 'next'), 'location'), 'measures') || '1', 10) || 1;
        left += `<ending number="${n}" type="start">${n}.</ending>`;
        voltaStops.set(mi + len - 1, n);
      }
    }
    if (mi === 0 && !attrs.includes('<key')) attrs = '<key><fifths>0</fifths></key>' + attrs;
    if (mi === 0 && unit && unit.clef && !attrs.includes('<clef')) attrs += CLEF_XML[unit.clef];

    // notalar
    let pos = 0;              // ölçü içindeki konum (dörtlük)
    let tuplet = null;        // {count}
    let beamGroup = null;     // otomatik kiriş grubu {start, notes:[index]}
    const noteRecs = [];
    const grid = beamGrid(time); // kiriş grupları (dörtlük cinsinden sınırlar)
    const groupOf = p => { let i = 0; while (i < grid.length - 1 && p >= grid[i] - 1e-6) i++; return i; };
    let pendDirs = [], pendFerm = false;
    for (const el of voice.children) {
      if (el.name === 'Fermata') { pendFerm = true; continue; } // MuseScore 3.1+: fermata akordan önce, ayrı öğe
      if (['Dynamic', 'StaffText', 'Expression', 'SystemText', 'Tempo', 'Spanner'].includes(el.name)) {
        const isFirstTempo = el.name === 'Tempo' && mi === 0 && pos === 0 && !noteRecs.length;
        const d = msDirection(el, isFirstTempo);
        if (d) pendDirs.push(d);
        continue;
      }
      if (el.name === 'Tuplet') { tuplet = { first: true, n: parseInt(txt(el, 'actualNotes') || '3', 10), normal: parseInt(txt(el, 'normalNotes') || '2', 10) }; continue; }
      if (el.name === 'endTuplet') { if (noteRecs.length) noteRecs[noteRecs.length - 1].tupletStop = true; tuplet = null; continue; }
      if (el.name === 'Harmony') { // akor sembolü (MuseScore 4.4+: <harmonyInfo> içinde)
        const hi = kid(el, 'harmonyInfo') || el;
        const rt = txt(hi, 'root'), bs = txt(hi, 'base') ?? txt(hi, 'bass');
        const nm = (txt(hi, 'name') || '').trim();
        const a = v => (v > 0 ? '#' : v < 0 ? 'b' : '');
        const note = t => { const r = fromTpc(parseInt(t, 10)); return STEP[r.letter] + a(r.alter); };
        const text = rt != null ? note(rt) + nm + (bs != null ? '/' + note(bs) : '') : /^N\.?C\.?$/i.test(nm) ? 'N.C.' : '';
        const hx = text ? harmonyXml(text, ' placement="above"') : '';
        if (hx) pendDirs.push(hx);
        continue;
      }
      if (el.name === 'Breath') { if (noteRecs.length) noteRecs[noteRecs.length - 1].breath = true; continue; } // nefes işareti notadan sonra gelir
      if (el.name !== 'Chord' && el.name !== 'Rest') continue;
      const grace = ['acciaccatura', 'appoggiatura', 'grace4', 'grace16', 'grace32', 'grace8after', 'grace16after', 'grace32after'].some(g => kid(el, g));
      let type = TYPE[txt(el, 'durationType')] || null, dots = parseInt(txt(el, 'dots') || '0', 10);
      if (!type) { const f = fracToType(txt(el, 'duration') || `${time[0]}/${time[1]}`); type = f.type; dots = f.dots; }
      const beats = BEATS[type] * (dots === 1 ? 1.5 : dots === 2 ? 1.75 : 1) * (tuplet ? tuplet.normal / tuplet.n : 1);
      const rec = { el, type, dots, grace, rest: el.name === 'Rest', tuplet: tuplet ? { n: tuplet.n, normal: tuplet.normal } : null, tupletStart: tuplet && tuplet.first, pos, beats };
      if (tuplet) tuplet.first = false;
      // kiriş: usûl düzümüne göre grup; MuseScore ayarı önceliklidir
      //   mid / begin16 / begin32 → kirişi sürdür, begin → yeni kiriş, no → kirişsiz
      const beamMode = txt(el, 'BeamMode');
      const beamable = !rec.rest && !grace && BEATS[type] <= 0.5;
      const g = groupOf(pos);
      const cont = beamGroup && (/^(mid|begin16|begin32|begin64)$/.test(beamMode || '') || (!beamMode || beamMode === 'auto') && beamGroup.g === g);
      if (beamable && beamMode !== 'no' && cont && beamMode !== 'begin') beamGroup.idx.push(noteRecs.length);
      else if (beamable && beamMode !== 'no') beamGroup = { g, idx: [noteRecs.length] };
      else if (!grace) beamGroup = null;
      rec.beamGroup = beamable && beamMode !== 'no' ? beamGroup : null;
      if (pendDirs.length && !grace) { rec.pre = pendDirs; pendDirs = []; }
      if (pendFerm && !grace) { rec.fermata = true; pendFerm = false; }
      noteRecs.push(rec);
      if (!grace) pos += beats;
    }
    const tailDirs = pendDirs.join('');

    for (const rec of noteRecs) {
      const { el } = rec;
      const dot = '<dot/>'.repeat(rec.dots);
      const tm = rec.tuplet ? `<time-modification><actual-notes>${rec.tuplet.n}</actual-notes><normal-notes>${rec.tuplet.normal}</normal-notes></time-modification>` : '';
      const bg = rec.beamGroup && rec.beamGroup.idx.length > 1 ? rec.beamGroup : null;
      const bi = bg ? bg.idx.indexOf(noteRecs.indexOf(rec)) : -1;
      const beam = bg ? `<beam number="1">${bi === 0 ? 'begin' : bi === bg.idx.length - 1 ? 'end' : 'continue'}</beam>` : '';
      if (rec.pre) notes += rec.pre.join('');
      if (rec.rest) {
        notes += `<note><rest/><duration>1</duration><voice>1</voice><type>${rec.type}</type>${dot}${tm}</note>`;
        continue;
      }
      // chord düzeyi işaretler: legato, süsleme, güfte
      let chordNota = '';
      for (const sp of kids(el, 'Spanner')) {
        if (sp.attrs.type !== 'Slur') continue;
        if (kid(sp, 'next')) chordNota += '<slur type="start" number="1"/>';
        if (kid(sp, 'prev')) chordNota += '<slur type="stop" number="1"/>';
      }
      const ornEls = [...kids(el, 'Ornament'), ...kids(el, 'Articulation')];
      for (const o of ornEls) {
        const st = txt(o, 'subtype') || '';
        const ox = st === 'ornamentTrill' ? '<trill-mark/>' : st === 'ornamentShortTrill' || st === 'ornamentPrallMordent' ? '<inverted-mordent/>' :
          st === 'ornamentMordent' ? '<mordent/>' : st === 'ornamentTurn' ? '<turn/>' : '';
        if (!ox) continue;
        // MuseScore 4.2+: süslemenin arızaları <accidentalAbove>/<accidentalBelow> içinde (ya da doğrudan <Accidental>)
        let marks = '';
        const accName = a => txt(a, 'subtype') || a.text.trim();
        const markOf = (a, place) => {
          const code = msAcc(accName(a), warn);
          if (!code) return;
          marks += code === 'natural' ? `<accidental-mark placement="${place}">natural</accidental-mark>` : `<accidental-mark placement="${place}" smufl="${ACCS[code].smufl}">other</accidental-mark>`;
        };
        for (const [tag, place] of [['accidentalAbove', 'above'], ['accidentalBelow', 'below']])
          for (const w of kids(o, tag)) { const a = kid(w, 'Accidental') || w; markOf(a, place); }
        for (const a of kids(o, 'Accidental')) markOf(a, /below/i.test(txt(a, 'placement') || '') ? 'below' : 'above');
        chordNota += `<ornaments>${ox}${marks}</ornaments>`;
      }
      // artikülasyon: articStaccatoAbove, articTenutoBelow, articAccentAbove, articMarcato…, eski sürümlerde fermata da
      const arts = new Set();
      for (const o of kids(el, 'Articulation')) {
        const st = txt(o, 'subtype') || '';
        if (/fermata/i.test(st)) { rec.fermata = true; continue; }
        if (/Staccat|Spiccato/.test(st) || /^staccato/i.test(st)) arts.add('staccato');
        if (/Tenuto/.test(st) || /^tenuto/i.test(st)) arts.add('tenuto');
        if (/Accent|Marcato/.test(st) || /^(sforzato|marcato)/i.test(st)) arts.add('accent');
      }
      if (rec.breath) arts.add('breath-mark');
      if (arts.size) chordNota += `<articulations>${[...arts].map(a => `<${a}/>`).join('')}</articulations>`;
      // tremolo: <Tremolo><subtype>r8 | r16 | r32</subtype> (tek notalık; iki nota arası c8… atlanır)
      const tremSt = kid(el, 'Tremolo') ? txt(kid(el, 'Tremolo'), 'subtype') || '' : '';
      const tremN = { r8: 1, r16: 2, r32: 3, r64: 3 }[tremSt];
      if (tremN) {
        const tx = `<tremolo type="single">${tremN}</tremolo>`;
        chordNota = chordNota.includes('</ornaments>') ? chordNota.replace('</ornaments>', tx + '</ornaments>') : chordNota + `<ornaments>${tx}</ornaments>`;
      }
      if (rec.fermata) chordNota += '<fermata type="upright"/>';
      if (rec.tupletStart) chordNota += '<tuplet type="start"/>';
      if (rec.tupletStop) chordNota += '<tuplet type="stop"/>';
      // güfte: her kıta (MuseScore <no>: 0 = 1. kıta) ayrı <lyric number>
      let lyric = '';
      for (const ly of kids(el, 'Lyrics').filter(l => txt(l, 'placement') !== 'above')) {
        const t = (kid(ly, 'text') || { text: '' }).text.trim();
        if (!t) continue;
        const no = +(ly.attrs.no || txt(ly, 'no') || 0) || 0;
        const syl = txt(ly, 'syllabic') || 'single';
        const ext = kid(ly, 'ticks_f') || kid(ly, 'ticks') ? '<extend/>' : '';
        lyric += `<lyric number="${no + 1}"><syllabic>${syl}</syllabic><text>${esc(t)}</text>${ext}</lyric>`;
      }
      const MS_HEAD = { cross: 'x', xcircle: 'x', 'withx': 'x', diamond: 'diamond', 'diamond-old': 'diamond', 'triangle-up': 'triangle', 'triangle-down': 'triangle', slash: 'slash' };
      kids(el, 'Note').forEach((n, k) => {
        const tpc = parseInt((tr ? txt(n, 'tpc2') : undefined) ?? txt(n, 'tpc') ?? '14', 10), pitch = parseInt(txt(n, 'pitch') ?? '60', 10) - tr;
        const { letter, alter } = fromTpc(tpc);
        const octave = Math.round((pitch - SEMI[letter] - alter) / 12) - 1;
        const accEl = kid(n, 'Accidental');
        const accName = accEl ? (txt(accEl, 'subtype') || (kid(accEl, 'subtype') ? '' : accEl.text.trim())) : null;
        let acc = accName ? msAcc(accName, warn) : null;
        if (acc && AEU_ONLY.has(acc)) isAeu = true;
        const sounding = acc || keyMap[letter] || (alter ? (alter > 0 ? 'sharp' : 'flat') : null);
        const altVal = sounding && ACCS[sounding] ? (isAeu ? ACCS[sounding].cents : ACCS[sounding].west) / 100 : 0;
        const accXml = acc ? (acc === 'natural' ? '<accidental>natural</accidental>' : `<accidental smufl="${ACCS[acc].smufl}">other</accidental>`) : '';
        let tie = '', tied = '';
        for (const sp of kids(n, 'Spanner')) {
          if (sp.attrs.type !== 'Tie') continue;
          if (kid(sp, 'next')) { tie += '<tie type="start"/>'; tied += '<tied type="start"/>'; }
          if (kid(sp, 'prev')) { tie += '<tie type="stop"/>'; tied += '<tied type="stop"/>'; }
        }
        if (kid(n, 'Tie')) { tie += '<tie type="start"/>'; tied += '<tied type="start"/>'; } // MuseScore 3
        const nota = (k === 0 ? chordNota : '') + tied;
        notes += `<note>${rec.grace ? '<grace slash="yes"/>' : ''}${k > 0 ? '<chord/>' : ''}<pitch><step>${STEP[letter]}</step>${altVal ? `<alter>${altVal.toFixed(4)}</alter>` : ''}<octave>${octave}</octave></pitch>` +
          `${rec.grace ? '' : '<duration>1</duration>'}${tie}<voice>1</voice><type>${rec.type}</type>${dot}${accXml}${tm}${k === 0 && /^(up|down)$/.test(txt(rec.el, 'StemDirection') || '') ? `<stem>${txt(rec.el, 'StemDirection')}</stem>` : ''}${MS_HEAD[txt(n, 'head') || ''] ? `<notehead>${MS_HEAD[txt(n, 'head')]}</notehead>` : ''}${k === 0 ? beam : ''}${nota ? `<notations>${nota}</notations>` : ''}${k === 0 ? lyric : ''}</note>`;
      });
    }

    if (endRep) right += '<repeat direction="backward"/>';
    if (voltaStops.has(mi)) right = `<ending number="${voltaStops.get(mi)}" type="${voltaStops.get(mi) === 1 || endRep ? 'stop' : 'discontinue'}"/>` + right;
    // ölçü sonundaki çizgi türü (<BarLine><subtype>double | dashed | dotted</subtype>)
    const blEl = [...voice.children].reverse().find(e => e.name === 'BarLine');
    const blSub = blEl ? (txt(blEl, 'subtype') || '').trim() : '';
    const msBar = blSub === 'double' ? 'light-light' : blSub === 'dashed' || blSub === 'dotted' ? 'dashed' : blSub === 'end' ? 'light-heavy' : null;
    const barStyle = mi === measures.length - 1 ? 'light-heavy' : endRep ? 'light-heavy' : msBar;
    // önceki ölçünün düzen kırılması (LayoutBreak: line, page, section → satır/sayfa sonu; noBreak → satırda tut)
    const prevBrk = mi > 0 ? layoutBreakOf(measures[mi - 1]) : null;
    measuresXml.push(`<measure number="${mi + 1}">` +
      (prevBrk === 'page' ? '<print new-page="yes"/>' : prevBrk === 'line' ? '<print new-system="yes"/>' : prevBrk === 'keep' ? '<print new-system="no"/>' : '') +
      (left ? `<barline location="left">${left.includes('forward') ? '<bar-style>heavy-light</bar-style>' : ''}${left}</barline>` : '') +
      (attrs ? `<attributes>${mi === 0 ? '<divisions>1</divisions>' : ''}${attrs}</attributes>` : '') +
      (mi === 0 && tempo ? `<direction><sound tempo="${tempo}"/></direction>` : '') +
      navStart + notes + tailDirs + navEnd +
      (right || barStyle ? `<barline location="right">${barStyle ? `<bar-style>${barStyle}</bar-style>` : ''}${right}</barline>` : '') +
      '</measure>');
  });
  if (multiVoice) warn('Birden çok ses (voice) var; yalnız ilk ses alındı.');

  // AEU sistemi: koma arızası varsa düz ♭/♯'nin değerlerini AEU'ya göre yeniden yaz (importMusicXML yalnız görünen işareti kullanır)
  const xml = `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="3.1"><work><work-title>${esc(title)}</work-title></work><identification>${head.creators}${head.misc}</identification>${head.credits}` +
    `<part-list><score-part id="P1"><part-name>${esc(txt(parts[0], 'trackName') || 'Melodi')}</part-name></score-part></part-list><part id="P1">${measuresXml.join('')}</part></score-partwise>`;
  return { xml, warnings: [...warnings], aeu: isAeu };
}

/** .mscz (zip) ya da .mscx metninden deftere eser */
export async function importMuseScore(fileName, data, lineWidth) {
  let text;
  if (/\.mscz$/i.test(fileName)) {
    const zip = unzipEntries(data);
    let rootName = null;
    if (zip.names.includes('META-INF/container.xml')) {
      // MuseScore 4 kök listesinde stil, küçük resim vb. de var: .mscx olanı seç
      const c = parseXML(await zip.read('META-INF/container.xml'));
      const all = [];
      const walk = el => { if (el.name === 'rootfile') all.push(el.attrs['full-path']); el.children.forEach(walk); };
      walk(c);
      rootName = all.find(p => /\.mscx$/i.test(p || '') && zip.names.includes(p)) || null;
    }
    rootName = rootName || zip.names.find(n => /\.mscx$/i.test(n));
    if (!rootName) throw new Error('.mscx bulunamadı');
    text = await zip.read(rootName);
  } else text = typeof data === 'string' ? data : new TextDecoder().decode(data);
  const multi = msScore(text, lineWidth);
  if (multi) return multi;
  const conv = mscxToMusicXML(text);
  const res = importMusicXML(conv.xml, lineWidth);
  if (conv.aeu) res.doc.system = 'aeu';
  res.warnings = [...conv.warnings, ...res.warnings];
  return res;
}

/**
 * Birden çok portesi olan MuseScore eseri → çok partili eser (yoksa null). Partiler <Part> öğelerinden (ad, kısa ad,
 * çalgı, göçürme, ses), porte başı anahtarları partinin porte tanımlarından, gruplar köşeli/kıvrık ayraçlardan
 * (ölçü çizgisi geçişi barLineSpan'dan). Vurmalı (perdesiz) porteler atlanır.
 */
function msScore(text, lineWidth) {
  const root = parseXML(text);
  const score = kid(kid(root, 'museScore'), 'Score');
  if (!score) return null;
  const music = kids(score, 'Staff').filter(s => s.attrs.id);
  if (music.length < 2) return null;
  const warnings = [];
  const parts = [], unitPart = [], xmls = [], staffPart = [], staffUnit = [];
  let aeu = false, si = 0;
  for (const p of kids(score, 'Part')) {
    const defs = kids(p, 'Staff');
    const ins = kid(p, 'Instrument');
    const name = txt(ins, 'longName') || txt(p, 'trackName') || '';
    const chromatic = parseInt(txt(ins, 'transposeChromatic') || '0', 10) || 0, diatonic = parseInt(txt(ins, 'transposeDiatonic') || '0', 10) || 0;
    const prog = kids(ins, 'Channel').map(c => kid(c, 'program')).find(Boolean);
    const info = { instr: guessInstrument({ sound: txt(ins, 'instrumentId'), id: ins ? ins.attrs.id : '', name, staves: defs.length }), name, abbr: txt(ins, 'shortName') || '' };
    if (prog && prog.attrs.value != null) info.program = parseInt(prog.attrs.value, 10);
    let pi = -1, octave = 0;
    defs.forEach((def, j) => {
      const k = si++;
      if (!music[k]) return;
      staffPart[k] = null;
      const group = (kid(def, 'StaffType') || { attrs: {} }).attrs.group;
      if (group === 'percussion' || group === 'tablature') { warnings.push(`${name || 'Vurmalı'}: ${group === 'percussion' ? 'vurmalı' : 'tab'} porte atlandı.`); return; }
      const insClef = kids(ins, 'transposingClef').concat(kids(ins, 'clef')).find(c => (c.attrs.staff || '1') === String(j + 1));
      const code = txt(def, 'defaultTransposingClef') || txt(def, 'defaultClef') || (insClef && insClef.text.trim()) || txt(def, 'defaultConcertClef') || 'G';
      const { clef, octave: oc } = msClef(code);
      if (j === 0) octave = oc;
      if (pi < 0) { pi = parts.length; parts.push(info); }
      const conv = mscxToMusicXML(text, k, { clef, chromatic });
      aeu = aeu || conv.aeu || isAeuXml(conv.xml);
      for (const w of conv.warnings) if (!warnings.includes(w)) warnings.push(w);
      staffPart[k] = pi; staffUnit[k] = xmls.length;
      xmls.push(conv.xml); unitPart.push(pi);
    });
    if (pi >= 0) {
      if (chromatic || diatonic) info.transpose = { chromatic, diatonic };
      else if (octave) info.transpose = { chromatic: 12 * octave, diatonic: 7 * octave }; // oktav işaretli anahtar (tenor sesi)
    }
  }
  if (xmls.length < 2 && parts.length < 2) return null;
  // ayraçlar: porte tanımlarındaki <bracket type span>; 0 köşeli, 1 kıvrık, 3 çizgi (2 kare ayraç iç içedir, atlanır)
  const groups = [];
  const defsAll = kids(score, 'Part').flatMap(p => kids(p, 'Staff'));
  defsAll.forEach((def, i) => {
    for (const b of kids(def, 'bracket')) {
      const kind = { 0: 'bracket', 1: 'brace', 3: 'line' }[b.attrs.type];
      if (!kind) continue;
      const span = Math.max(1, parseInt(b.attrs.span || '1', 10));
      const ks = Array.from({ length: span }, (_, t) => i + t).filter(k => staffPart[k] != null);
      if (!ks.length) continue;
      const first = staffPart[ks[0]], last = staffPart[ks[ks.length - 1]];
      const bar = ks.slice(0, -1).every(k => { const bl = kid(defsAll[k], 'barLineSpan'); return bl && (bl.text.trim() === '1' || bl.attrs.span === '1'); });
      groups.push({ kind, first, last, bar });
    }
  });
  const res = assembleScore(xmls, unitPart, parts, groups, { system: aeu ? 'aeu' : 'west', lineWidth, warnings });
  return res;
}
