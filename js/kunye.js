// Künye: başlık, alt başlık, usûl, bestekâr, güftekâr.
// Belgede doc.title, doc.subtitle, doc.usul, doc.composer, doc.lyricist (boş olabilir). Alt başlığı olmayan eski
// belgelerde başlık "Ad — Alt başlık" biçimindeyse ikiye ayrılır.

export const KUNYE_FIELDS = ['title', 'subtitle', 'usul', 'composer', 'lyricist'];

const clean = s => String(s == null ? '' : s).normalize('NFC').replace(/\s+/g, ' ').trim();

/** Görüntülenecek künye */
export function kunyeOf(doc) {
  let title = clean(doc.title) || 'Adsız', subtitle = clean(doc.subtitle);
  if (!subtitle && doc.subtitle == null) {
    const m = title.split(/\s+[—–]\s+/);
    if (m.length > 1) { title = m[0]; subtitle = m.slice(1).join(' — '); }
  }
  return { title, subtitle: subtitle.replace(/^\((.*)\)$/, '$1'), usul: clean(doc.usul), composer: clean(doc.composer), lyricist: clean(doc.lyricist) };
}

/** Başlık dışında bir künye bilgisi var mı */
export const hasKunye = doc => { const k = kunyeOf(doc); return !!(k.subtitle || k.usul || k.composer || k.lyricist); };

/** Künyeyi belgeye yaz (boş alanlar silinir; alt başlık alanı artık ayrı tutulur) */
export function setKunye(doc, f) {
  doc.title = clean(f.title) || 'Adsız';
  for (const k of ['subtitle', 'usul', 'composer', 'lyricist']) {
    const v = clean(f[k]);
    if (v) doc[k] = v; else if (k === 'subtitle') doc[k] = ''; else delete doc[k];
  }
  return doc;
}

/** "Beste: X" / "Usûl: X" gibi önekleri tanı: içe aktarılan metinler için */
const PREFIX = [
  ['both', /^(beste\s*(ve|&|\/)\s*g[uü]fte|s[oö]z\s*(ve|&|\/)\s*m[uü]zik|m[uü]zik\s*(ve|&|\/)\s*s[oö]z)\s*[:：]\s*/i],
  ['usul', /^us[uû]l\s*[:：]\s*/i],
  ['composer', /^(beste|bestek[aâ]r|m[uü]zik|music|composer)\s*[:：]\s*/i],
  ['lyricist', /^(g[uü]fte|g[uü]ftek[aâ]r|s[oö]z|s[oö]zler|lyrics?|lyricist|words)\s*[:：]\s*/i],
];
/** Serbest metin satırlarını künye alanlarına dağıt. fallback: öneki olmayan satırın gideceği alan */
export function parseCredits(text, fallback, into = {}) {
  for (const line of String(text || '').split(/\r?\n/).map(clean).filter(Boolean)) {
    const hit = PREFIX.find(([, re]) => re.test(line));
    const key = hit ? hit[0] : fallback, val = hit ? line.replace(hit[1], '') : line;
    for (const k2 of key === 'both' ? ['composer', 'lyricist'] : [key]) if (k2 && val && !into[k2]) into[k2] = val;
  }
  return into;
}

const esc = s => String(s).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));

/** Künye HTML'i (ekran ve yazdırma): ortada başlık ve alt başlık; solda usûl, sağda beste ve güfte */
export function kunyeHtml(doc, cls = 'kunye') {
  const k = kunyeOf(doc);
  const right = [k.composer && `<div>Beste: ${esc(k.composer)}</div>`, k.lyricist && `<div>Güfte: ${esc(k.lyricist)}</div>`].filter(Boolean).join('');
  const row = k.usul || right ? `<div class="k-row"><div class="k-left">${k.usul ? `Usûl: ${esc(k.usul)}` : ''}</div><div class="k-right">${right}</div></div>` : '';
  return `<header class="${cls}"><h1>${esc(k.title)}</h1>${k.subtitle ? `<h2>(${esc(k.subtitle)})</h2>` : ''}${row}</header>`;
}

/** Yazdırmada künyenin yaklaşık yüksekliği (mm) */
export function kunyeHeightMm(doc) {
  const k = kunyeOf(doc);
  const lines = (k.composer ? 1 : 0) + (k.lyricist ? 1 : 0);
  const row = k.usul || lines ? Math.max(1, lines) * 5 + (k.subtitle ? 5.5 : 0) : 0; // alt başlık varsa satır onun altında
  return 14 + (k.subtitle ? 7 : 0) + row + 4;
}

