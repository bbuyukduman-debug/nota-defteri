// Arayüz yapısı: index.html'deki düzenleyici sekmeleri ve kod tarafından kullanılan öğe kimlikleri.
import { readFileSync } from 'node:fs';
let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
// sayfadaki ve app.js'in kendi oluşturduğu kimlikler; systemBtn eski düzenden kaldı, kod varlığını denetliyor
const ids = new Set([...(html + app).matchAll(/\bid="([^"]+)"/g)].map(m => m[1]).concat(['systemBtn']));
// app.js'in $('…') ile aradığı her öğe sayfada olmalı (yalnız düz kimlikler)
const used = [...new Set([...app.matchAll(/\$\('([A-Za-z][\w-]*)'\)/g)].map(m => m[1]))];
check('app.js\'in aradığı öğeler sayfada', used.filter(id => !ids.has(id)), []);
check('kimlikler tekil', [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]).filter((v, i, a) => a.indexOf(v) !== i), []);
// Seç düzenleyicisi: sekmeler ve bölmeler birebir
const ed = html.slice(html.indexOf('<div id="editor"'), html.indexOf('<div id="multiEd"'));
const tabs = [...ed.matchAll(/data-edtab="(\w+)"/g)].map(m => m[1]);
const panes = [...ed.matchAll(/data-pane="(\w+)"/g)].map(m => m[1]);
check('düzenleyici sekmeleri', tabs, ['dur', 'acc', 'orn', 'more']);
check('her sekmenin bölmesi var', panes, tabs);
for (const id of ['edDur', 'edToRest', 'edTupRow', 'edTuplet']) check(`${id} Süre bölmesinde`, ed.indexOf(`id="${id}"`) > ed.indexOf('data-pane="dur"') && ed.indexOf(`id="${id}"`) < ed.indexOf('data-pane="acc"'), true);
for (const id of ['edAcc', 'edUp', 'edDown', 'edOctUp', 'edOctDown']) check(`${id} Arıza bölmesinde`, ed.indexOf(`id="${id}"`) > ed.indexOf('data-pane="acc"') && ed.indexOf(`id="${id}"`) < ed.indexOf('data-pane="orn"'), true);
for (const id of ['edOrn', 'edArt']) check(`${id} Süsleme bölmesinde`, ed.indexOf(`id="${id}"`) > ed.indexOf('data-pane="orn"') && ed.indexOf(`id="${id}"`) < ed.indexOf('data-pane="more"'), true);
check('sil ve kapat başlıkta', ['edDelete', 'edClose'].every(id => ed.indexOf(`id="${id}"`) < ed.indexOf('data-pane="dur"')), true);
// onaylar uygulamanın kendi penceresiyle (tarayıcının confirm/prompt kutuları kullanılmıyor)
check('confirm/prompt yok', (app.match(/(^|[^.\w])(confirm|prompt)\(/g) || []).length, 0);
check('ask penceresi var', /function ask\(\{/.test(app), true);
check('silme onayında odak Vazgeç düğmesinde', /\(danger \? bc : bo\)\.focus\(\)/.test(app), true);
check('boş eser ipucu', app.includes('class="emptyhint"'), true);
// MIDI dışa aktarımı: menüde MusicXML'in ardından, yardımda anlatılır
check('MIDI düğmesi MusicXML’in ardında', html.indexOf('id="exportMidi"') > html.indexOf('id="exportXml"'), true);
check('MIDI .mid indirir', /exportMidi'\)\.onclick[\s\S]{0,200}'\.mid', toMidi\(doc\)/.test(app), true);
check('yardımda MIDI', html.includes('<li><b>MIDI:</b>'), true);
// tek porte: yazılan sembol görünen alanın soluna dizildiyse görünüm geri kayar (sağa kaydırılmış kısa eser)
{
  const fw = app.slice(app.indexOf('function followWriting('), app.indexOf('function lastX('));
  check('yazılan nota solda kaldıysa geri kaydırılır', /px < sheet\.scrollLeft \+ head/.test(fw), true);
  check('sağa taşınca ileri kaydırılır', /px > sheet\.scrollLeft \+ sheet\.clientWidth \* 0\.75/.test(fw), true);
}
// ölçü seçimi: komut satırı çoklu seçim şeridinde, ölçü çizgisi türleri düzenleyicide
{
  const me = html.slice(html.indexOf('<div id="multiEd"'), html.indexOf('<!-- menü -->'));
  check('ölçü komutları çoklu şeritte', ['mBarRow', 'mBarIns', 'mBarDel', 'mSelAll'].every(id => me.includes(`id="${id}"`)), true);
  check('yedi ölçü çizgisi türü', [...ed.matchAll(/data-barkind="(\w+)"/g)].map(m => m[1]), ['single', 'double', 'dashed', 'repStart', 'repEnd', 'repBoth', 'final']);
  check('çift dokunuş ölçü seçer', /function measureTap\(pt\)/.test(app) && /now - prev\.t < 450/.test(app), true);
}
// kement seçimiyle dokunuş çoğaltır; parmak dokunuşu seçimi bırakır
check('dokunarak çoğaltma', app.includes('if (multi.size && !barOn()) { cloneAt(pt); return; }') && app.includes('function cloneAt(pt)'), true);
// seçili ölçüler banttan tutulup sürüklenerek taşınır
check('ölçü sürükleme', app.includes('if (barOn() && inBarSel(pt))') && /function measDragEnd\(c\)[\s\S]*moveMeasures\(doc/.test(app) && html.includes('sürükleyerek taşıyın'), true);
check('köşe tutamacıyla tekrarlama', app.includes('if (barOn() && onBarGrip(pt))') && /function repDragEnd\(c\)[\s\S]*repeatMeasures\(doc/.test(app) && html.includes('tutamacı sağa çekerek'), true);
check('resim kopyala / paylaş', ['mImgCopy', 'mImgShare'].every(id => html.includes(`id="${id}"`)) && app.includes('new ClipboardItem') && app.includes('docImage(ex,'), true);
check('seçimi sürükleyerek taşıma', app.includes('if (multi.size && !barOn() && inSelBox(pt))') && /function selMoveEnd\(c\)[\s\S]*moveSymbols\(doc/.test(app) && html.includes('<b>Sürükleyerek taşıma:</b>'), true);
check('sap çevirme', html.includes('id="mStemRow"') && html.includes('id="edStemRow"') && html.includes('data-mstem="flip"') && app.includes('setStems(doc, ids, b.dataset.mstem, stemDirOf)') && html.includes('<b>Sap yönü:</b>'), true);
check('eseri göçür', html.includes('id="mGocur"') && html.includes('<dialog id="gocurDlg">') && app.includes('transposeWithKey(doc, iv.k, iv.n'), true);
check('işaret paleti', html.includes('id="palBtn"') && html.includes('<aside id="palette"') && app.includes("if (palArmed && !isEraserEvent(e)) { placeMark(") && /function palDragEnd\(e, cancel\)[\s\S]*placeMark\(item, eventPoint/.test(app) && html.includes('<b>İşaret paleti:</b>'), true);
check('diğer işaretler yardımda', html.includes('<b>Diğer işaretler:</b>') && html.includes('<i>Ölçü tekrarı</i>'), true);
{
  // güfte kıtaları: Söz ve Güfte pencerelerinde kıta seçici, numara seçeneği eserde
  const soz = html.slice(html.indexOf('<dialog id="sozDlg">'), html.indexOf('</dialog>', html.indexOf('<dialog id="sozDlg">')));
  const gf = html.slice(html.indexOf('<dialog id="lyricDlg">'), html.indexOf('</dialog>', html.indexOf('<dialog id="lyricDlg">')));
  check('kıta seçici Söz penceresinde', soz.includes('data-versebtns') && soz.includes('id="verseNumsSoz"'), true);
  check('kıta seçici Güfte penceresinde', gf.includes('data-versebtns'), true);
  check('kıta numarası menüde', html.includes('id="verseNums"'), true);
  check('kıtalar yardımda', html.includes('<b>Güfte kıtaları:</b>'), true);
  // ölçü seçimi: unsura dokununca kısmi seçim; sürükleme durumları iptal edilince takılmaz
  check('kısmi ölçü seçimi', app.includes('barSel.cut = el && j !== barSel.a') && app.includes('measureRangeCut(doc, staff, a, b, musicStartOf(staff), cut)') && app.includes('if (barOn() && barSel.cut && inBarSel(pt))'), true);
  check('kısmi seçimde ölçü ekle/kaldır kapalı', app.includes("for (const id of ['mBarIns', 'mBarDel']) $(id).disabled = bars && !!barSel.cut;"), true);
  check('sürükleme iptali takılmaz', app.includes('current.pts && current.pts.length >= 3') && app.includes('if (current && e.pointerId === current.id && !current.pts) {'), true);
  check('kısmi seçim yardımda', html.includes('<b>tam o unsura kadar</b>'), true);
  check('söz araçları seçili kıtaya yazar', ['applyPlacements(doc, items, curVerse)', "keyStep(doc, sozKey.cur, keep, m[0], curVerse)", "keyStep(doc, sozKey.cur, '', 'saz', curVerse)", "tokenize($('lyricText').value), curVerse)"].every(t => app.includes(t)), true);
  check('söz oturumu bütün kıtaları geri alır', app.includes('if (o.v) s.verses = o.v; else delete s.verses;'), true);
}
// partiler penceresi: menüde Künye'nin ardında; çalgı listesi, sıralama, gizle/odakla, gruplar; yardımda
{
  const pd = html.slice(html.indexOf('<dialog id="partsDlg">'), html.indexOf('</dialog>', html.indexOf('<dialog id="partsDlg">')));
  check('Partiler düğmesi Künye’nin ardında', html.indexOf('id="partsBtn"') > html.indexOf('id="kunyeBtn"') && html.indexOf('id="partsBtn"') < html.indexOf('id="pdfDoc"'), true);
  check('Partiler penceresinin öğeleri', ['partRows', 'partInstr', 'partAdd', 'groupRows', 'groupAdd'].every(id => pd.includes(`id="${id}"`)), true);
  check('çalgılar aileye göre', app.includes('<optgroup label=') && app.includes('FAMILIES.map(fm =>'), true);
  check('parti satırı düğmeleri', ['up', 'down', 'hide', 'focus', 'del'].every(a => app.includes(`data-pact="${a}"`)) && ['name', 'abbr'].every(f => app.includes(`data-pf="${f}"`)), true);
  check('grup satırı alanları', ['kind', 'first', 'last', 'bar'].every(f => app.includes(`data-gf="${f}"`)), true);
  check('parti işlemleri geri alınabilir', /function partEdit\(fn\) \{ pushUndo\(\);/.test(app) && ['addPart(doc, id)', 'movePart(doc, id,', 'removePart(doc, id)', 'setHidden(doc, id,', 'focusPart(doc, id)', 'addGroup(doc,', 'updateGroup(doc,', 'removeGroup(doc,'].every(t => app.includes(t)), true);
  check('dolu parti silinmeden önce sorulur', /act === 'del'[\s\S]{0,400}await ask\(/.test(app), true);
  check('gizli porteler satırlara göre yerleşir', app.includes('function rowY(k)') && app.includes('function staffOfY(y) { const at = rowsNow().staffAt;') && !/\bstaff \* SYS_H/.test(app), true);
  check('yardımda Partiler', html.includes('<li><b>Partiler (çok partili yazım):</b>'), true);
}
// parti başına çalma: sessiz/tek düğmeleri, çalma göçürülmüş ve karışık olaylarla, yazarken duyulan ses
check('sessiz ve tek düğmeleri', ['mute', 'solo'].every(a => app.includes(`data-pact="${a}" aria-pressed=`)) && app.includes("act === 'mute' || act === 'solo'"), true);
{
  const man = JSON.parse(readFileSync(new URL('../manifest.webmanifest', import.meta.url), 'utf8'));
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  const icons = [...man.icons.map(i => i.src), 'icons/apple-touch-icon.png', 'icons/favicon-48.png'];
  check('uygulama simgeleri var ve önbellekte', icons.filter(f => { try { readFileSync(new URL('../' + f, import.meta.url)); return !sw.includes('./' + f); } catch { return true; } }), []);
  check('maskeli simge ayrı dosya', man.icons.find(i => i.purpose === 'maskable').src, 'icons/icon-maskable-512.png');
  check('sekme ve iPhone simgesi', [html.includes('href="icons/favicon-48.png"'), html.includes('href="icons/apple-touch-icon.png"')], [true, true]);
}
check('çalarken eş zamanlı bütün notalar işaretlenir', /if \(now < t\.end\) ids\.push\(\.\.\.t\.ids\)/.test(readFileSync(new URL('../js/audio.js', import.meta.url), 'utf8')), true);
check('çalma parti karışımıyla', app.includes('let events = soundEvents(doc, expandRepeats(doc), { mix: true });'), true);
check('yazarken duyulan ses göçürülür', /function soundingPitches\(id\)[\s\S]{0,200}soundingMidi\(doc, s \? s\.staff : 0, p\)/.test(app) && !/preview\(pitchesForNote/.test(app), true);
check('çok partili yazdırma penceresi', [html.includes('<dialog id="printDlg">'), html.includes('id="printChoices"'), /function askPrint\(kind\)/.test(app), /\$\('pdfDoc'\)\.onclick = \(\) => \{ \$\('menu'\)\.close\(\); askPrint\('pdf'\)/.test(app), app.includes("partDoc(src, v)"), app.includes("const src = printCopy(doc);")], [true, true, true, true, true, true]);
check('yardımda partisyon ve parti nüshası', html.includes('ne basılacağını sorar') && html.includes('Bütün partiler'), true);
check('yardımda çok partili MusicXML/MuseScore', html.includes('her parti ayrı bölüm olur') && html.includes('çok partili eser olarak açılır'), true);
check('yardımda sessiz/tek ve MIDI parçaları', html.includes('<i>Sessiz</i> partiyi çalarken susturur') && html.includes('her parti ayrı parça olur'), true);
// ?veri bağlantısı veri toplamayı doğrudan açar; tanıtım ve ayar sorusu araya girmez
check('?veri bağlantısı veri toplamayı açar', /if \(VERI_LINK\) setTimeout\(openVeri/.test(app), true);
check('veri bağlantısında ayar sorusu yok', /if \(VERI_LINK \|\| store\.get\('nd\.calibAsked'/.test(app), true);
console.log(`Arayüz yapısı: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
