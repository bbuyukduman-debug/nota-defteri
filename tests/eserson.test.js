// Eser sonu: güftenin tamamı, açıklama, telif — belge, ekran HTML'i, yazdırma, MusicXML gidiş-dönüş.
import { endOf, hasEnd, setEnd, endHtml, endBlocksPrint, copyrightPrint, normCopyright, lyricsTextFromNotes, setKunye } from '../js/kunye.js';
import { newDoc, migrate } from '../js/model.js';
import { lyricSeq } from '../js/lyrics.js';
import { toMusicXML } from '../js/musicxml.js';
import { importMusicXML } from '../js/importxml.js';
import { printDoc } from '../js/print.js';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };

const GUFTE = 'Rüya gibi her hatıra\nGeçti ömrüm  bu sevdâda\n\n\n\nSen de bir gün   anlarsın\nGönül yarası yamandır';
// --- belge ---
{
  const d = newDoc();
  check('yeni eserde eser sonu yok', [hasEnd(d), endHtml(d)], [false, '']);
  setEnd(d, { endLyrics: '  ' + GUFTE + '\n\n', endNote: 'Kaynak: TRT arşivi.', copyright: '(c) 2026 Bedirhan' });
  check('kıtalar korunur, boşluklar sadeleşir', d.endLyrics, 'Rüya gibi her hatıra\nGeçti ömrüm bu sevdâda\n\nSen de bir gün anlarsın\nGönül yarası yamandır');
  check('telif ©', d.copyright, '© 2026 Bedirhan');
  check('telif öneksiz', [normCopyright('2026 X'), normCopyright('©2026 X'), normCopyright('Copyright 2026 X'), normCopyright('')], ['© 2026 X', '© 2026 X', 'Copyright 2026 X', '']);
  check('eser sonu var', hasEnd(d), true);
  check('JSON ile taşınır', endOf(migrate(JSON.parse(JSON.stringify(d)))), endOf(d));
  setEnd(d, { endLyrics: '', endNote: ' ', copyright: '' });
  check('boşlar silinir', ['endLyrics' in d, 'endNote' in d, 'copyright' in d], [false, false, false]);
  setEnd(d, { copyright: 'X' });
  check('yalnız telif: hasEnd yok ama ekranda yazar', [hasEnd(d), endHtml(d).includes('es-telif">© X<')], [false, true]);
}

// --- ekran HTML'i ---
{
  const d = setEnd(newDoc(), { endLyrics: GUFTE, endNote: 'Bir <not> & iki', copyright: '© 2026 A' });
  const h = endHtml(d);
  check('iki kıta paragrafı, satır sonları', [(h.match(/class="es-kita"/g) || []).length, h.includes('hatıra<br>Geçti')], [2, true]);
  check('açıklama kaçışlı', h.includes('Bir &lt;not&gt; &amp; iki'), true);
  check('sıra: güfte, açıklama, telif', h.indexOf('es-guefte') < h.indexOf('es-not') && h.indexOf('es-not') < h.indexOf('es-telif'), true);
}

// --- notadaki sözlerden ---
{
  const d = newDoc();
  const syl = [['Rü', 1], ['ya', 0], ['gi', 1], ['bi', 0], [null, 0], ['her', 0]];
  syl.forEach(([t, h], i) => {
    const n = { id: 'n' + i, type: 'note', staff: 0, x: 12 + i * 3, dur: 'q', dots: 0, heads: [{ p: 4, acc: null }] };
    if (t) n.lyric = { text: t, hyphen: !!h }; else n.lyric = { cont: true };
    if (i < 2) n.verses = { 2: { text: i ? 'den' : 'Sen', hyphen: !i } };
    d.symbols.push(n);
  });
  check('kıta kıta metin', lyricsTextFromNotes(d, lyricSeq(d)), 'Rüya gibi her\n\nSenden');
  check('sözsüz eser', lyricsTextFromNotes(newDoc(), []), '');
}

// --- yazdırma ---
{
  const d = setKunye(newDoc(), { title: 'RAST ŞARKI' });
  d.symbols.push({ id: 'n', type: 'note', staff: 0, x: 12, dur: 'q', dots: 0, heads: [{ p: 4, acc: null }] });
  setEnd(d, { endLyrics: GUFTE, endNote: 'Açıklama bir.\n\nAçıklama iki.', copyright: '© 2026 A' });
  const bl = endBlocksPrint(d);
  check('bloklar: 2 kıta + 2 paragraf', [bl.length, bl.every(b => b.end && b.mm > 0)], [4, true]);
  check('telif yüksekliği', copyrightPrint(d).mm > 0, true);
  const c = {};
  printDoc(d, c);
  const h = c.innerHTML;
  check('güfte notanın ardından', h.indexOf('printline') < h.indexOf('pe-guefte'), true);
  check('telif ilk sayfada', h.includes('<div class="printrights">© 2026 A</div>'), true);
  check('tek sayfa', (h.match(/class="page"/g) || []).length, 1);
  // uzun güfte sonraki sayfaya taşar
  const long = Array.from({ length: 30 }, (_, i) => `Kıta ${i + 1} birinci satır\nikinci satır\nüçüncü satır\ndördüncü satır`).join('\n\n');
  setEnd(d, { endLyrics: long });
  const c2 = {};
  printDoc(d, c2);
  check('uzun güfte birden çok sayfa', (c2.innerHTML.match(/class="page"/g) || []).length > 1, true);
  check('telifsiz: satır yok', c2.innerHTML.includes('printrights'), false);
  // alıntı (resim) eser sonu basmaz
  const c3 = {};
  printDoc({ ...d, excerpt: true }, c3);
  check('alıntıda eser sonu yok', c3.innerHTML.includes('pe-guefte'), false);
}

// --- MusicXML gidiş-dönüş ---
{
  const d = setKunye(newDoc(), { title: 'T', composer: 'B' });
  d.symbols.push({ id: 'n', type: 'note', staff: 0, x: 12, dur: 'q', dots: 0, heads: [{ p: 4, acc: null }] });
  setEnd(d, { endLyrics: GUFTE, endNote: 'Not & açıklama', copyright: '© 2026 A' });
  const xml = toMusicXML(d);
  check('rights creator\'dan sonra, encoding\'den önce', /<creator type="composer">B<\/creator><rights>© 2026 A<\/rights><encoding>/.test(xml), true);
  check('güfte ve açıklama miscellaneous', [xml.includes('<miscellaneous-field name="guefte">Rüya gibi'), xml.includes('name="aciklama">Not &amp; açıklama<')], [true, true]);
  const back = importMusicXML(xml).doc || importMusicXML(xml);
  check('geri okunur', endOf(back), endOf(d));
  const bare = toMusicXML(setKunye(newDoc(), { title: 'T' }));
  check('eser sonu yoksa etiket yok', [bare.includes('<rights>'), bare.includes('miscellaneous')], [false, false]);
  // başka programın rights'ı
  const ext = xml.replace(/<miscellaneous>[\s\S]*?<\/miscellaneous>/, '').replace('© 2026 A', 'Copyright © Yayınevi');
  const e2 = importMusicXML(ext); const d2 = e2.doc || e2;
  check('dış rights', [d2.copyright, 'endLyrics' in d2], ['Copyright © Yayınevi', false]);
}

console.log(`\nEser sonu: ${pass} geçti, ${fail} kaldı`);
process.exit(fail ? 1 : 0);
