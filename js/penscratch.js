// Kalem sesi (Görünüm → Kalem sesi): yazarken kalemin kâğıda sürtünme sesi, seçili dönem kâğıdına göre.
// Ses dosyası yok: Web Audio'da süzgeçten geçirilmiş gürültü ve seyrek tıkırtılarla üretilir. Şiddeti kalemin
// hızına ve basıncına göre değişir; kalem durunca ya da kalkınca kendiliğinden susar. Varsayılan kapalı.

/** Kalem türleri: süzgeç (Hz, Q), ton (ince ıslık), tıkırtı (kâğıt lifine takılma), parlaklık hızla ne kadar artar */
export const PENS = {
  kursun: { name: 'Kurşun kalem', f: 2600, q: 0.7, hp: 500, lp: 9000, grain: 0.10, grainRate: 50, tone: 0, gain: 0.55, bright: 0.35 },
  kaz: { name: 'Kaz tüyü kalem', f: 3600, q: 1.6, hp: 900, lp: 11000, grain: 0.75, grainRate: 140, tone: 0, gain: 0.85, bright: 0.5, up: 1.35 },
  celik: { name: 'Çelik uçlu dip kalem', f: 5600, q: 3.2, hp: 1800, lp: 12000, grain: 0.35, grainRate: 70, tone: 0.18, toneF: 6400, gain: 0.6, bright: 0.4, up: 1.25 },
  dolma: { name: 'Dolma kalem', f: 3000, q: 1.1, hp: 700, lp: 6500, grain: 0.04, grainRate: 30, tone: 0, gain: 0.32, bright: 0.25 },
  kamis: { name: 'Kamış kalem', f: 1900, q: 1.2, hp: 350, lp: 7000, grain: 0.9, grainRate: 180, tone: 0, gain: 0.9, bright: 0.45, up: 1.2 },
};

const BOOST = 1.8; // tablet hoparlöründe duyulsun diye genel kazanç

/** Dönem kâğıdı → kalem */
export const PAPER_PEN = { defter: 'kursun', ronesans: 'kaz', barok: 'kaz', klasik: 'celik', romantik: 'celik', cagdas: 'dolma', papirus: 'kamis' };
export const penFor = paperId => PAPER_PEN[paperId] || 'kursun';

/**
 * Hız (ekran px / ms) ve basınçtan 0–1 şiddet. Çok yavaş hareket neredeyse sessiz, hızlı çizgi doyar.
 * pressure: 0–1 (fare/parmakta tarayıcı 0.5 verir; 0 = bilinmiyor sayılır)
 */
export function scratchLevel(speed, pressure = 0.5) {
  if (!(speed > 0.02)) return 0;
  const v = Math.min(1, Math.pow((speed - 0.02) / 1.6, 0.6));
  const p = pressure > 0 ? pressure : 0.5;
  return Math.min(1, v * (0.45 + 1.1 * p));
}

// ---------- Web Audio ----------
const bufCache = new WeakMap();
function buffers(ctx) {
  let b = bufCache.get(ctx);
  if (b) return b;
  const n = ctx.sampleRate * 2;
  // pembeye yakın gürültü (kâğıt hışırtısı)
  const noise = ctx.createBuffer(1, n, ctx.sampleRate), d = noise.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0, seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296) * 2 - 1;
  for (let i = 0; i < n; i++) {
    const w = rnd();
    b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0526;
    d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2;
  }
  b = { noise, grains: new Map() };
  bufCache.set(ctx, b);
  return b;
}
/** Seyrek tıkırtılar: lifli kâğıtta ucun takılıp kurtulması (saniyede ~rate tane) */
function grainBuf(ctx, rate) {
  const b = buffers(ctx);
  if (b.grains.has(rate)) return b.grains.get(rate);
  const n = ctx.sampleRate * 2, buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
  let seed = 777 + rate;
  const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const count = Math.round(rate * 2), len = Math.round(ctx.sampleRate * 0.0025);
  for (let k = 0; k < count; k++) {
    const at = Math.floor(rnd() * (n - len)), amp = 0.3 + rnd() * 0.7, sign = rnd() < 0.5 ? -1 : 1;
    for (let j = 0; j < len; j++) d[at + j] += sign * amp * Math.exp(-j / (len / 5)) * (rnd() * 2 - 1 + (j < 3 ? 1 : 0));
  }
  b.grains.set(rate, buf);
  return buf;
}

let clipCurve = null;
function softClip() {
  if (clipCurve) return clipCurve;
  const n = 2048; clipCurve = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; clipCurve[i] = Math.tanh(x * 1.6) / Math.tanh(1.6) * 0.85; }
  return clipCurve;
}

/**
 * Canlı kalem sesi. getCtx: AudioContext veren işlev (uygulamanın ortak bağlamı).
 * Kullanım: down(e) → move(e)… → up(). setPen(id), setVolume(0–1).
 */