/** MusicXML üst bilgisi: identification içindeki creator'lar ve sayfa başı yazıları (credit) */
export function creditsXml(doc) {
  const k = kunyeOf(doc), e = endOf(doc);
  const cr = (type, words, justify, valign, size) => `<credit page="1"><credit-type>${type}</credit-type><credit-words justify="${justify}" valign="${valign}"${size ? ` font-size="${size}"` : ''}>${esc(words)}</credit-words></credit>`;
  return {
    // creator'lardan sonra telif (identification içindeki sıra: creator, rights, encoding, …, miscellaneous)
    creators: (k.composer ? `<creator type="composer">${esc(k.composer)}</creator>` : '') + (k.lyricist ? `<creator type="lyricist">${esc(k.lyricist)}</creator>` : '') +
      (e.copyright ? `<rights>${esc(e.copyright)}</rights>` : ''),
    // güftenin tamamı ve açıklama: MusicXML'de eser sonu yazısı yok; Nota Defteri geri okur
    misc: e.endLyrics || e.endNote ? `<miscellaneous>${e.endLyrics ? `<miscellaneous-field name="guefte">${esc(e.endLyrics)}</miscellaneous-field>` : ''}${e.endNote ? `<miscellaneous-field name="aciklama">${esc(e.endNote)}</miscellaneous-field>` : ''}</miscellaneous>` : '',
    credits: cr('title', k.title, 'center', 'top', 22) +
      (k.subtitle ? cr('subtitle', `(${k.subtitle})`, 'center', 'top', 14) : '') +
      (k.usul ? cr('usul', `Usûl: ${k.usul}`, 'left', 'bottom', 10) : '') +
      (k.composer ? cr('composer', `Beste: ${k.composer}`, 'right', 'bottom', 10) : '') +
      (k.lyricist ? cr('lyricist', `Güfte: ${k.lyricist}`, 'right', 'bottom', 10) : ''),
  };
}

/** Arama için sadeleştirme: Türkçe küçük harf, şapka ve noktalı harfler düz (Usûl → usul, ŞIRTO → sirto) */
export const foldTr = s => String(s == null ? '' : s).toLocaleLowerCase('tr').replace(/ı/g, 'i').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();

/** Defter araması: sorgunun her kelimesi künyenin bir alanında geçiyor mu */
export function kunyeMatches(doc, query) {
  const words = foldTr(query).split(' ').filter(Boolean);
  if (!words.length) return true;
  const k = kunyeOf(doc);
  const hay = foldTr([k.title, k.subtitle, k.usul, k.composer, k.lyricist].join(' '));
  return words.every(w => hay.includes(w));
}

// ---------- eser sonu: güftenin tamamı, açıklama, telif ----------
// Belgede doc.endLyrics (kıtalar boş satırla ayrılır), doc.endNote (açıklama), doc.copyright (telif satırı).
// Ekranda notanın altında, yazdırmada/PDF'te notanın bittiği yerde (güfte ve açıklama) ve ilk sayfanın en altında
// (telif) görünür; MusicXML'de telif <rights>, güfte ve açıklama <miscellaneous-field> olarak taşınır.

export const END_FIELDS = ['endLyrics', 'endNote', 'copyright'];

