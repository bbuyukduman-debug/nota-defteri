// Bütün eserleri tek dosyaya yedekleme ve geri yükleme (cihaz değiştirirken, güvence için).
// Dosya .ntd uzantılıdır (Proje aç ile açılır); tek eser dosyasından "kind: 'yedek'" ile ayrılır.
// Geri alma geçmişi yedeğe girmez (boyut); eserin kendisi tam olarak girer.
// Bu dosyadaki işlevler saftır (testlerde de çalışır); arayüz app.js'tedir.

export const BACKUP_KIND = 'yedek';
export const BACKUP_FORMAT = 1;

/** works: [{ title, updated, doc }] (defterdeki sırayla) */
export function buildBackup(works, now = Date.now(), version = null) {
  return {
    app: 'Nota Defteri', kind: BACKUP_KIND, format: BACKUP_FORMAT, created: now, version,
    works: works.filter(w => w && w.doc).map(w => ({ title: w.title || w.doc.title || 'Adsız', updated: w.updated || null, doc: w.doc })),
  };
}

export const isBackup = o => !!(o && typeof o === 'object' && o.kind === BACKUP_KIND && Array.isArray(o.works));

const validDoc = d => !!(d && typeof d === 'object' && Array.isArray(d.symbols) && Array.isArray(d.staves));

/** Yedekteki geçerli eserler; bozuk olanlar sayılır, atlanır */
export function backupWorks(o) {
  if (!isBackup(o)) return { works: [], bad: 0 };
  const works = o.works.filter(w => w && validDoc(w.doc));
  return { works, bad: o.works.length - works.length };
}

/** Defterde birebir aynısı olan eser yeniden eklenmez (aynı yedeği iki kez yüklemek kopya üretmesin) */
export function planRestore(works, existingDocs) {
  const have = new Set(existingDocs.filter(Boolean).map(d => JSON.stringify(d)));
  const add = [], same = [];
  for (const w of works) (have.has(JSON.stringify(w.doc)) ? same : add).push(w);
  return { add, same };
}

export function backupFileName(now = Date.now()) {
  const d = new Date(now), p = n => String(n).padStart(2, '0');
  return `nota-defteri-yedek-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.ntd`;
}
