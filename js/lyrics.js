// Güfte: Türkçe heceleme ve hecelerin notalara dağıtılması.
// Söz yazım kuralları (MuseScore/LilyPond alışkanlığına yakın):
//   boşluk  → kelime ayırır, heceler otomatik bölünür ("gönlüm" → gön-lüm)
//   tire -  → heceyi elle böler ("gö-nül")
//   alt çizgi _ → heceyi bir sonraki notaya uzatır (melisma); tek başına "_" da olur

const VOWELS = new Set('aeıioöuüâîûAEIİOÖUÜÂÎÛ');
const isLetter = c => /[A-Za-zÇĞİÖŞÜçğıöşüÂÎÛâîû]/.test(c);

/** Türkçe heceleme: her hecede bir ünlü; ünlüler arasında 1 ünsüz → sonraki heceye, 2+ ünsüz → sonuncusu sonraki heceye */
export function syllabify(word) {
  const chars = [...word];
  const vowelAt = [];
  chars.forEach((c, i) => { if (VOWELS.has(c)) vowelAt.push(i); });
  if (vowelAt.length < 2) return [word];
  const cuts = [];
  for (let k = 0; k < vowelAt.length - 1; k++) {
    const a = vowelAt[k], b = vowelAt[k + 1];
    const cons = [];
    for (let i = a + 1; i < b; i++) if (isLetter(chars[i])) cons.push(i);
    cuts.push(cons.length === 0 ? b : cons[cons.length - 1]);
  }
  const out = [];
  let prev = 0;
  for (const c of cuts) { out.push(chars.slice(prev, c).join('')); prev = c; }
  out.push(chars.slice(prev).join(''));
  return out.filter(s => s.length);
}

/**
 * Söz metnini birimlere çevir: {text, hyphen} (hyphen: aynı kelimenin hecesi devam ediyor) ya da {cont: true} (melisma).
 */
export function tokenize(text) {
  const units = [];
  for (const word of text.trim().split(/\s+/).filter(Boolean)) {
    if (/^_+$/.test(word)) { for (const _ of word) units.push({ cont: true }); continue; }
    const parts = word.includes('-') ? word.split('-').filter(p => p.length) : syllabify(word.replace(/_+$/, '')).map((s, i, arr) => i === arr.length - 1 ? s + (word.match(/_+$/) || [''])[0] : s);
    parts.forEach((p, i) => {
      const k = (p.match(/_+$/) || [''])[0].length;
      const t = p.replace(/_+$/, '');
      if (t) units.push({ text: t, hyphen: i < parts.length - 1 });
      for (let n = 0; n < k; n++) units.push({ cont: true });
    });
  }
  return units;
}

/** Birimleri yeniden metne çevir (paneli doldurmak için) */
export function detokenize(units) {
  let s = '';
  units.forEach((u, i) => {
    if (u.cont) { s += '_'; return; }
    const prev = units.slice(0, i).reverse().find(x => !x.cont);
    if (s && !(prev && prev.hyphen)) s += ' ';
    else if (prev && prev.hyphen) s += '-';
    s += u.text;
  });
  // "gön-lüm" gibi otomatik bölünebilen kelimelerde tireyi geri kaldır (okunaklı olsun)
  return s.split(' ').map(w => {
    const plain = w.replace(/-/g, '');
    return !w.includes('_') && syllabify(plain).join('-') === w ? plain : w;
  }).join(' ');
}

/**
 * Söz alacak notalar (okuma sırasında, başlangıç notasından itibaren, sonraki satırlara da geçer):
 * susları, bağlı devam notalarını ve akorun ikinci simgelerini atlar.
 */
export function lyricTargets(doc, startId) {
  const seq = lyricSeq(doc);
  const i = seq.findIndex(n => n.id === startId);
  return i < 0 ? [] : seq.slice(i);
}

