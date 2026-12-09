// Çalınış hesabı (perform.js): uygulamanın sesi ve MIDI aynı listeyi kullanır.
import { newDoc, buildEvents } from '../js/model.js';
import { performNotes, timeMap } from '../js/perform.js';
import { timeMap as audioTimeMap } from '../js/audio.js';

let pass = 0, fail = 0;
const check = (n, g, w) => { if (JSON.stringify(g) === JSON.stringify(w)) pass++; else { fail++; console.log(`✗ ${n}\n   beklenen: ${JSON.stringify(w)}\n   gelen:    ${JSON.stringify(g)}`); } };
const r3 = v => Math.round(v * 1000) / 1000;

function doc(notes, system = 'west') {
  const d = newDoc();
  d.system = system;
  d.tempo = 60;
  notes.forEach((n, i) => d.symbols.push({ id: 'n' + i, type: 'note', staff: 0, x: 14 + i * 3, dur: n.dur || 'q', dots: 0, heads: n.ps.map(p => ({ p, acc: n.acc || null })), ...(n.artic ? { artic: n.artic } : {}) }));
  return d;
}

check('timeMap audio.js üzerinden de gelir', audioTimeMap === timeMap, true);

// --- düz notalar, staccato, fermata, akor ---
{
  const d = doc([{ ps: [4] }, { ps: [4], artic: ['staccato'] }, { ps: [4], artic: ['fermata'] }, { ps: [2, 4] }]);
  const ev = buildEvents(d);
  const { notes, timeline } = performNotes(ev, d.tempo);
  check('ses sayısı (akor iki ses)', notes.length, 5);
  check('başlangıçlar (fermata sonrakini geciktirir)', notes.map(n => r3(n.start)), [0, 1, 2, 4, 4]);
  check('süreler: düz %95, staccato yarım, fermata uzar', notes.slice(0, 3).map(n => r3(n.dur)), [0.95, 0.5, 1.9]);
  check('perdeler kesirli değil (Batı)', notes.every(n => Number.isInteger(n.midi)), true);
  check('akor sesleri aynı olaydan', notes[3].ei === notes[4].ei, true);
  check('zaman çizelgesi sembolleri', timeline.map(t => t.ids), [['n0'], ['n1'], ['n2'], ['n3']]);
}

// --- AEU: kesirli perde korunur ---
{
  const d = doc([{ ps: [4], acc: 'b1' }], 'aeu');
  const n = performNotes(buildEvents(d), 60).notes[0];
  check('koma bemollü ses kesirli', Number.isInteger(n.midi), false);
}

// --- bağlı devam yeniden basılmaz, ortadan başlama ---
{
  const ev = buildEvents(doc([{ ps: [4] }, { ps: [4] }, { ps: [4] }]));
  ev.filter(e => e.kind === 'note')[1].pitches[0].tieCont = true;
  check('bağlı devam çalınmaz', performNotes(ev, 60).notes.length, 2);
  const from = performNotes(ev, 60, 2);
  check('ortadan başlama: saniyeler sıfırdan', from.notes.map(n => r3(n.start)), [0]);
  check('ortadan başlama: saniye kayması', from.fromSec, 2);
}

// --- çarpma ve triller ---
{
  const ev = [
    { kind: 'note', time: 0, beats: 1, syms: [{ id: 'a' }], graces: [{ midi: 62 }], pitches: [{ midi: 60, beats: 1 }] },
    { kind: 'note', time: 1, beats: 1, syms: [{ id: 'b' }], pitches: [{ midi: 55, beats: 1 }, { midi: 60, beats: 1, orn: 'trill', up: 62 }] },
  ];
  const { notes } = performNotes(ev, 60);
  check('çarpma vuruşun üstünde, önce', [notes[0].midi, notes[0].start], [62, 0]);
  check('asıl nota çarpmadan sonra', notes[1].start > 0, true);
  const tr = notes.filter(n => n.ei === 1);
  check('triller yalnız üst seste, alt ses tek', tr.filter(n => n.midi === 55).length, 1);
  check('triller iki perde arasında gider gelir', tr.filter(n => n.midi !== 55).slice(0, 3).map(n => n.midi), [60, 62, 60]);
}

// --- glissando ---
{
  const ev = [{ kind: 'note', time: 0, beats: 1, syms: [{ id: 'a' }], pitches: [{ midi: 60, beats: 1, glideTo: 64, gliss: 'port' }] }];
  check('portamento sonda kayar', performNotes(ev, 60).notes[0].glide, { to: 64, from: 0.7 });
}

console.log(`Çalınış: ${pass} geçti, ${fail} kaldı`);
if (fail) process.exit(1);
