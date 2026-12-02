// Renderer poster. Template = gambar tetap; hanya sel data, header_override (config), handle sosial, dan logo custom yang ditimpa.
export async function loadFont(font) {
  const f = `${font.weight} 40px "${font.family}"`;
  await document.fonts.load(f);
  if (!document.fonts.check(f)) throw new Error(`Font ${font.family} gagal dimuat`);
}
const sampleBg = (ctx, x, y) => { const d = ctx.getImageData(Math.round(x), Math.round(y), 1, 1).data; return `rgb(${d[0]},${d[1]},${d[2]})`; };
function coverRect(ctx, [x0, y0, x1, y1]) { ctx.fillStyle = sampleBg(ctx, Math.max(0, x0 - 4), (y0 + y1) / 2); ctx.fillRect(x0, y0, x1 - x0, y1 - y0); }
function cover(ctx, [x0, x1], cy, h) {
  ctx.fillStyle = sampleBg(ctx, x0 + 6, cy - h / 2 + 8);
  ctx.fillRect(x0 + 4, cy - h / 2 + 4, x1 - x0 - 8, h - 8);
}
function put(ctx, family, weight, size, align, x, y, text, color) {
  ctx.font = `${weight} ${size}px "${family}"`; ctx.fillStyle = color; ctx.textBaseline = 'middle'; ctx.textAlign = align; ctx.fillText(String(text), x, y);
}

// rows: hasil terkonfirmasi dari server [{rank, captain, booyah, total_kill, placement_point, total_point}]. Slot tanpa data memakai empty_text.
// opts: {logo: ImageBitmap|HTMLImageElement, instagram, tiktok, hideSocial}
export async function renderPoster(canvas, img, config, rows, opts = {}) {
  await loadFont(config.font);
  const [W, H] = config.size; canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, W, H);
  const fam = config.font.family, wt = config.font.weight;
  for (const col of config.columns) {
    const o = col.header_override; if (!o) continue;
    cover(ctx, o.cell, o.y, o.h); put(ctx, fam, wt, o.size, 'center', col.x, o.y, o.text, o.color);
  }
  const { first_center_y: y0, pitch, count } = config.rows;
  const byRank = new Map(rows.map((r) => [Number(r.rank), r]));
  for (let i = 0; i < count; i++) {
    const cy = y0 + i * pitch, r = byRank.get(i + 1);
    for (const col of config.columns) {
      if (col.draw === false) continue;                  // kolom RANK/NO sudah tercetak di template
      cover(ctx, col.cell, cy, pitch);
      const v = r ? (col.field === 'rank' ? r.rank : r[col.field]) : config.empty_text;
      put(ctx, fam, wt, col.size, col.align, col.x, cy, v ?? config.empty_text, col.row_colors?.[String(i + 1)] ?? col.color);
    }
  }
  const so = config.social;
  if (so) for (const k of ['instagram', 'tiktok']) {
    const s = so[k]; if (!s) continue;
    if (opts.hideSocial || !opts[k]) coverRect(ctx, s.pill);
    else { cover(ctx, s.cell, s.y, 70); put(ctx, fam, wt, s.size, 'left', s.x, s.y, '@' + String(opts[k]).replace(/^@/, ''), s.color); }
  }
  if (opts.logo && config.logo?.replaceable) {
    const L = config.logo; coverRect(ctx, [L.cover[0], L.cover[1], L.cover[2], L.cover[3]]);
    const s = Math.min(L.w / opts.logo.width, L.h / opts.logo.height), w = opts.logo.width * s, h = opts.logo.height * s;
    ctx.drawImage(opts.logo, L.x + L.w - w, L.y + (L.h - h) / 2, w, h);   // rata kanan, sama seperti logo asli
  }
  return canvas;
}