/** Çok satırlı metin: satır içi boşluklar sadeleşir, satır sonları kalır, art arda boş satırlar teke iner */
const cleanMulti = s => String(s == null ? '' : s).normalize('NFC').replace(/\r\n?/g, '\n').split('\n')
  .map(l => l.replace(/[ \t ]+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim();

/** "(c) 2026 X" → "© 2026 X"; yalnız yıl ya da ad yazılmışsa başına © konur */
export function normCopyright(s) {
  let t = clean(s).replace(/^\(c\)\s*/i, '© ').replace(/^©\s*/, '© ');
  if (t && !/^(©|copyright\b|telif\b)/i.test(t)) t = '© ' + t;
  return t;
}

/** Eser sonu bilgileri (boş olabilir) */
export function endOf(doc) {
  return { endLyrics: cleanMulti(doc.endLyrics), endNote: cleanMulti(doc.endNote), copyright: clean(doc.copyright) };
}
/** Eser sonunda gösterilecek güfte ya da açıklama var mı (telif ayrı: ilk sayfanın altında) */
export const hasEnd = doc => { const e = endOf(doc); return !!(e.endLyrics || e.endNote); };

/** Eser sonu bilgilerini belgeye yaz; boşlar silinir */
export function setEnd(doc, f) {
  for (const k of END_FIELDS) {
    const v = k === 'copyright' ? normCopyright(f[k]) : cleanMulti(f[k]);
    if (v) doc[k] = v; else delete doc[k];
  }
  return doc;
}

const paras = t => t ? t.split(/\n\s*\n/).map(p => p.split('\n')) : [];
const parasHtml = (t, cls) => paras(t).map(p => `<p class="${cls}">${p.map(esc).join('<br>')}</p>`).join('');

/** Ekranda notanın altındaki eser sonu bloğu (güfte, açıklama, telif); hiçbiri yoksa boş */
export function endHtml(doc) {
  const e = endOf(doc);
  if (!e.endLyrics && !e.endNote && !e.copyright) return '';
  return `<section class="eserson">` +
    (e.endLyrics ? `<div class="es-guefte"><h3>Güfte</h3>${parasHtml(e.endLyrics, 'es-kita')}</div>` : '') +
    (e.endNote ? `<div class="es-not">${parasHtml(e.endNote, 'es-para')}</div>` : '') +
    (e.copyright ? `<div class="es-telif">${esc(e.copyright)}</div>` : '') + `</section>`;
}

/** Bir satıra sığan harf sayısıyla satır sayısı (sarma tahmini) */
const wrapLines = (lines, perLine) => lines.reduce((a, l) => a + Math.max(1, Math.ceil([...l].length / perLine)), 0);

/**
 * Yazdırmada notanın ardından basılacak bloklar: her kıta ve açıklamanın her paragrafı ayrı blok (sayfaya bölünebilsin).
 * { html, mm } — mm yaklaşık yüksekliktir (güfte 11 pt ortada, açıklama 10 pt iki yana yaslı, 180 mm genişlik).
 */
export function endBlocksPrint(doc) {
  const e = endOf(doc), out = [];
  const LH_L = 5.2, LH_N = 4.6;  // satır yüksekliği (mm)
  paras(e.endLyrics).forEach((p, i) => {
    const head = i === 0 ? '<h3>Güfte</h3>' : '';
    out.push({ html: `<div class="printend pe-guefte">${head}<p>${p.map(esc).join('<br>')}</p></div>`, mm: (i === 0 ? 8 : 0) + wrapLines(p, 75) * LH_L + 2, end: true });
  });
  paras(e.endNote).forEach((p, i) => {
    out.push({ html: `<div class="printend pe-not${i === 0 && e.endLyrics ? ' pe-first' : ''}"><p>${p.map(esc).join('<br>')}</p></div>`, mm: (i === 0 && e.endLyrics ? 4 : 0) + wrapLines(p, 95) * LH_N + 1.5, end: true });
  });
  return out;
}

/** İlk sayfanın en altındaki telif satırı ve kapladığı yükseklik (mm) */
export function copyrightPrint(doc) {
  const c = endOf(doc).copyright;
  return c ? { html: `<div class="printrights">${esc(c)}</div>`, mm: Math.ceil([...c].length / 120) * 3.6 + 2 } : { html: '', mm: 0 };
}

/**
 * Notadaki sözlerden güfte metni: her kıta bir paragraf; heceler kelimeye birleşir. Çok partili eserde sözü olan ilk
 * porte okunur (partilerin sözleri karışmasın).
 */
export function lyricsTextFromNotes(doc, seq) {
  const staff = seq.find(n => n.lyric || n.verses)?.staff;
  if (staff == null) return '';
  const notes = seq.filter(n => n.staff === staff);
  const verses = new Set();
  for (const n of notes) { if (n.lyric) verses.add(1); if (n.verses) for (const k of Object.keys(n.verses)) if (n.verses[k]) verses.add(+k); }
  const out = [];
  for (const v of [...verses].sort((a, b) => a - b)) {
    let s = '', joining = false;
    for (const n of notes) {
      const L = v === 1 ? n.lyric : n.verses && n.verses[v];
      if (!L || L.cont || !L.text) continue;
      s += (s && !joining ? ' ' : '') + L.text;
      joining = !!L.hyphen;
    }
    if (s.trim()) out.push(s.trim());
  }
  return out.join('\n\n');
}
