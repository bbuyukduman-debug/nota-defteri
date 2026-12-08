// Künye: başlık, alt başlık, usûl, beste, güfte — belge, ekran/yazdırma HTML'i, MusicXML ve MuseScore.
import { kunyeOf, hasKunye, setKunye, kunyeHtml, kunyeHeightMm, parseCredits, foldTr, kunyeMatches } from '../js/kunye.js';
import { newDoc, migrate } from '../js/model.js';
import { toMusicXML } from '../js/musicxml.js';
import { importMusicXML } from '../js/importxml.js';
import { importMuseScore } from '../js/importmscx.js';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };

// --- belge ---
{
  const d = newDoc();
  check('yeni eserde künye yok', hasKunye(d), false);
  check('boş künye', kunyeOf(d), { title: 'Adsız', subtitle: '', usul: '', composer: '', lyricist: '' });
  // eski belge: "Ad — Alt başlık"
  const old = migrate({ version: 2, title: 'RAST ŞARKI — Rüya Gibi Her Hatıra', staves: [{ clef: 'treble' }], symbols: [] });
  check('eski başlık ikiye ayrılır', [kunyeOf(old).title, kunyeOf(old).subtitle], ['RAST ŞARKI', 'Rüya Gibi Her Hatıra']);
  check('eski belgenin künyesi var', hasKunye(old), true);
  setKunye(old, { title: ' RAST  ŞARKI ', subtitle: '(Rüya Gibi Her Hatıra)', usul: 'Nim Sofyan', composer: 'Mehmet ILGIN', lyricist: 'Cengizhan ALTUNTAŞ' });
  check('künye yazıldı', [old.title, old.subtitle, old.usul, old.composer, old.lyricist], ['RAST ŞARKI', '(Rüya Gibi Her Hatıra)', 'Nim Sofyan', 'Mehmet ILGIN', 'Cengizhan ALTUNTAŞ']);
  check('alt başlığın parantezi gösterimde tek', kunyeOf(old).subtitle, 'Rüya Gibi Her Hatıra');
  setKunye(old, { title: '', subtitle: '', usul: '', composer: 'X', lyricist: '' });
  check('boşlar silinir, başlık Adsız', [old.title, old.subtitle, 'usul' in old, old.composer, 'lyricist' in old], ['Adsız', '', false, 'X', false]);
  // alt başlık bilerek boşaltıldıysa eski ayırma yapılmaz
  const e = newDoc(); setKunye(e, { title: 'A — B' });
  check('boşaltılmış alt başlık', kunyeOf(e).subtitle, '');
  check('belge JSON ile taşınır', kunyeOf(Object.assign(newDoc(), migrate(JSON.parse(JSON.stringify(old))))).composer, 'X');
}

