// Yeni eser ekranı: şablonun gerçek dizgiyle çizilmiş önizlemesi (partisyon sayfası gibi).
// Şablondan açılacak boş eser, birkaç boş ölçüyle partisyon dizgisinden (print.js buildScore) geçirilir:
// ilk sistemde partilerin tam adı, sonrakilerde kısaltması; anahtarlar, donanımlar, ayraçlar, ölçü susları.
// Az porteli şablonlarda sayfa dolana dek sistemler alt alta dizilir; kart oranına göre genişlik seçilir.

import { newDoc, migrate } from './model.js';
import { applyTemplate } from './scoretemplates.js';
import { buildScore } from './print.js';
import { renderSheet, SYS_H, STAFF_TOP } from './render.js';
import { staffRows } from './parts.js';

const f3 = n => String(Math.round(n * 1000) / 1000);
const esc = t => String(t).replace(/[<>&"]/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[c]));
const SYS_GAP = 3.2; // sistemler arası boşluk (aralık)
const PAD = 2.2;     // kâğıt kenar boşluğu (aralık)

/** Şablonun (null: boş eser) önizleme belgesi */
export function previewDoc(t) {
  const d = newDoc('scroll');
  if (t) applyTemplate(d, t);
  return migrate(d);
}

/**
 * Şablonun sayfa önizlemesi: { svg, w, h } (svg: <svg> öğesi, viewBox aralık biriminde).
 * aspect: kartın en/boy oranı; sayfa bu orana yakın olacak biçimde genişlik ve sistem sayısı seçilir.
 */
export function templatePreview(t, aspect = 1.4) {
  const d = previewDoc(t);
  const n = staffRows(d).staffAt.length;
  const sysH = (n - 1) * SYS_H + 4 + 6.5;               // bir sistemin yüksekliği (üst ve alt pay dahil)
  // genişlik: tek sistemin yüksekliği oranı belirler; az porteli şablonlar en az 54 aralık genişlikte
  const Wt = Math.max(80, Math.min(230, Math.round(sysH * aspect)));
  // ölçüler: satır başına ~4 ölçü; sistem sayısı sayfa oranını doldurana dek
  const perSys = Math.max(3, Math.round(Wt / 15));
  const want = Math.max(n === 1 ? 2 : 1, Math.min(6, Math.round((Wt / aspect + SYS_GAP) / (sysH + SYS_GAP))));
  const nBars = perSys * want;
  const mw = 12;
  let x = 9;
  for (let i = 0; i < nBars; i++) { x += mw; d.symbols.push({ id: 'pb' + i, type: 'bar', staff: 0, x, kind: i === nBars - 1 ? 'final' : 'single' }); }
  const systems = buildScore(d, Wt).slice(0, want);
  let body = '', y = 0, nameW = 0;
  for (const sy of systems) nameW = Math.max(nameW, sy.nameW);
  for (const sy of systems) {
    const res = renderSheet(sy.doc, Wt - sy.nameW, { showInk: false, openEnd: sy.openEnd });
    let g = res.svg + res.heads;
    for (const nm of sy.names) g += `<text class="pname" x="-0.9" y="${f3(nm.y)}" text-anchor="end">${esc(nm.text)}</text>`;
    body += `<g transform="translate(${f3(sy.nameW)} ${f3(y)})">${g}</g>`;
    y += staffRows(sy.doc).staffAt.length * SYS_H + SYS_GAP;
  }
  const h = y - SYS_GAP;
  const vw = Wt + PAD * 2, vh = h + PAD * 2;
  // büyük partisyonlar kartı genişliğince doldurur, alt kısmı kesilir (sayfanın üstü görünür)
  const fit = vw / vh < aspect * 0.9 ? 'slice' : 'meet';
  const svg = `<svg class="printsvg tplsvg" viewBox="${f3(-PAD)} ${f3(-PAD)} ${f3(vw)} ${f3(vh)}" preserveAspectRatio="xMidYMin ${fit}" aria-hidden="true">${body}</svg>`;
  return { svg, w: vw, h: vh, staves: n, systems: systems.length };
}

/** Kartın alt yazısı: parti/porte sayısı ve çalgı adları */
export function templateMeta(t) {
  if (!t) return { count: 'Tek porte', list: 'Sol anahtarlı boş porte; anahtarı ve donanımı kalemle yazarsınız' };
  const np = t.parts.length, ns = t.staves.length;
  const count = np > 1 ? `${np} parti · ${ns} porte` : ns > 1 ? `${ns} porte` : 'Tek porte';
  const names = t.parts.map(p => p.name).filter(Boolean);
  const list = names.length ? names.join(' · ') : t.staves[0].clef === 'perc' ? 'Vurmalı anahtarlı, iki çizgili boş porte: düm üst çizgiye, tek/te/ke alt çizgiye' : t.staves[0].clef === 'bass' ? 'Fa anahtarlı boş porte' : 'Sol anahtarlı boş porte: melodi, şarkı, saz eseri';
  return { count, list };
}

/**
 * Bir eserin kart önizlemesi: ilk birkaç sistem baskı dizgisiyle (nota kâğıdı gibi), { svg, systems }.
 * Büyük eserlerde baştan birkaç ölçü yeter; ölçüsüz (boş) eserde sistem sayısı 0 döner (çağıran tek satıra düşer).
 * doc: yazım ya da baskı kopyası (migrate edilmiş); maxSys: en çok sistem; Wt: sistem genişliği (aralık).
 */
export function workPreview(doc, maxSys = 4, Wt = 64) {
  const d = migrate(JSON.parse(JSON.stringify(doc)));
  const bars = d.symbols.filter(s => s.type === 'bar').length;
  if (!d.symbols.some(s => s.type === 'note' || s.type === 'rest') && !bars) return { svg: '', systems: 0 };
  const systems = buildScore(d, Wt).slice(0, maxSys);
  let body = '', y = 0, nameW = 0;
  for (const sy of systems) nameW = Math.max(nameW, sy.nameW);
  for (const sy of systems) {
    const res = renderSheet(sy.doc, Wt - sy.nameW, { showInk: false, openEnd: sy.openEnd });
    let g = res.svg + res.heads;
    for (const nm of sy.names) g += `<text class="pname" x="-0.9" y="${f3(nm.y)}" text-anchor="end">${esc(nm.text)}</text>`;
    body += `<g transform="translate(${f3(sy.nameW)} ${f3(y)})">${g}</g>`;
    y += staffRows(sy.doc).staffAt.length * SYS_H + SYS_GAP;
  }
  const h = Math.max(0, y - SYS_GAP);
  const vw = Wt + PAD * 2, vh = h + PAD * 2;
  const svg = `<svg class="printsvg tplsvg" viewBox="${f3(-PAD)} ${f3(-PAD)} ${f3(vw)} ${f3(vh)}" preserveAspectRatio="xMidYMin meet" aria-hidden="true">${body}</svg>`;
  return { svg, systems: systems.length };
}