/** Söz alabilen tüm notalar, okuma sırasında */
export function lyricSeq(doc) {
  const notes = doc.symbols.filter(s => s.type === 'note').sort((a, b) => a.staff - b.staff || a.x - b.x);
  const seq = [];
  let prev = null;
  for (const n of notes) {
    if (prev && prev.staff === n.staff && Math.abs(prev.x - n.x) < 0.8 && !(n.beam && n.beam === prev.beam)) continue; // akorun diğer simgesi (kirişteki komşu nota değil)
    const tiedCont = prev && prev.tie && prev.heads.some(h => n.heads.some(k => k.p === h.p));
    prev = n;
    if (tiedCont) continue;
    seq.push(n);
  }
  return seq;
}

const readKey = s => s.staff * 1e6 + s.x;

// ---------- kıtalar ----------
// 1. kıta note.lyric'te (eski belgelerle aynı), 2. ve sonrakiler note.verses = { "2": {...}, "3": {...} } içinde.
// Her kıtanın hece/tire/uzatma bilgisi kendine aittir.

/** Notanın v. kıtadaki sözü (yoksa undefined) */
export function getLyric(n, v = 1) {
  return v === 1 ? n.lyric : n.verses ? n.verses[v] : undefined;
}
/** Notanın v. kıtadaki sözünü yaz; L boşsa (null/undefined) siler */
export function setLyric(n, v, L) {
  if (v === 1) { if (L) n.lyric = L; else delete n.lyric; return; }
  if (L) { if (!n.verses) n.verses = {}; n.verses[v] = L; return; }
  if (n.verses) { delete n.verses[v]; if (!Object.keys(n.verses).length) delete n.verses; }
}
/** Notanın sözlü kıta numaraları */
export function versesOf(n) {
  const out = n.lyric ? [1] : [];
  if (n.verses) for (const k of Object.keys(n.verses)) if (n.verses[k]) out.push(+k);
  return out.sort((a, b) => a - b);
}
/** Eserdeki en büyük kıta numarası (söz yoksa 0) */
export function verseCount(doc) {
  let m = 0;
  for (const s of doc.symbols) if (s.type === 'note') for (const v of versesOf(s)) m = Math.max(m, v);
  return m;
}
/** Aralıklandırma için notanın en uzun hecesinin harf sayısı */
export function lyricChars(n) {
  let m = 0;
  for (const v of versesOf(n)) { const L = getLyric(n, v); if (L && L.text) m = Math.max(m, [...L.text].length); }
  return m;
}
/** Her kıtanın ilk hecesini taşıyan notanın kimliği: Map(kıta → id) */
export function verseStarts(doc) {
  const out = new Map();
  for (const n of lyricSeq(doc)) for (const v of versesOf(n)) { const L = getLyric(n, v); if (L && L.text && !out.has(v)) out.set(v, n.id); }
  return out;
}

/**
 * Dokunarak yerleştirme. items: sırayla { id, syl: {text, hyphen} } (hece o notada başlar) ya da { id, gap: true }
 * (söz o notada kesilir, saz). Hece notasına yazılır; sonraki öğenin notasına kadarki notalar heceyi uzatır
 * (araya sus girerse uzatma orada biter); ara öğesinin notasına "SAZ" yazılır, sonraki öğeye kadarki notalar onu
 * uzatma çizgisiyle sürdürür (suslardan geçerek). Son öğeden sonrasına dokunulmaz.
 */
