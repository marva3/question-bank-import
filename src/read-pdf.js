// Reads the text of a PDF in the browser with pdf.js (loaded from a CDN on first use).
export async function readPdf(file) {
  if (!file || file.size > 12 * 1024 * 1024) throw new Error('Выберите PDF до 12 МБ.');
  const base = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@5.4.624/build/';
  const pdfjs = await import(base + 'pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = base + 'pdf.worker.min.mjs';
  const task = pdfjs.getDocument({data:await file.arrayBuffer(),isEvalSupported:false});
  try {
    const doc = await task.promise;
    if (doc.numPages > 40) throw new Error('В PDF должно быть не больше 40 страниц.');
    const pages = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const {items} = await page.getTextContent();
      pages.push(items.map(item => item.str === undefined ? '' : item.str+(item.hasEOL?'\n':' ')).join(''));
      page.cleanup();
    }
    const text = pages.join('\n').trim();
    if (!text) throw new Error('В PDF нет текста. Для скана сначала распознайте текст.');
    return text;
  } finally {
    await task.destroy();
  }
}