export function createPenScratch(getCtx) {
  let ctx = null, chain = null, penId = 'kursun', volume = 0.5, idle = null;
  let last = null, smooth = 0;

  function build() {
    ctx = getCtx();
    if (!ctx) return null;
    const P = PENS[penId];
    const now = ctx.currentTime;
    const out = ctx.createGain(); out.gain.value = 0;
    const vol = ctx.createGain(); vol.gain.value = volume * P.gain * BOOST;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = P.hp;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = P.f; bp.Q.value = P.q;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = P.lp;
    const src = ctx.createBufferSource(); src.buffer = buffers(ctx).noise; src.loop = true;
    const nmix = ctx.createGain(); nmix.gain.value = 1;
    src.connect(nmix).connect(hp);
    const srcs = [src];
    if (P.grain) {
      const g = ctx.createBufferSource(); g.buffer = grainBuf(ctx, P.grainRate); g.loop = true;
      g.loopStart = 0; g.playbackRate.value = 1;
      const gm = ctx.createGain(); gm.gain.value = P.grain * 1.6;
      g.connect(gm).connect(hp);
      srcs.push(g);
    }
    hp.connect(bp).connect(lp).connect(out);
    // ince ıslık (çelik uç): dar süzgeçten geçen gürültü
    if (P.tone) {
      const tf = ctx.createBiquadFilter(); tf.type = 'bandpass'; tf.frequency.value = P.toneF; tf.Q.value = 18;
      const tg = ctx.createGain(); tg.gain.value = P.tone * 6;
      nmix.connect(tf).connect(tg).connect(out);
      chain = { tf };
    }
    // yumuşak sınırlayıcı: tıkırtı tepeleri patlamasın (gecikmesiz, kompresörün aksine ileri bakmaz)
    const clip = ctx.createWaveShaper(); clip.curve = softClip(); clip.oversample = 'none';
    out.connect(vol).connect(clip).connect(ctx.destination);
    const off = Math.random() * 1.5;
    for (const s of srcs) s.start(now, off);
    chain = { ...(chain || {}), out, vol, bp, srcs, pen: penId };
    return chain;
  }
  function teardown() {
    if (!chain) return;
    const c = chain; chain = null;
    try { for (const s of c.srcs) s.stop(); } catch { /* zaten durmuş */ }
    try { c.vol.disconnect(); } catch { /* */ }
  }
  // boşta 3 sn kalınca kaynaklar durur (pil); yeni çizgide yeniden kurulur
  function armIdle() { clearTimeout(idle); idle = setTimeout(teardown, 3000); }

  function setLevel(level, dir) {
    if (!chain) return;
    const P = PENS[penId], t = ctx.currentTime, g = chain.out.gain;
    if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(t); else g.cancelScheduledValues(t);
    const lv = Math.min(1.2, level * (dir === 'up' && P.up ? P.up : 1));
    g.setTargetAtTime(lv, t, 0.006);
    // yeni olay gelmezse (kalem durdu) kısa sürede söner
    g.setTargetAtTime(0, t + 0.045, 0.025);
    const f = chain.bp.frequency;
    f.setTargetAtTime(P.f * (1 + P.bright * level), t, 0.02);
  }

  return {
    get pen() { return penId; },
    setPen(id) { if (!PENS[id] || id === penId) return; penId = id; teardown(); },
    setVolume(v) { volume = Math.max(0, Math.min(1, v)); if (chain) chain.vol.gain.value = volume * PENS[penId].gain * BOOST; },
    down(e) {
      clearTimeout(idle);
      if (!chain || chain.pen !== penId) { teardown(); if (!build()) return; }
      last = { x: e.clientX, y: e.clientY, t: e.timeStamp };
      smooth = 0;
    },
    move(e) {
      if (!chain || !last) return;
      const dt = Math.max(1, e.timeStamp - last.t), dx = e.clientX - last.x, dy = e.clientY - last.y;
      const sp = Math.hypot(dx, dy) / dt;
      if (dt < 4 && sp === 0) return;
      smooth = smooth * 0.5 + sp * 0.5;
      last = { x: e.clientX, y: e.clientY, t: e.timeStamp };
      // yukarı/sağa itilen çizgide uç kâğıda takılır (tüy, kamış, çelik): biraz daha cızırtılı
      const dir = dy < -Math.abs(dx) * 0.3 ? 'up' : 'down';
      setLevel(scratchLevel(smooth, e.pointerType === 'pen' ? e.pressure : 0.5), dir);
    },
    up() {
      last = null;
      if (chain) {
        const g = chain.out.gain, t = ctx.currentTime;
        if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(t); else g.cancelScheduledValues(t);
        g.setTargetAtTime(0, t, 0.012);
      }
      armIdle();
    },
    /** Görünüm'deki "Dinle" düğmesi: kısa bir karalama sesi */
    demo() {
      // dört kısa çizgi: aşağı-yukarı dalgalı, aralarda kalem kalkar
      const t0 = performance.now();
      let at = 0;
      for (let s = 0; s < 4; s++) {
        let x = 0, y = 0;
        const start = at;
        setTimeout(() => this.down({ clientX: 0, clientY: 0, timeStamp: t0 + start }), start);
        for (let i = 1; i <= 20; i++) {
          at += 16; x += 3 + 3 * Math.sin(i / 3); y += (s % 2 ? 1 : -1) * 6 * Math.cos(i / 2.2);
          const e = { clientX: x, clientY: y, timeStamp: t0 + at, pointerType: 'pen', pressure: 0.6 };
          setTimeout(() => this.move(e), at);
        }
        setTimeout(() => this.up(), at + 5);
        at += 160;
      }
    },
  };
}
