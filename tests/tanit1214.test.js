// Kendini tanıt kayıtları 14.12 (Samsung, T-U4F285): yalnız düzeltilen denemelerin mürekkebi
import fs from 'node:fs';
import assert from 'node:assert';
import { createPDollar, setProfile } from '../js/recognizer.js';
import { replay } from '../tools/ink-replay.mjs';
import { zonesFor } from '../js/render.js';
import { newDoc } from '../js/model.js';

const ink = JSON.parse(fs.readFileSync(new URL('./data/tanit-20261214.json', import.meta.url), 'utf8'));
const ZONES = zonesFor(newDoc(), 0), pd = createPDollar([]);
const DN = { w: '1', h: '1/2', q: '1/4', '8': '1/8', '16': '1/16' };
const run = (profile, s) => { setProfile(profile); return replay(s, pd, ZONES).map(x => x.type === 'note' ? DN[x.dur] + '.'.repeat(x.dots || 0) : x.type === 'timesig' ? `${x.num}/${x.den}` : x.type).join(' '); };
const [a8, a8d, a98] = ink.a, [bh, b8d] = ink.b;
// sapın tepesinden kıvrılan kısa bayrak (yakın zum) bayraktır
assert.strictEqual(run(ink.profileA, a8), '1/8');
// önce baş, sonra bayraklı sap ve nokta: sapsız dörtlüğe eklenir (dörtlük sus sanılıyordu)
assert.strictEqual(run(ink.profileA, a8d), '1/8.');
// halkası iri, kuyruğu ortadan inen 9 ("4" sanılıyordu)
assert.strictEqual(run(ink.profileA, a98), '9/8');
// birlik notaya sonradan çekilen sap, ucunda kalem beneği olsa da eklenir: ikilik
assert.strictEqual(run(ink.profileB, bh), '1/2');
// iki hamlede yazılmış tek nokta çift nokta değildir
assert.strictEqual(run(ink.profileB, b8d), '1/8.');
// arıza tanınmasını beklemeden hemen yazılan nota (arıza ile nota tek grupta; yazım kütüphanesi 13.12): arıza notaya yazılır
setProfile(null);
const accOf = s => replay(s, pd, true).filter(x => x.type === 'note').map(x => DN[x.dur] + ' ' + x.heads.map(h => h.acc).join('/')).join(' ');
const [hFlat, hB8, hB8h] = ink.hizli;
assert.strictEqual(accOf(hFlat), '1/4 flat');
assert.strictEqual(accOf(hB8), '1/4 b8');
assert.strictEqual(accOf(hB8h), '1/2 b8');
console.log('tanit1214 testleri geçti');
