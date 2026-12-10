// Çalgı tınıları (timbres.js): her çalgı bir tınıya düşer, telli çalgı dalgası komalarda da tam perdesindedir.
import { INSTRUMENTS } from '../js/instruments.js';
import { TIMBRES, SAMPLE_SETS, setsFor, legatoLines, isLegato, timbreOf, timbreOfProgram, timbreMap, timbreAtStaff, pluckWave, pluckFreq, pluckPeriod, PLUCK } from '../js/timbres.js';
import { SCORE_TEMPLATES, applyTemplate } from '../js/scoretemplates.js';
import { newDoc } from '../js/model.js';
import { readFileSync, existsSync, statSync } from 'node:fs';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };

// --- her çalgının bir tınısı var ---
for (const ins of INSTRUMENTS) check(`${ins.id} tanımlı tınıya düşer`, !!TIMBRES[timbreOf({ instr: ins.id })], true);
for (let p = 0; p < 128; p++) check(`GM ${p} tanımlı tınıya düşer`, !!TIMBRES[timbreOfProgram(p)], true);

const t = id => timbreOf({ instr: id });
check('ney kendi tınısı (MIDI flütü değil)', t('ney'), 'ney');
check('ud', t('ud'), 'ud');
check('tanbur (MIDI banjosu değil)', t('tanbur'), 'tanbur');
check('kanun', t('kanun'), 'kanun');
check('kemençe', t('kemence'), 'kemence');
check('Türk mûsikîsi kemanı', t('klasik-keman'), 'violin');
check('melodi piyano', t('melodi'), 'piano');
check('piyano', t('piano'), 'piano');
check('keman', t('violin'), 'violin');
check('viyolonsel', t('cello'), 'cello');
check('kontrbas', t('contrabass'), 'contrabass');
check('flüt', t('flute'), 'flute');
check('obua', t('oboe'), 'oboe');
check('klarnet', t('clarinet-bb'), 'clarinet');
check('fagot', t('bassoon'), 'bassoon');
check('korno', t('horn-f'), 'horn');
check('trompet', t('trumpet-bb'), 'trumpet');
check('tuba', t('tuba'), 'tuba');
check('soprano koro', t('soprano'), 'choir');
check('kapalı partisyon erkekler koro', t('men'), 'choir');
check('timpani', t('timpani'), 'timpani');
check('arp', t('harp'), 'harp');
check('gitar', t('guitar'), 'guitar');
check('glockenspiel', t('glockenspiel'), 'glock');
check('çelesta', t('celesta'), 'mallet');
check('trombon', t('trombone'), 'trombone');
check('org', t('organ'), 'organ');
check('yaylı orkestrası kemanı = keman grubu', timbreOf({ instr: 'violin', program: 48 }), 'violin-ens');
check('yaylı orkestrası viyolonseli = viyolonsel grubu', timbreOf({ instr: 'cello', program: 48 }), 'cello');
check('topluluk sesi seçilmiş başka çalgı = yaylılar', timbreOf({ instr: 'flute', program: 48 }), 'strings');
check('elle seçilen ses Türk çalgısında da geçerli', timbreOf({ instr: 'ney', program: 0 }), 'piano');
check('partisiz', timbreOf(null), 'piano');

// --- şablonlar ---
const tpl = name => { const d = newDoc(); d.layout = 'scroll'; applyTemplate(d, SCORE_TEMPLATES.find(x => x.name === name)); return d; };
{
  const d = tpl('SATB+Piyano');
  const m = timbreMap(d);
  check('SATB+Piyano: dört koro sesi + piyano', d.parts.map(p => m[p.id]), ['choir', 'choir', 'choir', 'choir', 'piano']);
  check('SATB+Piyano: piyano portesinde yazarken piyano', timbreAtStaff(d, d.staves.length - 1), 'piano');
  check('SATB+Piyano: soprano portesinde yazarken koro', timbreAtStaff(d, 0), 'choir');
  const y = timbreMap(tpl('Yaylı Dörtlüsü'));
  check('Yaylı Dörtlüsü', Object.values(y), ['violin', 'violin', 'viola', 'cello']);
  const o = timbreMap(tpl('Yaylı Orkestrası'));
  check('Yaylı Orkestrası: grupların kayıtları', Object.values(o), ['violin-ens', 'violin-ens', 'viola', 'cello', 'contrabass']);
}
{
  const d = newDoc();
  check('partisiz eserde tını haritası boş', timbreMap(d), {});
  check('partisiz eserde yazarken piyano', timbreAtStaff(d, 0), 'piano');
}

