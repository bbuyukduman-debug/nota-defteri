// İlk açılış tanıtımı: üç kısa adım (yaz, seçip düzelt, çal); sonunda "Kendini tanıt" önerilir.
// Çizimler satır içi SVG'dir (internetsiz çalışır), renkleri temadan gelir (currentColor ve CSS değişkenleri).

const STAFF = y0 => [0, 1, 2, 3, 4].map(i => `<path d="M10 ${y0 + i * 10}H230" stroke="currentColor" stroke-opacity=".45" stroke-width="1.2"/>`).join('');

// el yazısı gibi titrek bir nota (dörtlük) ve onun dizilmiş hâli
const HAND = `<path d="M62 62c-6-1-11 3-10 8 1 5 8 6 13 2 5-4 4-10-3-10" fill="none" stroke="var(--accent)" stroke-width="2.6" stroke-linecap="round"/>
  <path d="M66 66c1-12 0-25 1-38" fill="none" stroke="var(--accent)" stroke-width="2.6" stroke-linecap="round"/>`;
const NOTE = (x, y, sel) => `<g ${sel ? 'fill="var(--select)" stroke="var(--select)"' : 'fill="currentColor" stroke="currentColor"'}>
  <ellipse cx="${x}" cy="${y}" rx="7" ry="5" transform="rotate(-20 ${x} ${y})" stroke="none"/>
  <path d="M${x + 6} ${y - 2}V${y - 34}" stroke-width="1.6" fill="none"/></g>`;

export const INTRO_STEPS = [
  {
    title: 'Kalemle yazın',
    text: 'Notayı kâğıda yazar gibi porteye yazın. Kalemi kaldırınca uygulama yazdığınızı tanır ve düzgün notaya çevirir. Arızalar, suslar, ölçü çizgileri ve AEU koma arızaları da yazılır.',
    art: `<svg viewBox="0 0 240 100" aria-hidden="true">${STAFF(30)}${HAND}
      <path d="M100 50h34m-8-6 8 6-8 6" fill="none" stroke="currentColor" stroke-opacity=".6" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      ${NOTE(170, 55, false)}</svg>`,
  },
  {
    title: 'Seçip düzeltin',
    text: 'Yanlış tanınan bir şey mi var? Üst çubuktan Seç\'i açıp sembole dokunun; alttaki şeritten süresini, arızasını, süslemesini değiştirin. Silgiyle üstünden geçmek de siler.',
    art: `<svg viewBox="0 0 240 100" aria-hidden="true">${STAFF(20)}${NOTE(80, 45, false)}${NOTE(120, 40, true)}${NOTE(160, 35, false)}
      <rect x="40" y="76" width="160" height="20" rx="10" fill="var(--chrome-2)"/>
      <rect x="44" y="79" width="40" height="14" rx="7" fill="var(--chrome)"/>
      <path d="M52 86h24M96 86h20M128 86h28M168 86h20" stroke="currentColor" stroke-opacity=".55" stroke-width="2" stroke-linecap="round"/></svg>`,
  },
  {
    title: 'Çalıp dinleyin',
    text: 'Çal düğmesi eseri makamın koma perdeleriyle seslendirir. Bir notayı seçip "Buradan çal" ile istediğiniz yerden başlatabilirsiniz. Eserleriniz bu cihazda saklanır; Defter\'den hepsine ulaşırsınız.',
    art: `<svg viewBox="0 0 240 100" aria-hidden="true">${STAFF(20)}${NOTE(60, 50, false)}${NOTE(95, 40, false)}${NOTE(130, 45, false)}
      <circle cx="190" cy="50" r="24" fill="var(--play-bg)"/><path d="M182 38v24l20-12z" fill="var(--play-fg)"/>
      <path d="M150 30c6 6 6 34 0 40" fill="none" stroke="var(--play-fg)" stroke-width="2" stroke-linecap="round" opacity=".7"/></svg>`,
  },
];
export const INTRO_KEY = 'nd.seenIntro';
