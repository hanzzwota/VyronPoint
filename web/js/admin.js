import { sb, rpc, q, esc } from './api.js';
import { toast } from './app.js';
import { renderPoster } from '../../src/poster-renderer.js';

const TABS = [['overview', 'Overview'], ['users', 'Users & Credit'], ['history', 'Match History'], ['templates', 'Result Templates'], ['points', 'Point & Kuota'], ['ocr', 'OCR Settings'], ['pricing', 'Pricing'], ['tx', 'Transactions'], ['ann', 'Announcements'], ['logs', 'Activity Logs'], ['sys', 'System']];
const dlg = () => document.getElementById('dlg');
const ask = (title, fields) => new Promise((res) => {
  const d = dlg(); d.innerHTML = `<form method="dialog" class="stack"><h3>${esc(title)}</h3>${fields.map((f) => `<label>${esc(f.label)}${f.area ? `<textarea name="${f.name}" rows="12">${esc(f.value ?? '')}</textarea>` : `<input name="${f.name}" type="${f.type ?? 'text'}" value="${esc(f.value ?? '')}">`}</label>`).join('')}<div class="row"><button class="btn primary" value="ok">Simpan</button><button class="btn" value="x" formnovalidate>Batal</button></div></form>`;
  d.showModal(); d.querySelector('form').onsubmit = (e) => { if (e.submitter?.value !== 'ok') { res(null); return; } e.preventDefault(); const f = new FormData(e.target); d.close(); res(Object.fromEntries(f)); };
  d.onclose = () => res(null);
});
const fmt = (d) => new Date(d).toLocaleString('id-ID');
const table = (head, rows) => `<div class="scroll card"><table><thead><tr>${head.map((h) => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('') || `<tr><td colspan="${head.length}" class="muted">Belum ada data.</td></tr>`}</tbody></table></div>`;
const guard = (fn) => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message, true); } };