// --- görünüm ---
{
  const d = setKunye(newDoc(), { title: 'RAST ŞARKI', subtitle: 'Rüya Gibi Her Hatıra', usul: 'Nim Sofyan', composer: 'Mehmet ILGIN', lyricist: 'Cengizhan ALTUNTAŞ' });
  const h = kunyeHtml(d);
  check('başlık ve alt başlık', [h.includes('<h1>RAST ŞARKI</h1>'), h.includes('<h2>(Rüya Gibi Her Hatıra)</h2>')], [true, true]);
  check('usûl solda', /k-left">Usûl: Nim Sofyan</.test(h), true);
  check('sağda önce beste sonra güfte', /k-right"><div>Beste: Mehmet ILGIN<\/div><div>Güfte: Cengizhan ALTUNTAŞ<\/div>/.test(h), true);
  const onlyTitle = kunyeHtml(setKunye(newDoc(), { title: 'Saz Semâîsi' }));
  check('yalnız başlık: alt satır yok', [onlyTitle.includes('k-row'), onlyTitle.includes('<h2>')], [false, false]);
  const noLyr = kunyeHtml(setKunye(newDoc(), { title: 'T', composer: 'B' }));
  check('güftesiz: yalnız beste', [noLyr.includes('Beste: B'), noLyr.includes('Güfte'), noLyr.includes('Usûl')], [true, false, false]);
  check('kaçış', kunyeHtml(setKunye(newDoc(), { title: '<b>&' })).includes('&lt;b&gt;&amp;'), true);
  check('yazdırma yüksekliği bilgiyle artar', kunyeHeightMm(d) > kunyeHeightMm(setKunye(newDoc(), { title: 'T' })), true);
}

// --- önekler ---
{
  check('önekler', parseCredits('Usûl: Düyek\nBeste: A\nGüfte: B', null), { usul: 'Düyek', composer: 'A', lyricist: 'B' });
  check('öneksiz satır varsayılan alana', parseCredits('Dede Efendi', 'composer'), { composer: 'Dede Efendi' });
  check('ayrık yazılmış û (NFD)', parseCredits('Usu\u0302l: Aksak', 'lyricist'), { usul: 'Aksak' });
  check('Beste ve Güfte', parseCredits('Beste ve Güfte: III. Selim', 'composer'), { composer: 'III. Selim', lyricist: 'III. Selim' });
  check('Söz / Müzik', parseCredits('Söz: X\nMüzik: Y', null), { lyricist: 'X', composer: 'Y' });
}

// --- MusicXML gidiş-dönüş ---
{
  const d = setKunye(newDoc(), { title: 'RAST ŞARKI', subtitle: 'Rüya Gibi Her Hatıra', usul: 'Nim Sofyan', composer: 'Mehmet ILGIN', lyricist: 'Cengizhan ALTUNTAŞ' });
  d.symbols.push({ id: 'n', type: 'note', staff: 0, x: 12, dur: 'q', dots: 0, heads: [{ p: 4, acc: null }] });
  const xml = toMusicXML(d);
  check('creator', [xml.includes('<creator type="composer">Mehmet ILGIN</creator>'), xml.includes('<creator type="lyricist">Cengizhan ALTUNTAŞ</creator>')], [true, true]);
  check('credit', [xml.includes('Usûl: Nim Sofyan'), xml.includes('<credit-type>subtitle</credit-type>')], [true, true]);
  check('work-title yalnız başlık', xml.includes('<work-title>RAST ŞARKI</work-title>'), true);
  const { doc: back } = importMusicXML(xml, 60);
  check('içe aktarılan künye', kunyeOf(back), kunyeOf(d));
  // yalnız creator'ı olan başka bir programın dosyası
  const other = xml.replace(/<credit page[\s\S]*?<\/credit>/g, '');
  const { doc: b2 } = importMusicXML(other, 60);
  check('creator\'dan beste/güfte', [b2.composer, b2.lyricist, b2.usul], ['Mehmet ILGIN', 'Cengizhan ALTUNTAŞ', undefined]);
}

// --- MuseScore ---
{
  const text = (style, t) => `<Text><style>${style}</style><text><font face="Times New Roman"/>${t}</text></Text>`;
  const mscx = `<?xml version="1.0" encoding="UTF-8"?><museScore version="4.60"><Score><Division>480</Division>
<metaTag name="lyricist">Usûl: Eski</metaTag><Part id="1"><trackName>Ses</trackName></Part>
<Staff id="1"><VBox>${text('title', 'RAST ŞARKI')}${text('subtitle', '(Rüya Gibi Her Hatıra)')}${text('composer', 'Beste: Mehmet ILGIN')}${text('poet', 'Usûl: Nim Sofyan')}${text('lyricist', 'Güfte: Cengizhan ALTUNTAŞ')}</VBox>
<Measure><voice><TimeSig><sigN>4</sigN><sigD>4</sigD></TimeSig><Rest><durationType>measure</durationType><duration>4/4</duration></Rest></voice></Measure></Staff></Score></museScore>`;
  const { doc } = await importMuseScore('k.mscx', mscx, 60);
  check('MuseScore künyesi', kunyeOf(doc), { title: 'RAST ŞARKI', subtitle: 'Rüya Gibi Her Hatıra', usul: 'Nim Sofyan', composer: 'Mehmet ILGIN', lyricist: 'Cengizhan ALTUNTAŞ' });
}

// Defter araması
{
  const d = { title: 'NİHAVEND MEDHAL', usul: 'Sofyan', composer: 'Ali Rifat Çağatay' };
  check('arama: büyük İ küçük yazılınca', kunyeMatches(d, 'nihavend'), true);
  check('arama: şapkasız ve Türkçe harfsiz', kunyeMatches(d, 'cagatay medhal'), true);
  check('arama: usûl alanı', kunyeMatches(d, 'SOFYAN'), true);
  check('arama: eşleşmeyen kelime', kunyeMatches(d, 'nihavend saz semaisi'), false);
  check('arama: boş sorgu hepsini gösterir', kunyeMatches(d, '   '), true);
  check('foldTr', foldTr('  Usûl  ŞIRTO Iğdır '), 'usul sirto igdir');
  check('arama: alt başlık eski biçimden', kunyeMatches({ title: 'Peşrev — Hicaz' }, 'hicaz'), true);
}

console.log(`\nKünye: ${pass} geçti, ${fail} kaldı`);
process.exit(fail ? 1 : 0);