// --- Karplus-Strong: perde ---
const sr = 48000;
/** Ortalama periyot: ardışık yukarı sıfır geçişleri (alt harmoniklerden arındırmak için hafif yumuşatılmış) */
function measuredFreq(data, from, to) {
  // özilinti: en yüksek tepe (kesirli, parabolik)
  const seg = data.subarray(from, to);
  const ac = lag => { let s = 0; for (let i = 0; i + lag < seg.length; i++) s += seg[i] * seg[i + lag]; return s; };
  const minLag = 8, maxLag = 2000;
  let best = minLag, bv = -Infinity;
  const vals = [];
  for (let l = minLag; l < maxLag && l < seg.length / 2; l++) { const v = ac(l); vals[l] = v; if (v > bv) { bv = v; best = l; } }
  // ilk tepeyi (temel periyot) al: en yüksek değerin %90'ına ulaşan ilk yerel tepe
  for (let l = minLag + 1; l < best; l++) if (vals[l] >= 0.9 * bv && vals[l] >= vals[l - 1] && vals[l] >= vals[l + 1]) { best = l; break; }
  const a = vals[best - 1], b = vals[best], c = vals[best + 1];
  const off = (a - c) / (2 * (a - 2 * b + c));
  return sr / (best + off);
}
const cents = (a, b) => 1200 * Math.log2(a / b);
for (const [name, midi] of [['ud', 57], ['ud', 57.42], ['tanbur', 50.85], ['kanun', 69.22], ['kanun', 81.5], ['guitar', 40], ['harp', 76]]) {
  const f = 440 * Math.pow(2, (midi - 69) / 12);
  const N = pluckPeriod(sr, f);
  const w = pluckWave(sr, N, sr, PLUCK[name]);
  const got = measuredFreq(w.data, 2000, 2000 + 8192);
  check(`${name} ${midi}: dalganın ölçülen perdesi hesaplananla aynı (±3 sent)`, Math.abs(cents(got, w.freq)) < 3, true);  // çalarken hız oranı: f / w.freq; oran 1'e yakın (tamsayı gecikme)
  check(`${name} ${midi}: hız oranı küçük`, Math.abs(cents(f, w.freq)) < 100, true);
  check(`${name} ${midi}: sayı olmayan örnek yok`, w.data.every(Number.isFinite), true);
  const rms = (a, b) => { let s = 0; for (let i = a; i < b; i++) s += w.data[i] ** 2; return Math.sqrt(s / (b - a)); };
  check(`${name} ${midi}: ses söner`, rms(sr * 0.8, sr) < rms(0, sr * 0.1), true);
}
check('pluckFreq b=0.5 için yaklaşık sr/(N+0.5)', Math.abs(cents(pluckFreq(sr, 100, 0.5), sr / 100.5)) < 0.5, true);
check('aynı ayarla aynı dalga (önbellek tutarlı)', pluckWave(sr, 120, 1000, PLUCK.ud).data[777], pluckWave(sr, 120, 1000, PLUCK.ud).data[777]);