export function applyPlacements(doc, items, v = 1) {
  const seq = lyricSeq(doc);
  const idx = new Map(seq.map((n, i) => [n.id, i]));
  const rests = doc.symbols.filter(s => s.type === 'rest').map(readKey);
  const its = items.filter(it => idx.has(it.id) && (it.gap || it.syl)).sort((a, b) => idx.get(a.id) - idx.get(b.id));
  its.forEach((it, k) => {
    const i = idx.get(it.id);
    const end = k + 1 < its.length ? Math.max(i + 1, idx.get(its[k + 1].id)) : i + 1;
    let silent = false;
    for (let t = i; t < end; t++) {
      const n = seq[t];
      if (t === i) {
        setLyric(n, v, it.gap ? { text: SAZ_TEXT, hyphen: false } : { text: it.syl.text, hyphen: !!it.syl.hyphen });
        continue;
      }
      const a = readKey(seq[t - 1]), b = readKey(n);
      if (!it.gap && !silent && rests.some(r => r > a && r < b)) silent = true; // SAZ çizgisi suslardan geçer
      setLyric(n, v, silent ? null : { cont: true });
    }
  });
}

export const SAZ_TEXT = 'SAZ';
/** i. notadan hemen önce (yalnız uzatmalardan geçerek) bir "SAZ" yazısı var mı */
function sazRunBefore(seq, i, v) {
  for (let k = i - 1; k >= 0; k--) {
    const L = getLyric(seq[k], v);
    if (!L) return false;
    if (!L.cont) return L.text === SAZ_TEXT;
  }
  return false;
}

/**
 * Klavyeyle nota nota söz. Yazılan hece (text) imleçteki notaya yazılır, sonra:
 *   sep ' ' → sonraki notaya geçilir (hece boşsa nota sözsüz kalır; uzatma notası uzatma kalır)
 *   sep '-' → hece sonraki notaya uzatılır ve ondan sonrakine geçilir (hece boşsa bu nota uzatma olur)
 *   sep 'saz' → yazılan atılır; nota "SAZ" olur, hemen önünde SAZ varsa onun uzatması (_) olur
 * Döndürür: yeni imleç notasının kimliği (sona gelindiyse null)
 */
export function keyStep(doc, curId, text, sep, v = 1) {
  const seq = lyricSeq(doc);
  let i = seq.findIndex(n => n.id === curId);
  if (i < 0) return null;
  const t = (text || '').trim(), n = seq[i];
  if (sep === 'saz') {
    // saz: ilk basışta notanın altına "SAZ" yazılır; art arda basıldıkça sonraki notalar onu uzatma çizgisiyle (_) sürdürür
    setLyric(n, v, sazRunBefore(seq, i, v) ? { cont: true } : { text: SAZ_TEXT, hyphen: false });
    i += 1;
  } else if (sep === '-') {
    if (t) {
      setLyric(n, v, { text: t, hyphen: false });
      if (seq[i + 1]) setLyric(seq[i + 1], v, { cont: true });
      i += 2;
    } else { setLyric(n, v, { cont: true }); i += 1; }
  } else {
    const L = getLyric(n, v);
    if (t) setLyric(n, v, { text: t, hyphen: false });
    else if (!(L && L.cont)) setLyric(n, v, null);
    i += 1;
  }
  return seq[i] ? seq[i].id : null;
}

/** Başlangıç notasından itibaren mevcut söz birimleri (ilk sözsüz notaya kadar) */
export function existingUnits(targets, v = 1) {
  const out = [];
  for (const n of targets) {
    const L = getLyric(n, v);
    if (!L) break;
    out.push(L.cont ? { cont: true } : { text: L.text, hyphen: !!L.hyphen });
  }
  return out;
}

/**
 * Sözü notalara yaz. Eski sözün bu bölümünü temizler.
 * Döndürür: { placed, overflow } (overflow: sığmayan birim sayısı)
 */
export function applyLyrics(targets, units, v = 1) {
  const oldLen = existingUnits(targets, v).length;
  const n = Math.min(units.length, targets.length);
  for (let i = 0; i < n; i++) {
    const u = units[i];
    setLyric(targets[i], v, u.cont ? { cont: true } : { text: u.text, hyphen: !!u.hyphen });
  }
  for (let i = n; i < Math.max(oldLen, n); i++) if (targets[i]) setLyric(targets[i], v, null);
  return { placed: n, overflow: units.length - n };
}
