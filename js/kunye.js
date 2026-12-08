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
  return 14 + (k.subtitle ? 7 : 0) + (k.usul || lines ? Math.max(1, lines) * 5 : 0) + 4;
}

/** MusicXML üst bilgisi: identification içindeki creator'lar ve sayfa başı yazıları (credit) */
export function creditsXml(doc) {
  const k = kunyeOf(doc);
  const cr = (type, words, justify, valign, size) => `<credit page="1"><credit-type>${type}</credit-type><credit-words justify="${justify}" valign="${valign}"${size ? ` font-size="${size}"` : ''}>${esc(words)}</credit-words></credit>`;
  return {
    creators: (k.composer ? `<creator type="composer">${esc(k.composer)}</creator>` : '') + (k.lyricist ? `<creator type="lyricist">${esc(k.lyricist)}</creator>` : ''),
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