// --- legato cümleleri ---
{
  const N = (part, start, dur, extra = {}) => ({ part, start, dur, midi: 60, vel: 0.8, glide: null, ...extra });
  const shape = lines => lines.map(l => l.notes.map(n => n.start));
  const tm = { k: 'kemence', u: 'ud', n: 'ney', v: 'violin', c: 'choir', p: 'piano' };
  check('kemençe legato', isLegato('kemence'), true);
  check('ney legato', isLegato('ney'), true);
  check('ud legato değil', isLegato('ud'), false);
  check('piyano legato değil', isLegato('piano'), false);
  // dört dörtlük (0,5 sn), çalınış %95: tek cümle
  const four = [0, 0.5, 1, 1.5].map(t => N('k', t, 0.475));
  check('kemençe: art arda notalar tek cümle', shape(legatoLines(four, tm)), [[0, 0.5, 1, 1.5]]);
  const l1 = legatoLines(four, tm)[0];
  check('cümlenin sonu son notanın bitişi', Math.round(l1.end * 1000), 1975);
  check('ud: her nota ayrı basılır', shape(legatoLines(four.map(n => ({ ...n, part: 'u' })), tm)), [[0], [0.5], [1], [1.5]]);
  check('piyano (partisiz) ayrı basılır', shape(legatoLines(four.map(n => ({ ...n, part: undefined })), tm)), [[0], [0.5], [1], [1.5]]);
  // staccato: yarı boy → boşluk büyük, ayrı
  const stac = [0, 0.5, 1].map(t => N('k', t, 0.25));
  check('staccato ayrı basılır', shape(legatoLines(stac, tm)), [[0], [0.5], [1]]);
  // sus araya girince cümle biter
  const rest = [N('n', 0, 0.475), N('n', 0.5, 0.475), N('n', 1.5, 0.475), N('n', 2, 0.475)];
  check('sustan sonra yeni cümle', shape(legatoLines(rest, tm)), [[0, 0.5], [1.5, 2]]);
  // akor ayrı basılır, sonrası yeniden bağlanır
  const chord = [N('v', 0, 0.475), N('v', 0.5, 0.475, { midi: 64 }), N('v', 0.5, 0.475, { midi: 67 }), N('v', 1, 0.475), N('v', 1.5, 0.475)];
  check('akor notaları ayrı', shape(legatoLines(chord, tm)), [[0], [0.5], [0.5], [1, 1.5]]);
  // glissandolu nota ayrı (kendisi kayar)
  const gl = [N('k', 0, 0.475), N('k', 0.5, 0.475, { glide: { to: 62, from: 0.1 } }), N('k', 1, 0.475)];
  check('glissando ayrı', shape(legatoLines(gl, tm)), [[0], [0.5], [1]]);
  // çarpma (kısa, asıl notaya biraz biner) cümleye girer
  const grace = [N('k', 0, 0.475), N('k', 0.5, 0.066), N('k', 0.56, 0.4)];
  check('çarpma legato cümleye girer', shape(legatoLines(grace, tm)), [[0, 0.5, 0.56]]);
  // iki parti birbirine karışmaz
  const two = [N('k', 0, 0.475), N('c', 0, 0.475), N('k', 0.5, 0.475), N('c', 0.5, 0.475)];
  check('partiler ayrı cümleler', shape(legatoLines(two, tm)), [[0, 0.5], [0, 0.5]]);
  // tenuto (tam boy) bağlanır
  check('tenuto bağlanır', shape(legatoLines([N('k', 0, 0.5), N('k', 0.5, 0.5)], tm)), [[0, 0.5]]);
}

// --- gerçek kayıtlar ---
check('keman kayıtla çalar', SAMPLE_SETS.violin, 'violin');
check('kemençe şimdilik keman kayıtlarıyla', SAMPLE_SETS.kemence, 'violin');
check('ud sentezle (kayıt yok)', SAMPLE_SETS.ud, undefined);
for (const [t, set] of Object.entries(SAMPLE_SETS)) check(`${t} tınısı tanımlı`, !!TIMBRES[t], true);
check('her setin dosyası var', Object.values(SAMPLE_SETS).every(set => existsSync(new URL(`../sounds/${set}/index.json`, import.meta.url))), true);
check('gereken setler tekrarsız', setsFor({ a: 'violin', b: 'kemence', c: 'ney', d: 'cello' }), ['violin', 'cello']);
check('kayıtsız çalgılarda set yok', setsFor({ a: 'ney', b: 'choir' }), []);
for (const set of new Set(Object.values(SAMPLE_SETS))) {
  const dir = new URL(`../sounds/${set}/`, import.meta.url);
  const idx = JSON.parse(readFileSync(new URL('index.json', dir), 'utf8'));
  check(`${set}: lisans yazılı`, typeof idx.license === 'string' && idx.license.length > 0, true);
  check(`${set}: notalar pesten tize`, idx.notes.every((n, i) => !i || n.midi > idx.notes[i - 1].midi), true);
  // perde aralığı: komşu örnekler arası en çok 7 yarım ses (VSCO kornoda Do4–Re5 arası kayıt yok)
  const maxGap = set === 'horn' ? 14 : 7;
  check(`${set}: örnekler sık`, idx.notes.every((n, i) => !i || n.midi - idx.notes[i - 1].midi <= maxGap), true);
  for (const n of idx.notes) {
    const f = new URL(n.file, dir);
    check(`${set}/${n.file} var`, existsSync(f), true);
    check(`${set}/${n.file} döngü geçerli`, idx.oneshot ? n.loopStart === undefined : n.loopStart > 0.3 && n.loopEnd - n.loopStart > 1, true);
    check(`${set}/${n.file} adreste sorun çıkarmaz`, /^[A-Za-z0-9]+\.flac$/.test(n.file), true);
    check(`${set}/${n.file} perde sapması ölçülmüş (±50 sent)`, typeof n.cents === 'number' && Math.abs(n.cents) < 50, true);
    check(`${set}/${n.file} boyutu makul`, existsSync(f) && statSync(f).size < 400 * 1024, true);
  }
}
{
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  check('kayıtlar ayrı önbellekte, sürümle silinmez', /k !== VERSION && k !== SOUNDS/.test(sw), true);
  check('kayıtlar kurulumda indirilmez', !/sounds\//.test(sw.slice(sw.indexOf('const FILES'), sw.indexOf('];'))), true);
}

console.log(`Tınılar: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
