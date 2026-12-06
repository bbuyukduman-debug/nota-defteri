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

/**
 * Dokunarak yerleştirme. items: sırayla { id, syl: {text, hyphen} } (hece o notada başlar) ya da { id, gap: true }
 * (söz o notada kesilir, saz). Hece notasına yazılır; sonraki öğenin notasına kadarki notalar heceyi uzatır
 * (araya sus girerse uzatma orada biter); ara öğesinden sonraki notalar sözsüz kalır. Son öğeden sonrasına dokunulmaz.
 */
export function applyPlacements(doc, items) {
  const seq = lyricSeq(doc);
  const idx = new Map(seq.map((n, i) => [n.id, i]));
  const rests = doc.symbols.filter(s => s.type === 'rest').map(readKey);
  const its = items.filter(it => idx.has(it.id) && (it.gap || it.syl)).sort((a, b) => idx.get(a.id) - idx.get(b.id));
  its.forEach((it, k) => {
    const i = idx.get(it.id);
    const end = k + 1 < its.length ? Math.max(i + 1, idx.get(its[k + 1].id)) : i + 1;
    let silent = !!it.gap;
    for (let t = i; t < end; t++) {
      const n = seq[t];
      if (t === i) {
        if (it.gap) delete n.lyric;
        else n.lyric = { text: it.syl.text, hyphen: !!it.syl.hyphen };
        continue;
      }
      const a = readKey(seq[t - 1]), b = readKey(n);
      if (!silent && rests.some(r => r > a && r < b)) silent = true;
      if (silent) delete n.lyric; else n.lyric = { cont: true };
    }
  });
}

/**
 * Klavyeyle nota nota söz. Yazılan hece (text) imleçteki notaya yazılır, sonra:
 *   sep ' ' → sonraki notaya geçilir (hece boşsa nota sözsüz kalır; uzatma notası uzatma kalır)
 *   sep '-' → hece sonraki notaya uzatılır ve ondan sonrakine geçilir (hece boşsa bu nota uzatma olur)
 * Döndürür: yeni imleç notasının kimliği (sona gelindiyse null)
 */
export function keyStep(doc, curId, text, sep) {
  const seq = lyricSeq(doc);
  let i = seq.findIndex(n => n.id === curId);
  if (i < 0) return null;
  const t = (text || '').trim(), n = seq[i];
  if (sep === 'saz') {
    // saz: bu nota sözsüz (önceki hecenin uzatması da biter)
    delete n.lyric;
    i += 1;
  } else if (sep === '-') {
    if (t) {
      n.lyric = { text: t, hyphen: false };
      if (seq[i + 1]) seq[i + 1].lyric = { cont: true };
      i += 2;
    } else { n.lyric = { cont: true }; i += 1; }
  } else {
    if (t) n.lyric = { text: t, hyphen: false };
    else if (!(n.lyric && n.lyric.cont)) delete n.lyric;
    i += 1;
  }
  return seq[i] ? seq[i].id : null;
}

/** Başlangıç notasından itibaren mevcut söz birimleri (ilk sözsüz notaya kadar) */
export function existingUnits(targets) {
  const out = [];
  for (const n of targets) {
    if (!n.lyric) break;
    out.push(n.lyric.cont ? { cont: true } : { text: n.lyric.text, hyphen: !!n.lyric.hyphen });
  }
  return out;
}

/**
 * Sözü notalara yaz. Eski sözün bu bölümünü temizler.
 * Döndürür: { placed, overflow } (overflow: sığmayan birim sayısı)
 */
export function applyLyrics(targets, units) {
  const oldLen = existingUnits(targets).length;
  const n = Math.min(units.length, targets.length);
  for (let i = 0; i < n; i++) {
    const u = units[i];
    targets[i].lyric = u.cont ? { cont: true } : { text: u.text, hyphen: !!u.hyphen };
  }
  for (let i = n; i < Math.max(oldLen, n); i++) if (targets[i]) delete targets[i].lyric;
  return { placed: n, overflow: units.length - n };
}
