// Bütün eserleri yedekleme / geri yükleme (js/yedek.js)
import * as Y from '../js/yedek.js';
import { newDoc } from '../js/model.js';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };

const a = Object.assign(newDoc(), { title: 'Rast şarkı' });
const b = Object.assign(newDoc(), { title: 'Uşşak peşrev' });
b.symbols.push({ id: 's1', type: 'note', staff: 0, x: 5, dur: 'q' });

const bk = Y.buildBackup([{ title: 'Rast şarkı', updated: 1, doc: a }, { title: 'Uşşak peşrev', updated: 2, doc: b }, { title: 'boş', doc: null }], 1797600000000, 'nd-v199');
check('yedek tanınır', Y.isBackup(bk), true);
check('boş kayıt girmez', bk.works.length, 2);
check('başlık ve sürüm', [bk.works[1].title, bk.version, bk.kind], ['Uşşak peşrev', 'nd-v199', 'yedek']);
check('tek eser dosyası yedek sayılmaz', Y.isBackup(a), false);

// dosyaya yazılıp okunduğunda aynı kalır
const back = JSON.parse(JSON.stringify(bk));
const { works, bad } = Y.backupWorks(back);
check('okunan eser sayısı', [works.length, bad], [2, 0]);
check('eser birebir döner', JSON.stringify(works[1].doc), JSON.stringify(b));

// bozuk eser atlanır
const broken = JSON.parse(JSON.stringify(bk)); broken.works.push({ title: 'x', doc: { symbols: 3 } });
check('bozuk eser sayılır', Y.backupWorks(broken).bad, 1);

// aynı yedeği ikinci kez yüklemek kopya üretmez
const plan = Y.planRestore(works, [JSON.parse(JSON.stringify(a))]);
check('defterde olan atlanır', [plan.add.map(w => w.title), plan.same.map(w => w.title)], [['Uşşak peşrev'], ['Rast şarkı']]);
const b2 = JSON.parse(JSON.stringify(b)); b2.symbols[0].dur = 'h';
check('değişmiş eser eklenir', Y.planRestore(works, [a, b2]).add.map(w => w.title), ['Uşşak peşrev']);

check('dosya adı', Y.backupFileName(new Date(2026, 11, 19, 15, 0).getTime()), 'nota-defteri-yedek-2026-12-19.ntd');

console.log(`\nYedek: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