export async function renderAdmin(tab, app) {
  const go = () => renderAdmin(tab, app);
  const head = `<h1>Admin</h1><div class="row" role="tablist" style="margin-bottom:1rem">${TABS.map(([k, t]) => `<a class="btn sm ${k === tab ? 'primary' : ''}" href="#/admin/${k}">${t}</a>`).join('')}</div>`;
  const out = (html) => (app.innerHTML = head + html);
  const T = {
    async overview() {
      const c = async (t, f) => (await sb.from(t).select('*', { count: 'exact', head: true }).match(f ?? {})).count ?? 0;
      const [u, s, t] = await Promise.all([c('profiles'), c('analysis_sessions'), c('templates', { active: true })]);
      out(`<div class="grid c3"><div class="card"><div class="muted">User</div><h2>${u}</h2></div><div class="card"><div class="muted">Sesi analisis</div><h2>${s}</h2></div><div class="card"><div class="muted">Template aktif</div><h2>${t}</h2></div></div>`);
    },
    async users() {
      const us = await q(sb.from('profiles').select('*').order('created_at', { ascending: false }));
      out(table(['Username', 'Email', 'Role', 'Credit', ''], us.map((u) => `<tr><td>${esc(u.username)}</td><td>${esc(u.email)}</td><td><select data-role="${u.id}" aria-label="Role ${esc(u.username)}">${['ADMIN', 'FREE', 'PLUS', 'PREMIUM'].map((r) => `<option ${r === u.role ? 'selected' : ''}>${r}</option>`).join('')}</select></td><td>${u.credit}</td><td class="row"><button class="btn sm" data-cr="${u.id}" data-d="1">+ Credit</button><button class="btn sm" data-cr="${u.id}" data-d="-1">- Credit</button></td></tr>`)));
      app.querySelectorAll('[data-role]').forEach((s) => (s.onchange = guard(async () => { await rpc('admin_set_role', { p_user: s.dataset.role, p_role: s.value }); toast('Role diubah.'); })));
      app.querySelectorAll('[data-cr]').forEach((b) => (b.onclick = guard(async () => {
        const r = await ask(+b.dataset.d > 0 ? 'Tambah credit' : 'Kurangi credit', [{ name: 'n', label: 'Jumlah', type: 'number', value: 1 }, { name: 'why', label: 'Alasan (wajib)' }]); if (!r) return;
        const nb = await rpc('admin_adjust_credit', { p_user: b.dataset.cr, p_delta: Math.abs(+r.n) * +b.dataset.d, p_reason: r.why }); toast(`Saldo baru: ${nb}`); go();
      })));
    },
    async history() {
      const ss = await q(sb.from('analysis_sessions').select('id,tournament_name,mode,match_count,created_at,corrections_used,profiles(username)').order('created_at', { ascending: false }).limit(200));
      out(table(['User', 'Turnamen', 'Mode', 'Match', 'Koreksi', 'Tanggal', ''], ss.map((s) => `<tr><td>${esc(s.profiles?.username)}</td><td>${esc(s.tournament_name || '-')}</td><td>${s.mode}</td><td>${s.match_count}</td><td>${s.corrections_used}/2</td><td>${fmt(s.created_at)}</td><td><a class="btn sm" href="#/session/${s.id}">Lihat</a></td></tr>`)));
    },
    async templates() {
      const ts = await q(sb.from('templates').select('*').order('sort_order'));
      out(`<div class="card stack"><h3>Upload template</h3><form id="tf" class="stack"><label>Nama<input name="n" required></label><label>Gambar (PNG/JPG/JPEG/WEBP)<input type="file" name="img" accept="image/png,image/jpeg,image/webp" required></label>
        <label>Konfigurasi JSON (ukuran, baris, kolom, font, logo, sosial)<textarea name="cfg" required rows="10"></textarea></label>
        <div class="row"><button type="button" class="btn sm" data-s="poster1_point-result">Muat contoh Poster 1</button><button type="button" class="btn sm" data-s="poster2_overall-standings">Muat contoh Poster 2</button><button class="btn primary">Upload</button></div></form></div>
        <div style="margin-top:1rem"></div>${table(['Urutan', 'Nama', 'Aktif', ''], ts.map((t) => `<tr><td><input type="number" value="${t.sort_order}" data-ord="${t.id}" style="width:70px" aria-label="Urutan"></td><td>${esc(t.name)}</td><td><input type="checkbox" ${t.active ? 'checked' : ''} data-act="${t.id}" aria-label="Aktif"></td><td class="row"><button class="btn sm" data-pv="${t.id}">Preview</button><button class="btn sm" data-ed="${t.id}">Edit config</button><button class="btn sm danger" data-rm="${t.id}">Hapus</button></td></tr>`))}`);
      const f = document.getElementById('tf');
      app.querySelectorAll('[data-s]').forEach((b) => (b.onclick = guard(async () => { f.cfg.value = JSON.stringify(await (await fetch(`../templates/${b.dataset.s}.config.json`)).json(), null, 2); })));
      f.onsubmit = guard(async (e) => {
        e.preventDefault(); let cfg; try { cfg = JSON.parse(f.cfg.value); } catch { return toast('JSON tidak valid.', true); }
        if (!cfg.size || !cfg.rows || !cfg.columns || !cfg.font) return toast('Config harus punya size, rows, columns, font.', true);
        const file = f.img.files[0], ext = file.name.split('.').pop().toLowerCase(); if (!['png', 'jpg', 'jpeg', 'webp'].includes(ext)) return toast('Format gambar tidak didukung.', true);
        const path = `tpl/${crypto.randomUUID()}.${ext}`; await q(sb.storage.from('templates').upload(path, file, { contentType: file.type }));
        await q(sb.from('templates').insert({ name: f.n.value, image_path: path, config: cfg, sort_order: ts.length, active: true })); toast('Template diunggah.'); go();
      });
      app.querySelectorAll('[data-ord]').forEach((i) => (i.onchange = guard(async () => { await q(sb.from('templates').update({ sort_order: +i.value }).eq('id', i.dataset.ord)); toast('Urutan disimpan.'); })));
      app.querySelectorAll('[data-act]').forEach((i) => (i.onchange = guard(async () => { await q(sb.from('templates').update({ active: i.checked }).eq('id', i.dataset.act)); toast('Status disimpan.'); })));
      app.querySelectorAll('[data-rm]').forEach((b) => (b.onclick = guard(async () => { if (!confirm('Hapus template ini?')) return; await q(sb.from('templates').delete().eq('id', b.dataset.rm)); go(); })));
      app.querySelectorAll('[data-ed]').forEach((b) => (b.onclick = guard(async () => {
        const t = ts.find((x) => x.id === b.dataset.ed), r = await ask('Edit konfigurasi', [{ name: 'c', label: 'JSON', area: true, value: JSON.stringify(t.config, null, 2) }]); if (!r) return;
        let c; try { c = JSON.parse(r.c); } catch { return toast('JSON tidak valid.', true); } await q(sb.from('templates').update({ config: c }).eq('id', t.id)); toast('Config disimpan.');
      })));
      app.querySelectorAll('[data-pv]').forEach((b) => (b.onclick = guard(async () => {
        const t = ts.find((x) => x.id === b.dataset.pv), im = await new Promise((ok, no) => Object.assign(new Image(), { crossOrigin: 'anonymous', onload() { ok(this); }, onerror: no, src: sb.storage.from('templates').getPublicUrl(t.image_path).data.publicUrl }));
        const cv = document.createElement('canvas'); await renderPoster(cv, im, t.config, [], {}); cv.style.cssText = 'max-width:100%;height:auto'; dlg().innerHTML = '<p class="muted">Pratinjau tanpa data (slot kosong "-").</p>'; dlg().append(cv); dlg().style.maxWidth = '720px'; dlg().showModal();
      })));
    },
    async points() {
      const [c, qs] = await Promise.all([q(sb.from('point_config').select('*').eq('id', 1).single()), q(sb.from('plan_quotas').select('*'))]);
      out(`<div class="card stack"><h3>Aturan poin</h3><form id="pf" class="stack"><label>Poin per kill<input name="k" type="number" step="any" value="${c.kill_point}"></label><label>Placement (JSON rank ke poin)<textarea name="p" rows="5">${esc(JSON.stringify(c.placement))}</textarea></label><label><span><input type="checkbox" name="be" ${c.booyah_bonus_enabled ? 'checked' : ''}> Aktifkan bonus Booyah</span></label><label>Poin bonus Booyah<input name="b" type="number" step="any" value="${c.booyah_bonus}"></label><button class="btn primary">Simpan aturan poin</button></form><p class="muted">Perubahan hanya berlaku untuk analisis yang disimpan sesudahnya.</p></div>
       <h3 style="margin-top:1.5rem">Kuota paket</h3>${table(['Role', 'Per hari', 'Hari aktif/bulan', 'Pakai credit', ''], qs.map((x) => `<tr data-q="${x.role}"><td>${x.role}</td><td><input type="number" value="${x.daily_limit ?? ''}" data-k="daily_limit" style="width:90px"></td><td><input type="number" value="${x.active_days_per_month ?? ''}" data-k="active_days_per_month" style="width:90px"></td><td><input type="checkbox" ${x.uses_credit ? 'checked' : ''} data-k="uses_credit"></td><td><button class="btn sm" data-sq="${x.role}">Simpan</button></td></tr>`))}`);
      document.getElementById('pf').onsubmit = guard(async (e) => { e.preventDefault(); const f = e.target; let p; try { p = JSON.parse(f.p.value); } catch { return toast('JSON placement tidak valid.', true); } await q(sb.from('point_config').update({ kill_point: +f.k.value, placement: p, booyah_bonus_enabled: f.be.checked, booyah_bonus: +f.b.value }).eq('id', 1)); toast('Aturan poin disimpan.'); });
      app.querySelectorAll('[data-sq]').forEach((b) => (b.onclick = guard(async () => { const tr = b.closest('tr'), g = (k) => tr.querySelector(`[data-k=${k}]`), n = (k) => (g(k).value === '' ? null : +g(k).value); await q(sb.from('plan_quotas').update({ daily_limit: n('daily_limit'), active_days_per_month: n('active_days_per_month'), uses_credit: g('uses_credit').checked }).eq('role', b.dataset.sq)); toast('Kuota disimpan.'); })));
    },
    async ocr() {
      const r = await sb.from('system_settings').select('value').eq('key', 'ocr_geometry').maybeSingle(), v = r.data?.value ?? await (await fetch('../src/ocr-geometry.json')).json();
      out(`<div class="card stack"><h3>Geometri OCR</h3><p class="muted">Posisi baris, nama, dan kill pada layar hasil Free Fire. Uji ulang jika resolusi atau tampilan game berbeda.</p><form id="of" class="stack"><textarea name="g" rows="18">${esc(JSON.stringify(v, null, 2))}</textarea><button class="btn primary">Simpan</button></form></div>`);
      document.getElementById('of').onsubmit = guard(async (e) => { e.preventDefault(); let g; try { g = JSON.parse(e.target.g.value); } catch { return toast('JSON tidak valid.', true); } await q(sb.from('system_settings').upsert({ key: 'ocr_geometry', value: g })); toast('Geometri OCR disimpan.'); });
    },
    async pricing() {
      const ps = await q(sb.from('pricing_plans').select('*').order('role'));
      out(table(['Paket', 'Harga (teks)', 'Fitur', ''], ps.map((p) => `<tr data-pr="${p.role}"><td>${p.role}</td><td><input value="${esc(p.price_text ?? '')}" data-k="price_text" placeholder="[HARGA BELUM DIISI]"></td><td><input value="${esc(p.features ?? '')}" data-k="features"></td><td><button class="btn sm" data-sp="${p.role}">Simpan</button></td></tr>`)));
      app.querySelectorAll('[data-sp]').forEach((b) => (b.onclick = guard(async () => { const tr = b.closest('tr'), v = (k) => tr.querySelector(`[data-k=${k}]`).value.trim() || null; await q(sb.from('pricing_plans').update({ price_text: v('price_text'), features: v('features') }).eq('role', b.dataset.sp)); toast('Paket disimpan.'); })));
    },
    async tx() {
      const ts = await q(sb.from('transactions').select('*,profiles(username)').order('created_at', { ascending: false }).limit(100));
      out(`<p><button class="btn" id="nt">Catat transaksi manual</button></p>${table(['Tanggal', 'User', 'Jumlah', 'Catatan'], ts.map((t) => `<tr><td>${fmt(t.created_at)}</td><td>${esc(t.profiles?.username ?? '-')}</td><td>${t.amount ?? ''}</td><td>${esc(t.note ?? '')}</td></tr>`))}`);
      document.getElementById('nt').onclick = guard(async () => { const r = await ask('Transaksi manual', [{ name: 'u', label: 'Username' }, { name: 'a', label: 'Jumlah', type: 'number' }, { name: 'n', label: 'Catatan' }]); if (!r) return; const u = await q(sb.from('profiles').select('id').like('username', r.u + '%').limit(1)); if (!u.length) return toast('User tidak ditemukan.', true); await q(sb.from('transactions').insert({ user_id: u[0].id, amount: +r.a, note: r.n })); go(); });
    },
    async ann() {
      const as = await q(sb.from('announcements').select('*').order('created_at', { ascending: false }));
      out(`<p><button class="btn" id="na">Pengumuman baru</button></p>${table(['Judul', 'Isi', 'Aktif', ''], as.map((a) => `<tr><td>${esc(a.title)}</td><td>${esc(a.body ?? '')}</td><td><input type="checkbox" ${a.active ? 'checked' : ''} data-aa="${a.id}" aria-label="Aktif"></td><td><button class="btn sm danger" data-ad="${a.id}">Hapus</button></td></tr>`))}`);
      document.getElementById('na').onclick = guard(async () => { const r = await ask('Pengumuman', [{ name: 't', label: 'Judul' }, { name: 'b', label: 'Isi' }]); if (!r?.t) return; await q(sb.from('announcements').insert({ title: r.t, body: r.b })); go(); });
      app.querySelectorAll('[data-aa]').forEach((i) => (i.onchange = guard(async () => q(sb.from('announcements').update({ active: i.checked }).eq('id', i.dataset.aa)))));
      app.querySelectorAll('[data-ad]').forEach((b) => (b.onclick = guard(async () => { await q(sb.from('announcements').delete().eq('id', b.dataset.ad)); go(); })));
    },
    async logs() {
      const ls = await q(sb.from('activity_logs').select('*').order('created_at', { ascending: false }).limit(150));
      out(table(['Waktu', 'Aksi', 'Detail'], ls.map((l) => `<tr><td>${fmt(l.created_at)}</td><td>${esc(l.action)}</td><td style="white-space:normal;max-width:520px"><code>${esc(JSON.stringify(l.detail)).slice(0, 220)}</code></td></tr>`)));
    },
    async sys() {
      const ss = await q(sb.from('system_settings').select('*').neq('key', 'ocr_geometry'));
      out(`<div class="card stack"><h3>Status sistem</h3>${ss.map((s) => `<div>${esc(s.key)}: <span class="badge warn">${s.value === false || s.value === 'false' ? 'OFF · Temporarily Unavailable' : esc(JSON.stringify(s.value))}</span></div>`).join('')}<p class="muted">Help AI dan integrasi sosial media sengaja OFF. Belum ada integrasi nyata.</p></div>`);
    },
  };
  try { app.innerHTML = '<div class="sk"></div>'; await (T[tab] ?? T.overview)(); window.lucide?.createIcons(); } catch (e) { out(`<div class="card err">${esc(e.message)}</div>`); }
}
