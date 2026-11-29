// Usûller — kaynak: Fahrettin Yarkın, "Türk Müziğinde Usuller" (Pan, 2017), Ⓐ ana usûl porteleri (s. 18–26).
// Darp süreleri: "4" = dörtlük, "8" = sekizlik, "4." = noktalı dörtlük. Toplamlar ölçüyle doğrulanmıştır.
// Bu modül isteğe bağlıdır: çalarken ezginin altında kudüm darpları üretir.

const TABLE = [
  ['Nîm Sofyan', '2/8', 'düm:8 tek:8'], ['Nîm Sofyan', '2/4', 'düm:4 tek:4'], ['Nîm Sofyan', '2/2', 'düm:2 tek:2'],
  ['Semâî', '3/8', 'düm:8 tek:8 tek:8'], ['Semâî', '3/4', 'düm:4 tek:4 tek:4'], ['Semâî', '3/2', 'düm:2 tek:2 tek:2'],
  ['Sofyan', '4/8', 'düm:4 te:8 ke:8'], ['Sofyan', '4/4', 'düm:2 tek:4 kâ:4'],
  ['Türk Aksağı', '5/8', 'düm:4 tek:4 tek:8'], ['Türk Aksağı', '5/4', 'düm:2 tek:2 tek:4'],
  ['Zafer', '5/8', 'düm:8 tek:4 düm:8 tek:8'],
  ['Yürük Semâî', '6/8', 'düm:8 tek:8 tek:8 düm:8 tek:4'], ['Sengin Semâî', '6/4', 'düm:4 tek:4 tek:4 düm:4 tek:2'],
  ['Darp', '6/4', 'düm:2 tek:2 tek:2'],
  ['Devr-i Hindî', '7/8', 'düm:8 tek:8 tek:8 düm:4 tek:4'], ['Devr-i Hindî', '7/4', 'düm:4 tek:4 tek:4 düm:2 tek:2'],
  ['Devr-i Turan', '7/16', 'düm:8 tek:8 tek:8.'], ['Devr-i Turan', '7/8', 'düm:4 tek:4 tek:4.'],
  ['Düyek', '8/8', 'düm:8 tek:4 tek:8 düm:4 tek:4'], ['Ağır Düyek', '8/4', 'düm:4 tek:2 tek:4 düm:2 tek:2'],
  ['Müsemmen', '8/8', 'düm:4. tek:4 tek:4.'],
  ['Aksak', '9/8', 'düm:4 te:8 ke:8 düm:4 tek:4 tek:8'], ['Ağır Aksak', '9/4', 'düm:2 te:4 ke:4 düm:2 tek:2 tek:4'],
  ['Evfer', '9/8', 'düm:4 te:8 ke:8 düm:4 tek:8 tek:4'], ['Ağır Evfer', '9/4', 'düm:2 te:4 ke:4 düm:2 tek:4 tek:2'],
  ['Raks Aksağı', '9/8', 'düm:4 tek:4. düm:4 tek:4'],
  ['Oynak', '9/8', 'düm:8 tek:8 tek:8 düm:4 tek:4 tek:4'],
  ['Aksak Semâî', '10/8', 'düm:4 te:8 kâ:4 düm:4 tek:8 tek:4'], ['Ağır Aksak Semâî', '10/4', 'düm:2 te:4 kâ:2 düm:2 tek:4 tek:2'],
];

function parse(darps) {
  return darps.split(' ').map(tok => {
    const [name, d] = tok.split(':');
    const dotted = d.endsWith('.');
    const beats = (4 / parseInt(d, 10)) * (dotted ? 1.5 : 1); // dörtlük = 1 vuruş
    return { name, beats };
  });
}

export const USULS = TABLE.map(([name, ts, darps]) => {
  const [num, den] = ts.split('/').map(Number);
  return { name, num, den, darps: parse(darps), beats: num * 4 / den };
});

/** Bu ölçü için usûl seçenekleri (ilk sıradaki varsayılandır) */
export function candidatesFor(num, den) {
  return USULS.filter(u => u.num === num && u.den === den);
}

/** Ölçü sembolünün usûlü: seçilmişse o, 'none' ise yok, seçilmemişse varsayılan */
export function usulOf(timesig) {
  if (!timesig || !timesig.num || !timesig.den || timesig.usul === 'none') return null;
  const c = candidatesFor(timesig.num, timesig.den);
  return c.find(u => u.name === timesig.usul) || c[0] || null;
}

/**
 * Çalma sırasından (expandRepeats çıktısı) darp listesi üret.
 * Her ölçü çizgisinde ve her ölçü işaretinde usûl devri baştan başlar; ölçü çizgisi yoksa devir kesintisiz döner.
 * Döndürür: [{ time (vuruş), name, beats }]
 */
export function usulSchedule(events) {
  const out = [];
  const end = events.length ? Math.max(...events.map(e => e.time + e.beats)) : 0;
  let usul = null, segStart = 0;
  const flush = (from, to) => {
    if (!usul || to - from < 1e-6) return;
    let t = from;
    while (t < to - 1e-6) {
      for (const d of usul.darps) {
        if (t >= to - 1e-6) break;
        out.push({ time: t, name: d.name, beats: d.beats });
        t += d.beats;
      }
    }
  };
  for (const ev of events) {
    if (ev.kind === 'timesig' || ev.kind === 'bar') {
      flush(segStart, ev.time);
      segStart = ev.time;
      if (ev.kind === 'timesig') usul = usulOf(ev.syms[0]);
    }
  }
  flush(segStart, end);
  return out;
}
