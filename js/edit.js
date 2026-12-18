// Toplu düzenleme: kement seçimi, kopyala/yapıştır, toplu silme, transpoze.
// Saf fonksiyonlar: belgeyi yerinde değiştirir; geri alma (undo) çağıranın işidir.
import { SPANS, newDoc, buildEvents, diatonic, letterOf, octaveOf, keyMapOf, ordered, isHeaderKeysig, clefAt, keysigAt, clefShift, keyPos, keyAccsFromMap, moveKeyAccs, isFlatAcc, scoreEvents, scoreLanes, DUR_BEATS, forgetVoices, tsExtra } from './model.js';
import { ACCS } from './accidentals.js';

const GAP = 1.0; // yapıştırılan parçanın sağına bırakılan boşluk (aralık)

/** Nokta çokgenin içinde mi (çift-tek kuralı) */
export function pointInPolygon(pt, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > pt.y) !== (b.y > pt.y) && pt.x < (b.x - a.x) * (pt.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/**
 * Kement çizgisinden seçim alanı: çizgi kapanıyorsa (uçlar yakın) çokgen, değilse uçların
 * çizdiği dikdörtgen. Döndürür: nokta → içinde mi.
 */
export function lassoTest(pts) {
  const a = pts[0], b = pts[pts.length - 1];
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
  const closed = Math.hypot(a.x - b.x, a.y - b.y) < Math.max(1.5, 0.35 * Math.max(w, h));
  if (closed && pts.length >= 3) return p => pointInPolygon(p, pts);
  const x0 = Math.min(a.x, b.x), x1 = Math.max(a.x, b.x), y0 = Math.min(a.y, b.y), y1 = Math.max(a.y, b.y);
  return p => p.x >= x0 && p.x <= x1 && p.y >= y0 && p.y <= y1;
}

/** Seçime eşlik eden semboller: iki ucu da seçili legato yayları */
export function expandSelection(doc, ids) {
  const set = new Set(ids);
  for (const s of doc.symbols) if (s.type === 'slur' && set.has(s.from) && set.has(s.to)) set.add(s.id);
  return set;
}

const clean = s => { const { ink, ...rest } = s; return JSON.parse(JSON.stringify(rest)); };
const isPlaced = s => s.type !== 'slur'; // legato yayı x taşımaz (notalarına bağlı)

/**
 * Seçili sembolleri panoya kopyala. Donanım kopyalanmaz.
 * Döndürür: { syms (x ve satır göreli), width, staves } ya da null
 */
export function copySymbols(doc, ids) {
  const set = expandSelection(doc, ids);
  const syms = doc.symbols.filter(s => set.has(s.id) && !isHeaderKeysig(s)); // satır başı donanımı kopyalanmaz
  const placed = syms.filter(isPlaced);
  if (!placed.length) return null;
  const minX = Math.min(...placed.map(leftOf)), maxX = Math.max(...placed.map(s => s.endX != null ? s.endX : s.x));
  const minStaff = Math.min(...placed.map(s => s.staff));
  const out = syms.map(s => {
    const c = clean(s);
    if (isPlaced(c)) { c.x -= minX; if (c.endX != null) c.endX -= minX; c.staff -= minStaff; }
    return c;
  });
  // yayın satırı notasından gelir
  for (const c of out) if (c.type === 'slur') { const f = out.find(o => o.id === c.from); c.staff = f ? f.staff : 0; c.x = 0; }
  return { syms: out, width: maxX - minX, staves: Math.max(...placed.map(s => s.staff)) - minStaff + 1 };
}

/** Sembolün sol ucu (arıza ve çarpmalar dahil) */
function leftOf(s) {
  if (s.type !== 'note') return s.x - 0.6;
  return s.x - 0.62 - (s.heads.some(h => h.acc) ? 1.5 : 0.2) - (s.graces ? s.graces.length * 1.35 + 0.6 : 0);
}

// x taşıyan, sırada yer tutan semboller (donanım, yay, parantez, dönüş işareti hariç)
const isSlot = s => ['note', 'rest', 'bar', 'timesig'].includes(s.type);

/**
 * Yapıştırma yerini ölçünün düzenini bozmayacak bir sınıra oturt (dokunulan x'e en yakın):
 *  - pano ölçü çizgisiyle bitiyorsa (bütün ölçü): bir ölçü çizgisinin hemen sağına ya da satırın başına
 *  - pano ölçü çizgisiyle başlıyorsa: bir ölçü çizgisinin hemen soluna (yoksa satırın sonuna)
 *  - ölçü çizgisi yoksa: iki nota arasına; akorun ve üçlemenin içine girilmez
 * start: satırın nota alanının başı. Döndürür: yapıştırma x'i.
 */
export function pasteSpot(doc, clip, staff, x, start = 0) {
  const placed = clip.syms.filter(isPlaced).sort((a, b) => a.x - b.x);
  const first = placed[0], last = placed[placed.length - 1];
  const row = doc.symbols.filter(s => s.staff === staff && isSlot(s) && s.x >= start - 0.3).sort((a, b) => a.x - b.x); // satır başındaki ölçü işareti hariç
  const bars = row.filter(s => s.type === 'bar');
  const nearest = cands => cands.reduce((b, c) => Math.abs(c - x) < Math.abs(b - x) ? c : b);
  const end = row.length ? row[row.length - 1].x + 0.8 : start;
  if (last && last.type === 'bar') return nearest([start, ...bars.map(b => b.x + 0.3)]);
  if (first && first.type === 'bar') return nearest([...bars.map(b => b.x - 0.3), end]);
  // nota araları: akor (0,8'den yakın) tek yer sayılır; üçlemenin içi atlanır
  const cands = [start];
  for (let i = 0; i < row.length; i++) {
    const a = row[i], b = row[i + 1];
    if (!b) { cands.push(a.x + 0.8); break; }
    if (b.x - a.x < 0.8) continue;
    if (a.tuplet && a.tuplet === b.tuplet) continue;
    cands.push(Math.max(a.x + 0.3, (a.x + leftOf(b)) / 2));
  }
  return nearest(cands);
}

/**
 * Panoyu satıra ve x konumuna yapıştır: o noktanın sağındaki semboller parça genişliği kadar sağa kayar.
 * Kimlikler, kiriş/üçleme grupları ve legato uçları yenilenir. Döndürür: yeni sembol kimlikleri.
 */
export function pasteSymbols(doc, clip, staff, x) {
  if (!clip || !clip.syms.length) return [];
  while (doc.staves.length < staff + clip.staves) doc.staves.push({ clef: (doc.staves[doc.staves.length - 1] || { clef: 'treble' }).clef });
  const shift = clip.width + GAP + 0.6;
  // yer aç: hedef satırlarda x'in sağındakiler kayar
  for (const s of doc.symbols) {
    if (!isPlaced(s) || s.staff < staff || s.staff >= staff + clip.staves || isHeaderKeysig(s)) continue;
    if (s.x >= x - 0.1) {
      s.x += shift;
      if (s.endX != null) s.endX += shift;
      if (s.ink) s.ink = s.ink.map(st => st.map(([px, py]) => [px + shift, py]));
    } else if (s.endX != null && s.endX >= x) s.endX += shift; // içinden geçilen 1./2. son parantezi uzar
  }
  const idMap = new Map(), groupMap = new Map();
  const fresh = p => p + (doc.nextId++);
  const group = (kind, g) => { const k = kind + ':' + g; if (!groupMap.has(k)) groupMap.set(k, fresh(kind === 'beam' ? 'b' : 't')); return groupMap.get(k); };
  const added = clip.syms.map(c => {
    const s = JSON.parse(JSON.stringify(c));
    const nid = fresh('s');
    idMap.set(s.id, nid);
    s.id = nid;
    s.staff += staff;
    if (isPlaced(s)) { s.x += x + 0.6; if (s.endX != null) s.endX += x + 0.6; }
    if (s.beam) s.beam = group('beam', s.beam);
    if (s.tuplet) s.tuplet = group('tuplet', s.tuplet);
    return s;
  });
  for (const s of added) if (s.type === 'slur') { s.from = idMap.get(s.from); s.to = idMap.get(s.to); }
  doc.symbols.push(...added.filter(s => s.type !== 'slur' || (s.from && s.to)));
  // araya girilen kiriş ikiye ayrılır (yapıştırılanların üstünden geçmesin); tek kalan notanın kirişi kalkar
  const newIds = new Set(added.map(s => s.id));
  const beams = new Map();
  for (const s of doc.symbols) if (s.beam && !newIds.has(s.id) && s.staff >= staff && s.staff < staff + clip.staves) {
    if (!beams.has(s.beam)) beams.set(s.beam, []);
    beams.get(s.beam).push(s);
  }
  const pastedX = added.filter(isPlaced).map(s => s.x);
  const pMin = Math.min(...pastedX), pMax = Math.max(...pastedX);
  for (const [, grp] of beams) {
    const left = grp.filter(s => s.x < pMin), right = grp.filter(s => s.x > pMax);
    if (!left.length || !right.length) continue;
    const nb = fresh('b');
    right.forEach(s => { s.beam = nb; });
    for (const part of [left, right]) if (part.length < 2) part.forEach(s => { delete s.beam; });
  }
  return added.map(s => s.id);
}

/**
 * Seçimi sürükleyerek taşıma: seçim (eşlik eden yaylarla) yerinden kalkar, satır `staff`'ta x'e en yakın
 * uygun yere (pasteSpot) konur; sağdakiler kayar. Seçimin kendi içine ya da hemen yanına bırakılırsa bir şey
 * yapılmaz. start: hedef satırın nota alanının başı. Döndürür: yeni kimlikler ya da null.
 */
export function moveSymbols(doc, ids, staff, x, start = 0) {
  const set = expandSelection(doc, ids);
  const c = copySymbols(doc, [...set]);
  if (!c) return null;
  const placed = doc.symbols.filter(s => set.has(s.id) && isPlaced(s) && !isHeaderKeysig(s));
  const srcStaff = Math.min(...placed.map(s => s.staff));
  const lo = Math.min(...placed.map(leftOf)), hi = Math.max(...placed.map(s => s.endX != null ? s.endX : s.x));
  // yer, seçim kalkmış hâliyle hesaplanır (kalkınca x'ler değişmez)
  const rest = { ...doc, symbols: doc.symbols.filter(s => !set.has(s.id) && !(s.type === 'slur' && (set.has(s.from) || set.has(s.to)))) };
  const px = pasteSpot(rest, c, staff, Math.max(x, start), start);
  if (staff === srcStaff) {
    const row = rest.symbols.filter(s => s.staff === staff && isSlot(s)).map(s => s.x);
    const before = Math.max(-Infinity, ...row.filter(v => v < lo)), after = Math.min(Infinity, ...row.filter(v => v > hi));
    if (px > before && px < after) return null; // aynı yere bırakıldı
  }
  deleteSymbols(doc, [...set]);
  return pasteSymbols(doc, c, staff, px);
}

/**
 * Seçimden tek porteli alıntı belgesi (resim olarak paylaşmak için): seçimin başında geçerli anahtar,
 * donanım ve eserin ölçüsüyle; künyesiz (excerpt). musicStartOf(d): belgenin nota alanı başı.
 */
export function excerptDoc(doc, ids, musicStartOf) {
  const c = copySymbols(doc, ids);
  if (!c) return null;
  const set = new Set(ids);
  const placed = doc.symbols.filter(s => set.has(s.id) && isPlaced(s) && !isHeaderKeysig(s));
  const staff = Math.min(...placed.map(s => s.staff));
  const x0 = Math.min(...placed.filter(s => s.staff === staff).map(s => s.x));
  const ex = newDoc('scroll');
  Object.assign(ex, { system: doc.system || 'aeu', title: '', excerpt: true });
  const clef = clefAt(doc, staff, x0);
  ex.staves = [{ clef }];
  const ks = keysigAt(doc, staff, x0 - 1e-3);
  const map = ks ? keyMapOf(ks, clefAt(doc, ks.staff, ks.x)) : {};
  for (const k of Object.keys(map)) if (map[k] === 'natural') delete map[k];
  const accs = keyAccsFromMap(map, clef);
  if (accs.length) ex.symbols.push({ id: 'k1', type: 'keysig', staff: 0, x: 3.8, accs });
  // ölçü: seçimin içinde yoksa eserin baştaki ölçüsü
  const ts = doc.symbols.find(s => s.type === 'timesig' && s.staff === 0 && s.x < musicStartOf(doc));
  if (ts && !c.syms.some(s => s.type === 'timesig')) ex.symbols.push({ ...clean(ts), id: 't1', x: musicStartOf(ex) - 1 });
  ex.nextId = 10;
  const at = musicStartOf(ex) + 0.2;
  pasteSymbols(ex, c, 0, at);
  return ex;
}

/**
 * Kiriş çizgisi(leri) notaları birleştirir. ids: kirişin kapsadığı notalar; levels: her notaya çekilen kiriş sayısı.
 * - Kapsanan notaların hepsi zaten aynı kirişteyse çizgi ek kiriştir: notaların kiriş sayısı o kadar artar (8 → 16).
 * - Öbür durumda bütün notalar (ve kapsanan notaların önceki kiriş gruplarının bütün üyeleri) tek kirişte birleşir.
 *   Nota bayrağıyla ya da önceki kirişiyle zaten kısaysa süresi kısalmaz: ayrı yazılmış 16'lıklara çekilen tek çizgi
 *   onları 8'liğe çevirmez; yanyana çiftlere çekilen kısa çizgiler önceki çifti koparmaz, grubu büyütür.
 * - Her biri en az bir vuruşluk iki ya da daha çok kirişli grubu boydan boya geçen uzun çizgi: birinci kiriş bütün gruba
 *   yayılır, eski grupların kirişleri kendi gruplarında kalır (sym.bk), kiriş sayısı bir artar.
 * Birleşmede çekilen çizgi sayısı akılda tutulur: ayrı yazılmış 16'lıklara iki kiriş ayrı ayrı çekilirse ikincisi
 * onları 32'liğe çevirmez (ilk çizgi 16'lığı korur, ikinci çizgi çekilen kiriş sayısını 2'ye çıkarır).
 * newBeamId(): yeni kiriş kimliği. Döndürür: değişen notalar.
 */
const drawnBeams = new WeakMap(); // nota → elle çekilmiş kiriş sayısı (yalnız bu oturumda; geri almada unutulur)
const BEAM_DURS = ['w', 'h', 'q', '8', '16', '32'];
const beamCount = d => Math.max(0, BEAM_DURS.indexOf(d) - 2);
const durOfCount = n => BEAM_DURS[Math.min(BEAM_DURS.length - 1, 2 + n)];
export function applyBeam(doc, ids, levels = {}, newBeamId) {
  const byId = new Map(doc.symbols.map(s => [s.id, s]));
  const syms = ids.map(id => byId.get(id)).filter(s => s && s.type === 'note');
  if (!syms.length) return [];
  const lv = s => (levels && levels[s.id]) || 1;
  const group = b => doc.symbols.filter(x => x.type === 'note' && x.beam === b && x.staff === syms[0].staff);
  const same = syms.every(s => s.beam && s.beam === syms[0].beam) && (syms.length > 1 || group(syms[0].beam).length > 1);
  if (same) {
    syms.forEach(s => {
      const drawn = (drawnBeams.has(s) ? drawnBeams.get(s) : beamCount(s.dur)) + lv(s);
      drawnBeams.set(s, drawn);
      s.dur = durOfCount(Math.max(beamCount(s.dur), drawn));
    });
    // grubun yalnız bir bölümüne çekilen ek kiriş (örn. iki üçlemeyi birleştiren uzun kirişin altına her üçlemeye ayrı
    // çizgi): komşu bölümün ikincil kirişine karışmasın diye sınırda ikincil kiriş kırılır (sym.bk)
    const all = group(syms[0].beam).sort((a, b) => a.x - b.x), hitSet = new Set(syms);
    if (all.length > syms.length) all.forEach((n, i) => {
      const m = all[i + 1];
      if (m && hitSet.has(n) !== hitSet.has(m) && beamCount(n.dur) >= 2 && beamCount(m.dur) >= 2) n.bk = true;
    });
    return syms;
  }
  // birleşen eski gruplar (tek başına kalmış eski kiriş kimliği grup sayılmaz)
  const olds = [...new Set(syms.map(s => s.beam).filter(Boolean))].filter(b => group(b).length > 1);
  const members = new Set(syms);
  for (const b of olds) group(b).forEach(x => members.add(x));
  const b = olds[0] || newBeamId();
  // her biri tam bir vuruşu (≥ dörtlük) dolduran kirişli grupları boydan boya geçen çizgi gruplarını birleştirmek için
  // değil, ek kiriş düzeyi içindir: 4+4 onaltılığın altına çekilen uzun çizgi 8 otuzikilik (Samsung kaydı 18.12 (2):
  // birleşiyor ama süre değişmiyordu). Yarım vuruşluk gruplar (ör. iki sekizlik çifti) eskisi gibi birleşir.
  const QL = { '8': 0.5, '16': 0.25, '32': 0.125, '64': 0.0625 };
  const len = x => (QL[x.dur] || 1) * (x.dots === 2 ? 1.75 : x.dots ? 1.5 : 1);
  // (çizgi bir grubun kenar notasına değmeyebilir: her grubun en az 2 notası ve çoğu kapsanmışsa grup tam sayılır;
  // Samsung kaydı 18.12 (3): iki üçlemeyi birleştiren çizgi ilk üçlemenin 3 notasından 2'sini yakalıyordu)
  const whole = olds.length >= 2 && syms.every(s => olds.includes(s.beam)) && olds.every(o => {
    const g = group(o), hit = g.filter(x => syms.includes(x)).length;
    return hit >= Math.max(2, Math.ceil(0.6 * g.length)) && g.reduce((a, x) => a + len(x), 0) >= 0.999;
  });
  if (whole) {
    // uzun çizgi birinci kirişi bütün gruba yayar; eski grupların kirişleri (2. düzey ve üstü) kendi gruplarında kalır:
    // her eski grubun son notasında ikincil kiriş kırılır (sym.bk), son grup hariç
    for (const s of members) delete s.bk;
    for (const o of olds.slice().sort((p, q) => Math.min(...group(p).map(x => x.x)) - Math.min(...group(q).map(x => x.x))).slice(0, -1)) {
      group(o).reduce((a, x) => (x.x > a.x ? x : a)).bk = true;
    }
    for (const s of members) { const drawn = (drawnBeams.has(s) ? drawnBeams.get(s) : beamCount(s.dur)) + 1; drawnBeams.set(s, drawn); s.dur = durOfCount(drawn); s.beam = b; }
    return [...members];
  }
  const hit = new Set(syms);
  for (const s of members) {
    if (hit.has(s)) { s.dur = durOfCount(Math.max(lv(s), beamCount(s.dur))); drawnBeams.set(s, lv(s)); }
    s.beam = b;
  }
  return [...members];
}

/** Toplu sil (uçlarından biri silinen legato yayları da gider) */
export function deleteSymbols(doc, ids) {
  const set = new Set(ids);
  doc.symbols = doc.symbols.filter(s => !set.has(s.id) && !(s.type === 'slur' && (set.has(s.from) || set.has(s.to))));
  return doc;
}

/** Diyatonik transpoze: başlar ve çarpmalar n basamak; yazılı arızalar korunur */
export function transposeDiatonic(doc, ids, n) {
  const set = new Set(ids);
  for (const s of doc.symbols) {
    if (!set.has(s.id) || s.type !== 'note') continue;
    for (const h of s.heads) h.p += n;
    for (const g of s.graces || []) g.p += n;
  }
  return doc;
}

/**
 * Sap yönü: mode 'up' | 'down' elle verir, 'auto' kaldırır (yön yeniden kendiliğinden), 'flip' şimdiki yönü
 * (dirOf(id) → 'up'|'down') tersine çevirir. Kirişli notada bütün grup birlikte döner.
 * Döndürür: değişen nota sayısı.
 */
/**
 * Porte başına iki ses: seçili nota ve susları v. sese (1 ya da 2) al. Kirişli notada bütün kiriş grubu, n'lemede bütün
 * n'leme birlikte geçer (kiriş ve n'leme iki ses arasında bölünmez). Elle verilmiş sap yönü kalkar (ses yönü geçerli).
 * Döndürür: değişen sembol sayısı.
 */
export function setVoice(doc, ids, v) {
  const set = new Set(ids);
  const music = s => s.type === 'note' || s.type === 'rest';
  const picked = doc.symbols.filter(s => set.has(s.id) && music(s));
  const beams = new Set(picked.filter(s => s.beam).map(s => s.beam));
  const tups = new Set(picked.filter(s => s.tuplet).map(s => s.tuplet));
  let n = 0;
  for (const s of doc.symbols) {
    if (!music(s) || !(set.has(s.id) || (s.beam && beams.has(s.beam)) || (s.tuplet && tups.has(s.tuplet)))) continue;
    if ((s.voice === 2 ? 2 : 1) === v) continue;
    if (v === 2) s.voice = 2; else delete s.voice;
    delete s.stem;
    n++;
  }
  forgetVoices(doc);
  return n;
}

/**
 * 2. ses kendi zamanını baştan sayar: ölçünün ortasına (1. sesin 3. vuruşunun altına) yazılan ilk 2. ses notası
 * ölçünün başına kayıyordu. Yeni yazılan 2. ses nota/susunun önüne, altına yazıldığı 1. ses notasının vuruşuna
 * kadar 2. seste sus eklenir (MuseScore gibi). ids: yeni yazılanlar; eklenen susları döndürür.
 */
export function alignVoice2(doc, ids, newId) {
  const set = new Set(ids);
  const music = s => (s.type === 'note' || s.type === 'rest') && s.voice === 2 && set.has(s.id);
  const fresh = doc.symbols.filter(music);
  if (!fresh.length) return [];
  const first = fresh.reduce((a, b) => (b.x < a.x ? b : a));
  const staff = first.staff || 0;
  const lanes = scoreLanes(doc);
  const i1 = lanes.findIndex(l => l.staff === staff && l.voice === 1), i2 = lanes.findIndex(l => l.staff === staff && l.voice === 2);
  if (i1 < 0 || i2 < 0) return [];
  const { lstreams } = scoreEvents(doc);
  const e2 = lstreams[i2].find(e => e.syms && e.syms.some(s => s.id === first.id));
  if (!e2) return [];
  const isMus = e => (e.kind === 'note' || e.kind === 'rest') && !e.pad;
  const v1 = lstreams[i1];
  // ölçü başı: yeni notanın solundaki son ölçü çizgisi (1. seste)
  let mStart = 0, mEnd = Infinity;
  for (const e of v1) if (e.kind === 'bar') { if (e.syms[0].x < first.x) mStart = e.time; else { mEnd = e.time; break; } }
  // altına yazıldığı 1. ses olayı: ölçüde notanın sol kenarına kadar gelen son olay (yarım aralık pay)
  let target = null, bx = -Infinity;
  for (const e of v1) {
    if (!isMus(e) || e.time < mStart - 1e-9 || e.time >= mEnd - 1e-9) continue;
    const x = Math.min(...e.syms.map(s => s.x));
    if (x <= first.x + 0.6 && x >= bx) { bx = x; target = e.time; }
  }
  if (target == null || target - e2.time < 1e-6) return [];
  // boşluğu vuruş sınırlarına oturan sus süreleriyle doldur
  const durs = Object.entries(DUR_BEATS).sort((a, b) => b[1] - a[1]);
  const parts = [];
  let t = e2.time;
  while (target - t > 1e-6) {
    const d = durs.find(([, b]) => b <= target - t + 1e-9 && Math.abs(((t - mStart) / b) - Math.round((t - mStart) / b)) < 1e-6);
    if (!d) return []; // üçleme gibi yazılamayan boşluk: dokunma
    parts.push(d[0]);
    t += d[1];
  }
  let prevX = -Infinity;
  for (const s of doc.symbols) if ((s.type === 'note' || s.type === 'rest') && s.voice === 2 && (s.staff || 0) === staff && !set.has(s.id) && s.x < first.x) prevX = Math.max(prevX, s.x);
  const step = Math.min(0.05, prevX > -Infinity ? (first.x - prevX) / (parts.length + 1) : 0.05);
  const rests = parts.map((dur, i) => ({ id: newId(), type: 'rest', staff, x: first.x - step * (parts.length - i), dur, voice: 2 }));
  doc.symbols.push(...rests);
  return rests;
}

export function setStems(doc, ids, mode, dirOf = () => 'up') {
  const set = new Set(ids);
  const beams = new Set(doc.symbols.filter(s => set.has(s.id) && s.type === 'note' && s.beam).map(s => s.beam));
  const notes = doc.symbols.filter(s => s.type === 'note' && s.dur !== 'w' && (set.has(s.id) || (s.beam && beams.has(s.beam))));
  // çevirmede kirişli grup tek parça: grubun ilk notasının yönü esas
  const groupDir = new Map();
  for (const n of notes) if (n.beam && !groupDir.has(n.beam)) groupDir.set(n.beam, dirOf(n.id));
  for (const n of notes) {
    if (mode === 'auto') delete n.stem;
    else if (mode === 'flip') n.stem = (n.beam ? groupDir.get(n.beam) : dirOf(n.id)) === 'up' ? 'down' : 'up';
    else n.stem = mode;
  }
  return notes.length;
}

// ---------- notayı kalemle sürükleyerek perde değiştirme (Seç modu) ----------
/** Sürüklemenin başı: oynatılacak başların ilk perdeleri. headP verilirse tek notada yalnız o baş oynar. */
export function pitchDragStart(doc, ids, headP = null) {
  const set = new Set(ids), snap = [];
  for (const s of doc.symbols) {
    if (!set.has(s.id) || s.type !== 'note') continue;
    s.heads.forEach((h, i) => { if (headP == null || ids.length > 1 || h.p === headP) snap.push({ id: s.id, i, p: h.p }); });
    if (headP == null || ids.length > 1) (s.graces || []).forEach((g, i) => snap.push({ id: s.id, g: i, p: g.p }));
  }
  return snap;
}
/** Sürüklenen basamak sayısını uygula (ilk perdeye göre; arızalar korunur) */
export function pitchDragApply(doc, snap, steps) {
  const byId = new Map(doc.symbols.map(s => [s.id, s]));
  for (const r of snap) {
    const s = byId.get(r.id);
    if (!s) continue;
    if (r.g != null) { if (s.graces && s.graces[r.g]) s.graces[r.g].p = r.p + steps; }
    else if (s.heads[r.i]) s.heads[r.i].p = r.p + steps;
  }
  return doc;
}
/** Dikey sürüklemeden basamak: yarım aralık (0,5) = bir basamak, yukarı artı */
export const dragSteps = dy => Math.round(-dy / 0.5) || 0;

// ---------- kromatik transpoze: AEU komayla (oktav 53 koma), Batı yarım sesle (oktav 12) ----------
const AEU_BASE = [0, 9, 18, 22, 31, 40, 49];           // Do Re Mi Fa Sol La Si (koma)
const WEST_BASE = [0, 2, 4, 5, 7, 9, 11];              // yarım ses
const AEU_BY_KOMA = { '-8': 'b8', '-5': 'flat', '-4': 'b4', '-1': 'b1', '0': 'natural', '1': 'd1', '4': 'sharp', '5': 'd5', '8': 'd8' };
const WEST_BY_STEP = { '-1': 'flat', '0': 'natural', '1': 'sharp' };
const norm = a => a || 'natural';

function unitOf(acc, system) {
  const a = ACCS[norm(acc)];
  if (!a) return 0;
  return system === 'west' ? Math.round(a.west / 100) : a.koma;
}

/** Sesin konumu (koma ya da yarım ses) */
export function pitchUnits(d, acc, system) {
  const west = system === 'west';
  const oct = west ? 12 : 53, base = west ? WEST_BASE : AEU_BASE;
  return octaveOf(d) * oct + base[letterOf(d)] + unitOf(acc, system);
}

/**
 * Konumu en sade yazımla perdeye çevir: arızası en küçük olan harf; eşitlikte çıkışta diyez, inişte bemol.
 * Döndürür: { d, acc }
 */
export function spell(units, system, dir = 1) {
  const west = system === 'west';
  const oct = west ? 12 : 53, base = west ? WEST_BASE : AEU_BASE, table = west ? WEST_BY_STEP : AEU_BY_KOMA;
  const o = Math.floor(units / oct);
  let best = null;
  for (let oo = o - 1; oo <= o + 1; oo++) for (let l = 0; l < 7; l++) {
    const k = units - (oo * oct + base[l]);
    const acc = table[String(k)];
    if (!acc) continue;
    const score = Math.abs(k) * 10 + (k !== 0 && Math.sign(k) !== Math.sign(dir) ? 1 : 0);
    if (!best || score < best.score) best = { d: oo * 7 + l, acc, score };
  }
  return { d: best.d, acc: best.acc };
}

/**
 * Kromatik transpoze: AEU'da n koma (9 = tanini), Batı'da n yarım ses.
 * Seçili seslerin yeni perdesi en sade yazımla bulunur; arıza yalnız donanımdan ve ölçüdeki önceki
 * arızalardan farklıysa yazılır. Seçili olmayan notaların sesi korunur (gerekirse arıza eklenir).
 */
export function transposeChromatic(doc, ids, n) {
  const system = doc.system || 'aeu';
  const set = new Set(ids);
  const events = buildEvents(doc);
  // her sesin istenen (duyulan) perdesi: seçililer kaydırılır, diğerleri olduğu gibi
  const want = new Map(); // head/grace nesnesi → { d, acc }
  for (const ev of events) {
    if (ev.kind !== 'note') continue;
    const s0 = ev.syms[0];
    if (ev.graces) ev.graces.forEach((g, i) => {
      const obj = s0.graces[i];
      want.set(obj, set.has(s0.id) ? spell(pitchUnits(g.d, g.acc, system) + n, system, n) : { d: g.d, acc: norm(g.acc) });
    });
    let k = 0;
    for (const sym of ev.syms) for (const h of sym.heads) {
      const pe = ev.pitches[k++];
      if (!pe) continue;
      want.set(h, set.has(sym.id) ? spell(pitchUnits(pe.d, pe.acc, system) + n, system, n) : { d: pe.d, acc: norm(pe.acc), keep: true, tieCont: pe.tieCont });
    }
  }
  respell(doc, want, set);
  return doc;
}


/** Yazımı yeniden kur (buildEvents'teki arıza kurallarıyla aynı sırada): want: baş → { d, acc }; set: yeniden yazılacak notalar */
function respell(doc, want, set) {
  let keyMap = {}, keyRaw = null, measureAcc = {}, lastStaff = -1, clef = 'treble';
  for (const s of ordered(doc)) {
    if (s.staff !== lastStaff) { measureAcc = {}; lastStaff = s.staff; clef = (doc.staves[s.staff] || { clef: 'treble' }).clef || 'treble'; if (keyRaw) keyMap = keyMapOf(keyRaw.sym, keyRaw.clef); }
    if (s.type === 'clef') { clef = s.clef; continue; }
    if (s.type === 'bar') { measureAcc = {}; continue; }
    if (s.type === 'keysig') { keyRaw = { sym: s, clef }; keyMap = keyMapOf(s, clef); measureAcc = {}; continue; }
    if (s.type !== 'note') continue;
    const ctx = d => norm(measureAcc[d] !== undefined ? measureAcc[d] : keyMap[letterOf(d)]);
    const write = (obj, w, selected) => {
      if (!w) return;
      if (selected) {
        obj.p = w.d - diatonic(clef, 0);
        obj.acc = ctx(w.d) === w.acc ? null : w.acc;
      } else if (!obj.acc && !w.tieCont && ctx(w.d) !== w.acc) obj.acc = w.acc; // komşu değişikliği sesini bozmasın
      if (obj.acc) measureAcc[w.d] = obj.acc;
    };
    const sel = set.has(s.id);
    for (const g of s.graces || []) write(g, want.get(g), sel);
    for (const h of s.heads) write(h, want.get(h), sel);
  }
}

// ---------- eseri donanımıyla göçürme ----------
const tableOf = system => system === 'west' ? WEST_BY_STEP : AEU_BY_KOMA;
const octOf = system => system === 'west' ? 12 : 53;
const baseOf = system => system === 'west' ? WEST_BASE : AEU_BASE;

/** İki perde arasındaki aralık: { k: basamak, n: koma / yarım ses } (from, to: { d, acc }) */
export function intervalOf(from, to, system) {
  return { k: to.d - from.d, n: pitchUnits(to.d, to.acc, system) - pitchUnits(from.d, from.acc, system) };
}
/** Perdeyi k basamak, n birim kaydır; harf k basamak gider, arıza yazılamıyorsa en sade yazım (exact: false) */
export function shiftPitch(p, k, n, system) {
  const u = pitchUnits(p.d, p.acc, system) + n, d = p.d + k;
  const acc = tableOf(system)[String(u - pitchUnits(d, null, system))];
  if (acc) return { d, acc, exact: true };
  return { ...spell(u, system, n), exact: false };
}
/** Donanım haritasını (harf → arıza) aralıkla göçür; yazılamayan arıza düşer (lost sayılır) */
export function shiftKeyMap(map, k, n, system) {
  const out = {}, oct = octOf(system), base = baseOf(system);
  let lost = 0;
  for (let l = 0; l < 7; l++) {
    const a = map[l] && map[l] !== 'natural' ? map[l] : null;
    const l2 = ((l + k) % 7 + 7) % 7;
    let diff = (base[l] + unitOf(a, system) + n - base[l2]) % oct;
    if (diff > oct / 2) diff -= oct;
    if (diff <= -oct / 2) diff += oct;
    if (!diff) continue;
    const acc = tableOf(system)[String(diff)];
    if (acc) out[l2] = acc; else lost++;
  }
  return { map: out, lost };
}

/**
 * Bütün eseri k basamak / n birim göçür: satır başı donanımları ve satır ortası donanım değişiklikleri de aynı
 * aralıkla yeniden yazılır, notalar yeni donanıma göre (gereken arızalarla) yazılır.
 * musicStartOf(doc, staff): satırın nota alanı başı (donanım genişleyince notalar kaydırılır).
 * Döndürür: { inexact } (tam yazılamayıp en sade yazıma düşen ses / donanım arızası sayısı)
 */
export function transposeWithKey(doc, k, n, musicStartOf) {
  const system = doc.system || 'aeu';
  const events = buildEvents(doc);
  const want = new Map(), set = new Set();
  let inexact = 0;
  const go = p => { const r = shiftPitch({ d: p.d, acc: norm(p.acc) }, k, n, system); if (!r.exact) inexact++; return { d: r.d, acc: r.acc }; };
  for (const ev of events) {
    if (ev.kind !== 'note') continue;
    const s0 = ev.syms[0];
    if (ev.graces) ev.graces.forEach((g, i) => want.set(s0.graces[i], go(g)));
    let j = 0;
    for (const sym of ev.syms) { set.add(sym.id); for (const h of sym.heads) { const pe = ev.pitches[j++]; if (pe) want.set(h, go(pe)); } }
  }
  const starts = doc.staves.map((_, si) => musicStartOf(doc, si));
  // donanımlar: sırayla; satır ortası değişiklikte kalkan arızalar için natürel
  let prevNew = {};
  const keys = doc.symbols.filter(s => s.type === 'keysig').sort((a, b) => a.staff - b.staff || a.x - b.x);
  for (const ks of keys) {
    const clef = clefAt(doc, ks.staff, ks.x);
    const r = shiftKeyMap(keyMapOf(ks, clef), k, n, system);
    inexact += r.lost;
    const header = isHeaderKeysig(ks);
    const naturals = header ? [] : Object.keys(prevNew).filter(l => !r.map[l]).map(l => ({ p: keyPos(Number(l), 'natural', clef, isFlatAcc(prevNew[l])), acc: 'natural' }));
    const accs = [...naturals, ...keyAccsFromMap(r.map, clef)];
    if (!header) shiftRow(doc, ks.staff, ks.x + 0.01, keyWidth(accs) - keyWidth(ks.accs));
    ks.accs = accs;
    prevNew = r.map;
  }
  // satır başı donanımı genişleyip daraldıysa notalar da kayar
  doc.staves.forEach((_, si) => { const d = musicStartOf(doc, si) - starts[si]; if (Math.abs(d) > 1e-6) shiftRow(doc, si, starts[si] - 0.01, d); });
  respell(doc, want, set);
  return { inexact };
}

// ---------- ölçü seçimi, ölçü ekleme ve kaldırma (tek porte düzeni) ----------
/** Satırdaki ölçü çizgilerinin yerleri (soldan sağa) */
function barXs(doc, staff) {
  return doc.symbols.filter(s => s.type === 'bar' && s.staff === staff).map(b => b.x).sort((a, b) => a - b);
}
/** x'in düştüğü ölçünün sırası (0'dan; ölçü çizgisinin üstü sağdaki ölçüye sayılmaz) */
export function measureIndexAt(doc, staff, x) {
  return barXs(doc, staff).filter(b => b < x - 1e-6).length;
}
/** i'inci ölçünün sınırları: x0 (başındaki çizgi ya da nota alanı başı), x1 (sonundaki çizgi; açık son ölçüde Infinity) */
export function measureBounds(doc, staff, i, start) {
  const bars = barXs(doc, staff);
  return { x0: i === 0 ? start : bars[i - 1] != null ? bars[i - 1] : Infinity, x1: bars[i] != null ? bars[i] : Infinity };
}
/** Satırdaki ölçü sayısı (son çizgiden sonra yazılmış bir şey varsa açık son ölçü de sayılır) */
export function measureCount(doc, staff) {
  const bars = barXs(doc, staff);
  const last = bars.length ? bars[bars.length - 1] : -Infinity;
  const tail = doc.symbols.some(s => s.staff === staff && s.type !== 'slur' && typeof s.x === 'number' && s.x > last + 1e-6 && !isHeaderKeysig(s) && (s.type === 'note' || s.type === 'rest'));
  return bars.length + (tail || !bars.length ? 1 : 0);
}
/**
 * Ölçü aralığındaki semboller (i0..i1 dahil): içerik ve son ölçünün kapanış çizgisi.
 * Satır başı donanımı ve ilk ölçü işareti alınmaz.
 */
export function measureRangeIds(doc, staff, i0, i1, start) {
  const a = measureBounds(doc, staff, Math.min(i0, i1), start), b = measureBounds(doc, staff, Math.max(i0, i1), start);
  const ids = doc.symbols.filter(s => s.staff === staff && s.type !== 'slur' && typeof s.x === 'number' && !isHeaderKeysig(s)
    && !(s.type === 'timesig' && s.x < start) && s.x > a.x0 + 1e-6 && s.x <= b.x1 + 1e-6).map(s => s.id);
  return expandSelection(doc, ids);
}
/**
 * Ölçü aralığının bir unsura kadar olan kısmı. cut = { x, side }:
 *   side 'end'   → aralık x'teki unsurla (dahil; akorun öbür simgeleri de) biter
 *   side 'start' → aralık x'teki unsurla başlar
 * cut yoksa measureRangeIds ile aynı.
 */
export function measureRangeCut(doc, staff, i0, i1, start, cut) {
  const ids = measureRangeIds(doc, staff, i0, i1, start);
  if (!cut) return ids;
  const keep = s => typeof s.x !== 'number' || (cut.side === 'end' ? s.x <= cut.x + 0.4 : s.x >= cut.x - 0.4);
  return expandSelection(doc, doc.symbols.filter(s => ids.has(s.id) && s.type !== 'slur' && keep(s)).map(s => s.id));
}
/**
 * i'inci ölçünün önüne n boş ölçü ekle: sonrası n·w sağa kayar, araya elle çizilmiş sayılan tek çizgiler girer.
 * Döndürür: eklenen çizgilerin kimlikleri.
 */
export function insertMeasures(doc, staff, i, n, w, start, newId) {
  const { x0 } = measureBounds(doc, staff, i, start);
  if (!isFinite(x0) || n < 1) return [];
  // başındaki otomatik çizgi sabitlenir: boş ölçü otomatik çizgilerle birleşmesin
  for (const s of doc.symbols) if (s.type === 'bar' && s.staff === staff && Math.abs(s.x - x0) < 1e-6) delete s.auto;
  shiftRow(doc, staff, x0 + 0.02, n * w);
  const ids = [];
  for (let k = 1; k <= n; k++) {
    const bar = { id: newId(), type: 'bar', staff, x: x0 + k * w, kind: 'single' };
    doc.symbols.push(bar); ids.push(bar.id);
  }
  return ids;
}
/** i0..i1 ölçülerini (içerik ve kapanış çizgisiyle) kaldır; sonrası sola kayar. Döndürür: silinen sembol sayısı */
export function removeMeasures(doc, staff, i0, i1, start) {
  const lo = Math.min(i0, i1), hi = Math.max(i0, i1);
  const a = measureBounds(doc, staff, lo, start), b = measureBounds(doc, staff, hi, start);
  if (!isFinite(a.x0)) return 0;
  const ids = measureRangeIds(doc, staff, lo, hi, start);
  deleteSymbols(doc, [...ids]);
  if (isFinite(b.x1)) shiftRow(doc, staff, b.x1 + 0.02, -(b.x1 - a.x0));
  return ids.size;
}

/** Sembolü (yazısı, çatal ucu ve mürekkebiyle) d kadar kaydır */
const r3 = v => Math.round(v * 1000) / 1000;
function shiftSym(s, d) {
  s.x = r3(s.x + d);
  if (s.endX != null) s.endX = r3(s.endX + d);
  if (s.ink) s.ink = s.ink.map(st => st.map(([px, py]) => [px + d, py]));
}
/** x0..x1 aralığındaki ölçü çizgilerini sabitle (otomatik çizgiler taşınan ölçülerle karışmasın) */
function pinBars(doc, staff, x0, x1) {
  for (const s of doc.symbols) if (s.type === 'bar' && s.staff === staff && s.x >= x0 - 1e-6 && s.x <= x1 + 1e-6) delete s.auto;
}

/**
 * i0..i1 ölçülerini hemen arkalarına n kez tekrarla (kopyalar art arda; sonrası sağa kayar).
 * Döndürür: eklenen sembollerin kimlikleri (son ölçü kapalı değilse boş).
 */
export function repeatMeasures(doc, staff, i0, i1, n, start) {
  const lo = Math.min(i0, i1), hi = Math.max(i0, i1);
  const bars = barXs(doc, staff);
  if (n < 1 || hi >= bars.length) return [];
  const x0 = lo === 0 ? start : bars[lo - 1], x1 = bars[hi], W = x1 - x0;
  const ids = measureRangeIds(doc, staff, lo, hi, start);
  const src = doc.symbols.filter(s => ids.has(s.id));
  pinBars(doc, staff, x0, x1);
  shiftRow(doc, staff, x1 + 0.02, n * W);
  const closing = src.find(s => s.type === 'bar' && Math.abs(s.x - x1) < 1e-6);
  const isFinal = !!closing && closing.kind === 'final';
  const fresh = p => p + (doc.nextId++);
  const added = [];
  for (let k = 1; k <= n; k++) {
    const idMap = new Map(), groups = new Map();
    const group = (kind, g) => { const key = kind + ':' + g; if (!groups.has(key)) groups.set(key, fresh(kind === 'beam' ? 'b' : 't')); return groups.get(key); };
    const copies = src.map(o => {
      const c = clean(o);
      c.id = fresh('s'); idMap.set(o.id, c.id);
      if (isPlaced(c)) { c.x = r3(c.x + k * W); if (c.endX != null) c.endX = r3(c.endX + k * W); }
      if (c.beam) c.beam = group('beam', c.beam);
      if (c.tuplet) c.tuplet = group('tuplet', c.tuplet);
      return c;
    });
    for (const c of copies) if (c.type === 'slur') { c.from = idMap.get(c.from); c.to = idMap.get(c.to); }
    doc.symbols.push(...copies);
    added.push(...copies.map(c => c.id));
    // bitiş çizgisi yalnız en sondaki kopyada kalır
    if (isFinal) { const cb = copies.find(c => c.id === idMap.get(closing.id)); cb.kind = k === n ? 'final' : 'single'; }
  }
  if (isFinal) closing.kind = 'single';
  return added;
}

/** Bitiş çizgisi eserin sonunda kalsın: sondaki ölçü yer değiştirdiyse çizgi türleri takas edilir */
function keepFinal(oldEnd, newEnd) {
  if (!oldEnd || !newEnd || oldEnd === newEnd || oldEnd.kind !== 'final') return;
  oldEnd.kind = newEnd.kind === 'final' ? 'single' : newEnd.kind;
  newEnd.kind = 'final';
}

/**
 * Bırakma yeri: x'e en yakın ölçü sınırı (0 = ilk ölçünün önü, k = k'ıncı kapanış çizgisinin ardı).
 * Açık son ölçünün sonu sınır sayılmaz.
 */
export function measureGapAt(doc, staff, x, start) {
  const xs = [start, ...barXs(doc, staff)];
  let best = 0;
  xs.forEach((v, i) => { if (Math.abs(v - x) < Math.abs(xs[best] - x)) best = i; });
  return best;
}

/**
 * i0..i1 ölçülerini (içerik ve kapanış çizgisiyle) gap sınırına taşı; aradaki ölçüler yer değiştirir.
 * gap: taşımadan önceki sıraya göre sınır (measureGapAt). Döndürür: taşınan ölçülerin yeni { a, b } aralığı
 * ya da null (yer değişmiyorsa ya da son ölçü kapalı değilse).
 */
export function moveMeasures(doc, staff, i0, i1, gap, start) {
  const lo = Math.min(i0, i1), hi = Math.max(i0, i1), n = hi - lo + 1;
  const bars = barXs(doc, staff);
  if (gap >= lo && gap <= hi + 1) return null;
  if (hi >= bars.length || gap > bars.length) return null; // açık (çizgisiz) son ölçü taşınmaz
  const x0 = lo === 0 ? start : bars[lo - 1], x1 = bars[hi], W = x1 - x0;
  const xt = gap === 0 ? start : bars[gap - 1];
  const moving = measureRangeIds(doc, staff, lo, hi, start);
  const lastBar = () => doc.symbols.filter(s => s.type === 'bar' && s.staff === staff).reduce((m, s) => !m || s.x > m.x ? s : m, null);
  const endBar = lastBar();
  const inRange = (s, a, b) => s.staff === staff && s.type !== 'slur' && typeof s.x === 'number' && !isHeaderKeysig(s)
    && !(s.type === 'timesig' && s.x < start) && s.x > a + 1e-6 && s.x <= b + 1e-6;
  pinBars(doc, staff, Math.min(x0, xt), Math.max(x1, xt));
  if (gap > hi) {
    // sağa: aradakiler W sola, seçim aradakilerin genişliği kadar sağa
    const others = doc.symbols.filter(s => !moving.has(s.id) && inRange(s, x1, xt));
    for (const s of doc.symbols) if (moving.has(s.id) && s.type !== 'slur') shiftSym(s, xt - x1);
    for (const s of others) shiftSym(s, -W);
    keepFinal(endBar, lastBar());
    return { a: gap - n, b: gap - 1 };
  }
  const others = doc.symbols.filter(s => !moving.has(s.id) && inRange(s, xt, x0));
  for (const s of doc.symbols) if (moving.has(s.id) && s.type !== 'slur') shiftSym(s, xt - x0);
  for (const s of others) shiftSym(s, W);
  keepFinal(endBar, lastBar());
  return { a: gap, b: gap + n - 1 };
}

// ---------- satır ortasında anahtar ve donanım değişikliği ----------
// Değişiklik bir ölçü çizgisinin hemen ardına konur: önce anahtar, sonra donanım.
const CLEF_W = 2.2;  // satır ortası anahtarın kapladığı yer
const NO_TIME = new Set(['slur', 'volta', 'nav']);

/** Satırda x'ten (dahil) sonraki sembolleri d kadar sağa kaydır */
function shiftRow(doc, staff, x, d) {
  if (Math.abs(d) < 1e-9) return;
  for (const s of doc.symbols) {
    // içinden geçilen çatal uzar/kısalır (ucu yazıldığı notada kalır)
    if (SPANS.has(s.type) && s.staff === staff && s.x < x - 0.01 && (s.endX != null ? s.endX : s.x + 6) >= x - 0.01) { s.endX = Math.max(s.x + 1, (s.endX != null ? s.endX : s.x + 6) + d); continue; }
    if (s.staff !== staff || isHeaderKeysig(s) || s.type === 'slur' || s.x < x - 0.01) continue;
    s.x += d;
    if (s.endX != null) s.endX += d;
    if (s.ink) s.ink = s.ink.map(st => st.map(([px, py]) => [px + d, py]));
  }
}

/** Yazılmakta olan ölçüye yer aç: verilen satırlarda x'ten (dahil) sonraki her şeyi d kadar sağa kaydır
 *  (StaffPad'deki gibi; tanımadan sonra satır yeniden dizilince fazla yer kendiliğinden kapanır) */
export function widenAt(doc, staves, x, d) {
  for (const si of staves) shiftRow(doc, si, x, d);
}

/** Ölçü çizgisinin ardından ilk notaya kadar gelen anahtar / donanım değişiklikleri */
export function changesAfter(doc, bar) {
  const row = doc.symbols.filter(s => s.staff === bar.staff && s.x > bar.x && !NO_TIME.has(s.type)).sort((a, b) => a.x - b.x);
  const out = { clef: null, keysig: null };
  for (const s of row) {
    if (s.type === 'clef' && !out.clef && !out.keysig) out.clef = s;
    else if (s.type === 'keysig' && !out.keysig) out.keysig = s;
    else if (s.type !== 'timesig') break;
  }
  return out;
}

/** Anahtar değişince seslerin değişmemesi için x0'dan sonraki (bir sonraki anahtara kadar) perde yerlerini taşı */
function repitch(doc, staff, x0, from, to) {
  const d = clefShift(from, to);
  if (!d) return;
  const end = Math.min(Infinity, ...doc.symbols.filter(s => s.type === 'clef' && s.staff === staff && s.x > x0 + 1e-6).map(s => s.x));
  for (const s of doc.symbols) {
    if (s.staff !== staff || s.x <= x0 + 1e-6 || s.x >= end) continue;
    if (s.type === 'note') {
      for (const h of s.heads) h.p += d;
      for (const g of s.graces || []) g.p += d;
    } else if (s.type === 'keysig' && !isHeaderKeysig(s)) s.accs = moveKeyAccs(s.accs, from, to);
  }
}

/** Satır ortasındaki anahtarı kaldır: ardındaki notalar sesini koruyarak önceki anahtara göre yazılır */
export function removeClef(doc, sym) {
  const prev = clefAt(doc, sym.staff, sym.x - 1e-3);
  repitch(doc, sym.staff, sym.x, sym.clef, prev);
  doc.symbols = doc.symbols.filter(s => s !== sym);
  return doc;
}

/**
 * Ölçü çizgisinden sonra anahtarı değiştir (Sol ↔ Fa); orada zaten bir değişiklik varsa kaldırır.
 * Notaların sesi korunur. Döndürür: eklenen anahtar sembolü ya da null.
 */
export function toggleClefAfterBar(doc, bar, newId) {
  const { clef: ex } = changesAfter(doc, bar);
  if (ex) { removeClef(doc, ex); return null; }
  const cur = clefAt(doc, bar.staff, bar.x);
  const to = cur === 'bass' ? 'treble' : 'bass';
  const x = bar.x + 0.7;
  shiftRow(doc, bar.staff, x, CLEF_W);
  const sym = { id: newId(), type: 'clef', staff: bar.staff, x, clef: to };
  doc.symbols.push(sym);
  repitch(doc, bar.staff, x, cur, to);
  return sym;
}

const keyWidth = accs => accs.reduce((a, it) => a + (ACCS[it.acc] || { w: 1 }).w + 0.15, 0) + 0.8;

/** x noktasından hemen önce geçerli donanım (harf → arıza) */
export function keyMapBefore(doc, staff, x) {
  const ks = keysigAt(doc, staff, x - 1e-3);
  const map = ks ? keyMapOf(ks, clefAt(doc, ks.staff, ks.x)) : {};
  for (const k of Object.keys(map)) if (map[k] === 'natural') delete map[k];
  return map;
}

/**
 * Ölçü çizgisinden sonra donanımı değiştir. map: harf (0=Do … 6=Si) → arıza.
 * Kalkan arızalar için natürel yazılır. Önceki donanımla aynıysa değişiklik kaldırılır.
 * Döndürür: donanım sembolü ya da null.
 */
export function setKeyAfterBar(doc, bar, map, newId) {
  const { clef: c, keysig: ex } = changesAfter(doc, bar);
  const at = ex ? ex.x : c ? c.x + CLEF_W - 0.2 : bar.x + 0.7;
  const clef = clefAt(doc, bar.staff, at);
  const prev = keyMapBefore(doc, bar.staff, at);
  const want = {};
  for (const [k, v] of Object.entries(map)) if (v && v !== 'natural') want[k] = v;
  const same = Object.keys(want).length === Object.keys(prev).length && Object.keys(want).every(k => prev[k] === want[k]);
  if (same) {
    if (ex) doc.symbols = doc.symbols.filter(s => s !== ex);
    return null;
  }
  const naturals = Object.keys(prev).filter(k => !want[k]).map(k => ({ p: keyPos(Number(k), 'natural', clef, isFlatAcc(prev[k])), acc: 'natural' }));
  const accs = [...naturals, ...keyAccsFromMap(want, clef)];
  if (ex) {
    shiftRow(doc, bar.staff, ex.x + 0.01, keyWidth(accs) - keyWidth(ex.accs));
    ex.accs = accs;
    return ex;
  }
  shiftRow(doc, bar.staff, at, keyWidth(accs));
  const sym = { id: newId(), type: 'keysig', staff: bar.staff, x: at, accs };
  doc.symbols.push(sym);
  return sym;
}

/**
 * Ölçü çizgisinden sonra ölçü işaretini değiştir (anahtar/donanım değişikliğinin ardına konur).
 * t: { num, den, total }. Orada zaten bir ölçü işareti varsa güncellenir. Döndürür: ölçü işareti sembolü.
 */
export function setTimeAfterBar(doc, bar, t, newId) {
  const { clef, keysig } = changesAfter(doc, bar);
  const ex = doc.symbols.filter(s => s.staff === bar.staff && s.type === 'timesig' && s.x > bar.x)
    .sort((a, b) => a.x - b.x).find(s => !doc.symbols.some(o => o.staff === bar.staff && (o.type === 'note' || o.type === 'rest' || o.type === 'bar') && o.x > bar.x && o.x < s.x));
  const w = o => 2.6 + tsExtra(o);
  const fresh = { num: t.num, den: t.den, total: t.total || null };
  if (ex) {
    shiftRow(doc, bar.staff, ex.x + 0.01, w(fresh) - w(ex));
    ex.num = t.num; ex.den = t.den;
    if (t.total) ex.total = t.total; else delete ex.total;
    return ex;
  }
  const after = keysig ? keysig : clef;
  const x0 = after ? after.x + (after === clef ? CLEF_W - 0.2 : keyWidth(after.accs)) : bar.x + 0.7;
  const x = x0 + 0.2 + (t.total ? tsExtra({ total: t.total }) / 2 : 0);
  shiftRow(doc, bar.staff, x0, w(fresh));
  const sym = { id: newId(), type: 'timesig', staff: bar.staff, x, num: t.num, den: t.den };
  if (t.total) sym.total = t.total;
  doc.symbols.push(sym);
  return sym;
}

/**
 * Ölçü ortasında anahtar değişikliği: seçili nota/susun hemen önüne anahtar koyar (Sol ↔ Fa);
 * orada zaten bir anahtar varsa kaldırır. Notaların sesi korunur. Döndürür: eklenen anahtar ya da null.
 */
export function toggleClefBeforeNote(doc, note, newId) {
  const ex = clefBeforeNote(doc, note);
  if (ex) { removeClef(doc, ex); return null; }
  const cur = clefAt(doc, note.staff, note.x - 0.31);
  const to = cur === 'bass' ? 'treble' : 'bass';
  const x = note.x - 0.3;
  shiftRow(doc, note.staff, x, CLEF_W);
  const sym = { id: newId(), type: 'clef', staff: note.staff, x, clef: to };
  doc.symbols.push(sym);
  repitch(doc, note.staff, x, cur, to);
  return sym;
}

/** Notanın hemen önündeki (araya nota, sus ya da çizgi girmemiş) anahtar değişikliği */
export function clefBeforeNote(doc, note) {
  const row = doc.symbols.filter(s => s.staff === note.staff && s.x < note.x - 1e-6 && !NO_TIME.has(s.type)).sort((a, b) => b.x - a.x);
  for (const s of row) {
    if (s.type === 'clef') return s;
    if (s.type === 'keysig' || s.type === 'timesig') continue;
    return null;
  }
  return null;
}
