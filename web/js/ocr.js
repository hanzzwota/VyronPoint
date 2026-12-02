// OCR berbasis geometri layar hasil Free Fire. Tidak mencari nama tim; hanya nama pemain dan kill per kelompok.
// Tesseract.js dimuat dari CDN di index.html. Kill kosong = null (user wajib mengisi), tidak pernah ditebak.
let workers;
async function getWorkers() {
  if (!workers) {
    const name = await Tesseract.createWorker('eng'); await name.setParameters({ tessedit_pageseg_mode: '7' });
    const dig = await Tesseract.createWorker('eng'); await dig.setParameters({ tessedit_pageseg_mode: '7', tessedit_char_whitelist: '0123456789' });
    workers = { name, dig };
  }
  return workers;
}
function crop(bmp, x0, y0, x1, y1, mode) {
  const s = 3, w = Math.max(1, Math.round(x1 - x0)), h = Math.max(1, Math.round(y1 - y0));
  const c = document.createElement('canvas'); c.width = w * s; c.height = h * s;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, x0, y0, w, h, 0, 0, c.width, c.height);
  const im = g.getImageData(0, 0, c.width, c.height), d = im.data; let lo = 255, hi = 0;
  for (let i = 0; i < d.length; i += 4) { const v = (d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11) | 0; d[i] = v; if (v < lo) lo = v; if (v > hi) hi = v; }
  const mid = (lo + hi) / 2;
  for (let i = 0; i < d.length; i += 4) {
    let v = ((d[i] - lo) / Math.max(1, hi - lo)) * 255;
    if (mode === 'invert') v = 255 - v; if (mode === 'thresh') v = d[i] > mid ? 255 : 0;
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  g.putImageData(im, 0, 0); return c;
}
const read = async (w, canvas) => { const { data } = await w.recognize(canvas); return { text: data.text.trim().replace(/\s+/g, ' '), conf: data.confidence }; };

export async function analyzeScreenshot(file, geometry, onProgress = () => {}) {
  const bmp = await createImageBitmap(file), W = bmp.width, H = bmp.height, k = H / geometry.ref[1];
  const { name: wn, dig: wd } = await getWorkers(), teams = [];
  let done = 0; const total = geometry.blocks.reduce((a, b) => a + b.ranks.length, 0);
  for (const blk of geometry.blocks) for (let i = 0; i < blk.ranks.length; i++) {
    const players = [], top = blk.line1_y + i * blk.pitch;
    for (let ln = 0; ln < 2; ln++) {
      const cy = (top + ln * blk.line_gap) * k;
      for (const sd of blk.sides) {
        const y0 = cy - 14 * k, y1 = cy + 14 * k;
        const n = await read(wn, crop(bmp, sd.name[0] * W, y0, sd.name[1] * W, y1, 'normal'));
        let kill = null;
        for (const mode of ['normal', 'invert', 'thresh']) {         // coba beberapa pengolahan sebelum menyerah
          const t = (await read(wd, crop(bmp, sd.kill[0] * W, y0, sd.kill[1] * W, y1, mode))).text.replace(/\D/g, '');
          if (t) { kill = parseInt(t, 10); break; }
        }
        players.push({ name: n.text.replace(/[|]+/g, '').trim(), kill, nameConf: Math.round(n.conf) });
      }
    }
    const partial = !!(blk.clipped_first && i === 0);
    teams.push({ rank: blk.ranks[i], players, partial });
    onProgress(++done, total);
  }
  return { teams, size: [W, H] };
}

// Gabungkan beberapa screenshot satu match (mis. hasil scroll). Rank yang sudah lengkap tidak ditimpa oleh yang terpotong.
export function mergeShots(results) {
  const by = new Map();
  for (const r of results) for (const t of r.teams) {
    const cur = by.get(t.rank), unread = (x) => x.players.filter((p) => p.kill == null).length + (x.partial ? 10 : 0);
    if (!cur || unread(t) < unread(cur)) by.set(t.rank, t);
  }
  return [...by.values()].sort((a, b) => a.rank - b.rank);
}
