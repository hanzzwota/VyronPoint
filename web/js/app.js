import { sb, rpc, q, esc, configured } from './api.js';
import { parseRoster, matchTeam } from '../../shared/scoring.js';
import { analyzeScreenshot, mergeShots } from './ocr.js';
import { renderPoster } from '../../src/poster-renderer.js';
import { renderAdmin } from './admin.js';

const MAPS = ['Bermuda', 'Purgatory', 'Kalahari', 'Nexttera', 'Solara'];
const app = document.getElementById('app'), nav = document.getElementById('nav'), dlg = document.getElementById('dlg');
let me = null;
const ic = (n) => `<i data-lucide="${n}" aria-hidden="true"></i>`;
const sk = () => (app.innerHTML = '<div class="stack"><div class="sk"></div><div class="sk"></div><div class="sk"></div></div>');
const MODE = { FAST_TOURNAMENT: 'Fast Tournament', SCRIM: 'Scrim' };
const fmt = (d) => new Date(d).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
export function toast(m, bad) { const t = document.getElementById('toast'); t.textContent = m; t.className = 'show' + (bad ? ' bad' : ''); clearTimeout(t._h); t._h = setTimeout(() => (t.className = ''), 4500); }
export const ctx = () => me;
const logoImg = '<img src="assets/vyron-logo.png" alt="VYRON" width="150" height="auto">';

function renderNav() {
  document.body.classList.toggle('pub', !me);
  if (!me) { nav.innerHTML = `<a href="#/" class="brandpub">${logoImg}</a><div class="links"><button data-scroll="fitur">Fitur</button><button data-scroll="cara">Cara kerja</button><button data-scroll="paket">Paket</button><button data-scroll="faq">FAQ</button></div><a class="btn primary sm" href="#/login">Masuk</a>`; return; }
  const cur = location.hash.split('/')[1] ?? '', L = (h, i, t, k) => `<a href="#/${h}" ${cur === k ? 'aria-current="page"' : ''}>${ic(i)}<span>${t}</span></a>`;
  nav.innerHTML = `<a class="brand" href="#/home" aria-label="VYRON">${logoImg}</a>${L('home', 'layout-dashboard', 'Home', 'home')}${L('new', 'scan-search', 'Analisis', 'new')}${L('history', 'history', 'Riwayat', 'history')}${L('help', 'life-buoy', 'Help AI', 'help')}${L('account', 'user', 'Akun', 'account')}${me.profile.role === 'ADMIN' ? L('admin/overview', 'shield', 'Admin', 'admin') : ''}`;
}

const views = {};
views.landing = async () => {
  const [plans, quotas] = configured ? await Promise.all([q(sb.from('pricing_plans').select('*')), q(sb.from('plan_quotas').select('*'))]).catch(() => [[], []]) : [[], []];
  const qd = (r) => { const x = quotas.find((z) => z.role === r); if (!x) return ''; return [x.daily_limit && `${x.daily_limit} proses/hari`, x.active_days_per_month && `${x.active_days_per_month} hari aktif/bulan`, x.uses_credit && 'memakai credit'].filter(Boolean).join(', ') || 'diatur admin'; };
  app.innerHTML = `
  <section class="hero"><div class="glow" aria-hidden="true"></div><p class="tag">MATCH INTELLIGENCE PLATFORM</p>
   <h1>Analyze Every Match. Master Every Battle.</h1>
   <p>Your ultimate platform for Free Fire tournament analytics, automatic scoring, and professional match result generation.</p>
   <div class="row"><a class="btn primary" href="#/${me ? 'new' : 'login'}">Buat hasil turnamen</a><button class="btn" data-scroll="cara">Lihat alurnya</button></div></section>
  <section id="fitur"><h2>Yang dikerjakan VYRON</h2><div class="grid f">
   <div class="card cut"><h3>Kapten jadi identitas tim</h3><p class="muted">Roster kamu dicocokkan dengan nama pemain di screenshot. Tidak ada pencarian nama tim, dan kill semua anggota dijumlahkan, bukan kill kapten saja.</p></div>
   <div class="card"><h3>Poin dihitung di server</h3><p class="muted">Aturan poin ada di database dan bisa diubah admin.</p></div>
   <div class="card"><h3>Poster dari template</h3><p class="muted">Desain template tidak diubah; hanya isi datanya.</p></div></div></section>
  <section id="cara"><h2>Cara kerja</h2><ol class="stack"><li>Pilih mode, jumlah match (3 sampai 6), dan map tiap match.</li><li>Tempel roster satu baris per tim, lalu unggah screenshot hasil match.</li><li>Periksa hasil OCR. Kapten yang tidak cocok atau kill yang tidak terbaca ditandai untuk kamu koreksi.</li><li>Pilih template, lihat pratinjau, unduh JPG.</li></ol></section>
  <section id="paket"><h2>Paket</h2><div class="grid c3">${['FREE', 'PLUS', 'PREMIUM'].map((r) => { const p = plans.find((x) => x.role === r); return `<div class="card"><h3>${r}</h3><p class="${p?.price_text ? '' : 'muted'}">${esc(p?.price_text ?? '[HARGA BELUM DIISI]')}</p><p class="muted">${esc(qd(r))}</p></div>`; }).join('')}</div></section>
  <section id="faq"><h2>FAQ</h2>
   <details><summary>Kenapa nama kapten, bukan nama tim?</summary><p class="muted">Poster memakai nama kapten dari roster yang kamu masukkan sebagai identitas tim.</p></details>
   <details><summary>Berapa kali hasil bisa dikoreksi?</summary><p class="muted">Dua kali per sesi analisis, dan batas itu tersimpan di server.</p></details>
   <details><summary>Apakah koreksi atau unduh memotong credit?</summary><p class="muted">Tidak. Credit hanya terpotong saat analisis baru dimulai.</p></details>
   <details><summary>Screenshot apa yang dibaca?</summary><p class="muted">Layar hasil akhir Free Fire berisi ranking dan kill pemain. Jika ranking terpotong, unggah screenshot lanjutan.</p></details></section>
  <footer class="muted">VYRON · MATCH INTELLIGENCE PLATFORM</footer>`;
};

views.login = async () => {
  if (me) { location.hash = '#/home'; return; }
  let reg = false, verifyEmail = sessionStorage.getItem('vyron_verify_email') || '';
  const draw = (verify = false) => {
    if (verify) {
      app.innerHTML = `<div class="otp-card card">
        <button class="otp-close" id="back" type="button" aria-label="Tutup">×</button>
        <div class="otp-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/></svg></div>
        <div class="otp-heading"><h2>Verifikasi Email</h2><p>Masukkan kode verifikasi 6 digit yang dikirim ke email:<br><span class="otp-email">${esc(verifyEmail)}</span></p></div>
        <form id="vf" class="stack"><input class="otp-input" name="code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" placeholder="••••••" aria-label="Kode OTP 6 digit" required autofocus>
        <button class="btn primary" id="otpBtn">Verifikasi &amp; Masuk</button></form>
        <button class="otp-resend" id="resend" type="button">Kirim ulang kode</button>
        <button class="otp-cancel" id="cancel" type="button">Kembali</button></div>`;
      const leave = () => { sessionStorage.removeItem('vyron_verify_email'); draw(false); };
      document.getElementById('back').onclick = leave;
      document.getElementById('cancel').onclick = leave;
      document.getElementById('resend').onclick = async () => {
        const r = await sb.auth.resend({ type: 'signup', email: verifyEmail });
        if (r.error) return toast(r.error.message, true);
        toast('Kode OTP baru sudah dikirim.');
      };
      document.getElementById('vf').onsubmit = async (e) => {
        e.preventDefault(); const f = new FormData(e.target), code = String(f.get('code')).replace(/\D/g, '');
        if (code.length !== 6) return toast('Kode harus 6 digit.', true);
        const r = await sb.auth.verifyOtp({ email: verifyEmail, token: code, type: 'signup' });
        if (r.error) return toast(r.error.message, true);
        sessionStorage.removeItem('vyron_verify_email'); location.hash = '#/home';
      };
      return;
    }
    app.innerHTML = `<div class="card stack" style="max-width:420px;margin:2rem auto"><h2>${reg ? 'Daftar' : 'Masuk'}</h2><form id="f" class="stack">
      ${reg ? '<label>Username<input name="u" required minlength="3" autocomplete="username"></label>' : ''}
      <label>Email<input name="e" type="email" required autocomplete="email"></label>
      <label>Password<input name="p" type="password" required minlength="8" autocomplete="${reg ? 'new-password' : 'current-password'}"></label>
      <button class="btn primary">${reg ? 'Buat akun' : 'Masuk'}</button></form>
      <button class="btn" id="sw">${reg ? 'Sudah punya akun? Masuk' : 'Belum punya akun? Daftar'}</button></div>`;
    document.getElementById('sw').onclick = () => { reg = !reg; draw(false); };
    document.getElementById('f').onsubmit = async (e) => {
      e.preventDefault(); const f = new FormData(e.target), email = f.get('e'), password = f.get('p');
      const r = reg ? await sb.auth.signUp({ email, password, options: { data: { username: f.get('u') } } }) : await sb.auth.signInWithPassword({ email, password });
      if (r.error) return toast(r.error.message, true);
      if (reg && !r.data.session) {
        const repeated = Array.isArray(r.data.user?.identities) && r.data.user.identities.length === 0;
        if (repeated) {
          const login = await sb.auth.signInWithPassword({ email, password });
          if (!login.error) { location.hash = '#/home'; return; }
          if (!/not confirmed|email not confirmed/i.test(login.error.message)) return toast('Email ini sudah terdaftar. Gunakan tab Masuk.', true);
          const resend = await sb.auth.resend({ type: 'signup', email });
          if (resend.error) return toast(resend.error.message, true);
        }
        verifyEmail = email; sessionStorage.setItem('vyron_verify_email', verifyEmail); draw(true); return toast('Kode OTP sudah dikirim ke email.');
      }
      location.hash = '#/home';
    };
  };
  draw(Boolean(verifyEmail));
};

views.home = async () => {
  sk();
  const [ss, ann] = await Promise.all([q(sb.from('analysis_sessions').select('id,tournament_name,mode,match_count,created_at').eq('user_id', me.user.id).order('created_at', { ascending: false })), q(sb.from('announcements').select('*').eq('active', true).order('created_at', { ascending: false }).limit(3))]);
  const p = me.profile, today = ss.filter((s) => s.created_at.slice(0, 10) === new Date().toISOString().slice(0, 10)).length;
  app.innerHTML = `<h1>Home</h1>${ann.map((a) => `<div class="card" style="margin-bottom:.75rem"><strong>${esc(a.title)}</strong><div class="muted">${esc(a.body)}</div></div>`).join('')}
   <div class="grid c3"><div class="card"><div class="muted">Current Plan</div><h2>${p.role}</h2></div>
   <div class="card"><div class="muted">Credit Balance</div><h2>${p.role === 'ADMIN' ? 'Unlimited' : p.credit}</h2><div class="muted">${p.role === 'FREE' ? `Hari ini: ${today} dari kuota harian` : ''}</div></div>
   <div class="card"><div class="muted">Total Matches</div><h2>${ss.reduce((a, s) => a + s.match_count, 0)}</h2></div></div>
   <p><a class="btn primary" href="#/new">${ic('plus')} New Analysis</a></p><h2>Recent Activity</h2>
   ${ss.length ? `<div class="stack">${ss.slice(0, 5).map((s) => `<a class="card" style="text-decoration:none;color:inherit" href="#/session/${s.id}"><strong>${esc(s.tournament_name || 'Tanpa nama turnamen')}</strong> <span class="muted">${MODE[s.mode]} · ${s.match_count} match · ${fmt(s.created_at)}</span></a>`).join('')}</div>` : '<p class="muted">Belum ada analisis. Mulai dari New Analysis.</p>'}`;
};

views.account = async () => {
  const p = me.profile;
  app.innerHTML = `<h1>Akun</h1><div class="card stack"><div>Username: <strong>${esc(p.username)}</strong></div><div>Email: ${esc(p.email)}</div><div>Role / Plan: <span class="badge">${p.role}</span></div><div>Credit: ${p.role === 'ADMIN' ? 'Unlimited' : p.credit}</div><button class="btn danger" id="lo">${ic('log-out')} Logout</button></div>`;
  document.getElementById('lo').onclick = async () => { await sb.auth.signOut(); location.hash = '#/'; };
};

views.history = async () => {
  sk();
  const ss = await q(sb.from('analysis_sessions').select('id,tournament_name,mode,match_count,created_at,template_id,templates(name)').eq('user_id', me.user.id).order('created_at', { ascending: false }));
  app.innerHTML = `<div class="row" style="justify-content:space-between"><h1>Riwayat</h1><button class="btn" id="ex">${ic('download')} Export CSV</button></div>
   ${ss.length ? `<div class="scroll card"><table><thead><tr><th>Turnamen</th><th>Mode</th><th>Match</th><th>Tanggal</th><th>Template</th><th></th></tr></thead><tbody>${ss.map((s) => `<tr><td>${esc(s.tournament_name || '-')}</td><td>${MODE[s.mode]}</td><td>${s.match_count}</td><td>${fmt(s.created_at)}</td><td>${esc(s.templates?.name ?? '-')}</td><td class="row"><a class="btn sm" href="#/session/${s.id}">View Result</a><a class="btn sm" href="#/session/${s.id}?dl=1">Download JPG</a></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Riwayat masih kosong.</p>'}`;
  document.getElementById('ex').onclick = () => {
    const csv = ['turnamen,mode,jumlah_match,tanggal,template', ...ss.map((s) => [s.tournament_name, s.mode, s.match_count, s.created_at, s.templates?.name].map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))].join('\n');
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([csv], { type: 'text/csv' })), download: 'vyron-riwayat.csv' }); a.click();
  };
};

views.new = async () => {
  const files = {}; let geo = null;
  app.innerHTML = `<h1>Analisis baru</h1><form id="f" class="stack">
   <fieldset><legend>Mode</legend><div class="row"><label><span><input type="radio" name="mode" value="FAST_TOURNAMENT" checked> Fast Tournament</span></label><label><span><input type="radio" name="mode" value="SCRIM"> Scrim</span></label></div></fieldset>
   <label>Jumlah match<select id="count">${[3, 4, 5, 6].map((n) => `<option value="${n}">Match ${n}</option>`).join('')}</select></label>
   <div id="matches" class="stack"></div>
   <label>Tournament Name<input name="t" maxlength="80"></label>
   <div class="grid c2"><label>Instagram Username<input name="ig" maxlength="40"></label><label>TikTok Username<input name="tt" maxlength="40"></label></div>
   <label><span><input type="checkbox" name="hide" id="hide"> Sembunyikan bagian sosial media pada poster</span></label>
   <label>Custom Logo (opsional, PNG/JPG/WEBP)<input type="file" name="logo" accept="image/png,image/jpeg,image/webp"></label>
   <label>Roster, satu tim per baris: KAPTEN | PLAYER 2 | PLAYER 3 | PLAYER 4<textarea name="roster" id="roster" required placeholder="CAPTAIN 1 | PLAYER 2 | PLAYER 3 | PLAYER 4"></textarea></label>
   <div id="rp" class="card muted">Preview roster muncul di sini.</div><div id="st" class="muted" role="status"></div>
   <button class="btn primary" id="go">${ic('scan-search')} Mulai analisis</button></form>`;
  const draw = () => {
    const n = +document.getElementById('count').value;
    document.getElementById('matches').innerHTML = Array.from({ length: n }, (_, i) => `<div class="card row"><strong>M${i + 1}</strong><label style="min-width:150px">Map<select data-map="${i + 1}">${MAPS.map((m, j) => `<option ${j === i % 5 ? 'selected' : ''}>${m}</option>`).join('')}</select></label><label style="flex:1;min-width:220px">Screenshot hasil (boleh lebih dari satu)<input type="file" data-shot="${i + 1}" accept="image/png,image/jpeg,image/webp" multiple required></label><span class="muted" id="n${i + 1}"></span></div>`).join('');
    document.querySelectorAll('[data-shot]').forEach((el) => (el.onchange = () => { files[el.dataset.shot] = [...el.files]; document.getElementById('n' + el.dataset.shot).textContent = `${el.files.length} file`; }));
  };
  document.getElementById('count').onchange = draw; draw();
  const f = document.getElementById('f'), upd = () => { const g = f.ig.value.trim() || f.tt.value.trim(); if (!g) f.hide.checked = true; };
  f.ig.oninput = f.tt.oninput = () => { if (f.ig.value || f.tt.value) f.hide.checked = false; else upd(); };
  document.getElementById('roster').oninput = (e) => {
    const { teams, issues } = parseRoster(e.target.value);
    document.getElementById('rp').innerHTML = `${teams.map((t, i) => `<div>${i + 1}. <strong>${esc(t.captain)}</strong> <span class="muted">${esc(t.players.join(', '))}</span></div>`).join('') || 'Belum ada tim.'}${issues.map((x) => `<div class="badge bad">${esc(x)}</div>`).join('')}`;
  };
  f.onsubmit = async (e) => {
    e.preventDefault();
    const { teams, issues } = parseRoster(f.roster.value);
    if (issues.length || !teams.length) return toast(issues[0] ?? 'Roster kosong.', true);
    const n = +f.count?.value || +document.getElementById('count').value, maps = [...document.querySelectorAll('[data-map]')].map((s) => s.value);
    for (let i = 1; i <= n; i++) if (!files[i]?.length) return toast(`Screenshot M${i} belum diunggah.`, true);
    const go = document.getElementById('go'), st = document.getElementById('st'); go.disabled = true;
    try {
      st.textContent = 'Memulai sesi...';
      const sid = await rpc('start_analysis', { p_mode: f.mode.value, p_count: n, p_name: f.t.value.trim() || null, p_ig: f.ig.value.trim() || null, p_tt: f.tt.value.trim() || null, p_hide: f.hide.checked, p_roster: teams, p_maps: maps });
      const lf = f.logo.files[0];
      if (lf) { const path = `${me.user.id}/${sid}.png`; await q(sb.storage.from('logos').upload(path, lf, { upsert: true, contentType: lf.type })); await rpc('set_session_assets', { p_session: sid, p_logo: path, p_template: null }); }
      geo ??= await loadGeometry();
      for (let m = 1; m <= n; m++) {
        const paths = [], results = [];
        for (let i = 0; i < files[m].length; i++) {
          const file = files[m][i], path = `${me.user.id}/${sid}/m${m}_${i}.${(file.type.split('/')[1] || 'png')}`;
          await q(sb.storage.from('screenshots').upload(path, file, { upsert: true, contentType: file.type })); paths.push(path);
          try { results.push(await analyzeScreenshot(file, geo, (d, t) => (st.textContent = `OCR M${m} (${i + 1}/${files[m].length}): ${d}/${t}`))); } catch (err) { console.error(err); }
        }
        await rpc('set_ocr_result', { p_session: sid, p_match: m, p_status: results.length ? 'review' : 'failed', p_paths: paths, p_raw: { teams: mergeShots(results) } });
      }
      location.hash = `#/session/${sid}`;
    } catch (err) { toast(err.message, true); st.textContent = ''; go.disabled = false; }
  };
};
async function loadGeometry() {
  try { const r = await sb.from('system_settings').select('value').eq('key', 'ocr_geometry').maybeSingle(); if (r.data?.value) return r.data.value; } catch { /* pakai bawaan */ }
  return (await fetch('../src/ocr-geometry.json')).json();
}

// ===== Sesi: review OCR, koreksi, overall, poster =====
views.session = async (seg, qs) => {
  sk(); const sid = seg[1], img = (u) => new Promise((ok, no) => Object.assign(new Image(), { crossOrigin: 'anonymous', onload() { ok(this); }, onerror: no, src: u }));
  let S, M, R, T, drafts = {}, tab = 1, geo;
  const load = async () => {
    [S, M, R, T] = await Promise.all([q(sb.from('analysis_sessions').select('*').eq('id', sid).single()), q(sb.from('session_matches').select('*').eq('session_id', sid).order('match_no')), q(sb.from('team_results').select('*').eq('session_id', sid).order('rank')), q(sb.from('templates').select('*').eq('active', true).order('sort_order'))]);
  };
  await load();
  const caps = () => S.roster.map((t) => t.captain), left = () => 2 - S.corrections_used;
  const draftOf = (m) => drafts[m.match_no] ??= (m.ocr_raw?.teams ?? []).map((t) => { const mt = matchTeam(t.players.map((p) => p.name), S.roster); return { rank: t.rank, partial: t.partial, status: mt.status, captain: mt.status === 'matched' ? mt.captain : '', suggest: mt.status === 'confirm' ? mt.captain : '', players: t.players.map((p) => ({ name: p.name, kill: p.kill })) }; });
  const total = (r) => r.players.reduce((a, p) => a + (Number.isInteger(p.kill) ? p.kill : 0), 0);
  const badge = (r) => ({ matched: '<span class="badge ok">Cocok</span>', confirm: '<span class="badge warn">Perlu konfirmasi</span>', ambiguous: '<span class="badge bad">Nama ambigu</span>', unmatched: '<span class="badge bad">Unmatched Captain</span>', manual: '<span class="badge">Manual</span>' }[r.status]);

  const review = (m) => {
    const d = draftOf(m), ranks = new Set(d.map((r) => r.rank)), miss = Array.from({ length: S.roster.length }, (_, i) => i + 1).filter((x) => !ranks.has(x));
    return `${m.ocr_status === 'failed' ? '<p class="badge bad">OCR gagal membaca screenshot. Isi manual dengan Tambah tim.</p>' : '<p class="badge warn">Draft Result: belum dikonfirmasi</p>'}
     ${miss.length ? `<div class="card err">Rank ${miss.join(', ')} belum ada di hasil baca (mungkin tidak tampil atau terpotong di screenshot). Unggah screenshot lanjutan, atau tambahkan manual.</div>` : ''}
     ${d.some((r) => r.partial) ? '<div class="card err">Ada baris yang terpotong di screenshot. Periksa nama dan kill barisnya.</div>' : ''}
     <div class="stack">${d.map((r, i) => `<div class="card" data-row="${i}"><div class="row"><label style="width:90px">Rank<input type="number" min="1" max="12" value="${r.rank}" data-f="rank"></label>
       <label style="flex:1;min-width:200px">Nama kapten ${badge(r)}<select data-f="captain"><option value="">Pilih kapten...</option>${caps().map((c) => `<option ${c === r.captain ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
       ${r.suggest ? `<button type="button" class="btn sm" data-use="${i}">Pakai ${esc(r.suggest)}</button>` : ''}<strong class="num">T.Kill ${total(r)}</strong><button type="button" class="btn sm danger" data-del="${i}" aria-label="Hapus baris">${ic('trash-2')}</button></div>
       <div class="grid c2" style="margin-top:.5rem">${r.players.map((p, j) => `<div class="row"><input data-p="${j}" data-f="pname" value="${esc(p.name)}" aria-label="Nama pemain ${j + 1}" style="flex:1"><input type="number" min="0" data-p="${j}" data-f="pkill" value="${p.kill ?? ''}" aria-label="Kill pemain ${j + 1}" style="width:80px;${p.kill == null ? 'border-color:var(--bad)' : ''}"></div>`).join('')}</div></div>`).join('')}</div>
     <div class="row" style="margin-top:1rem"><button class="btn" id="add">${ic('plus')} Tambah tim</button><label class="btn" style="flex-direction:row"><input type="file" id="more" accept="image/*" multiple hidden>${ic('image-plus')} Tambah screenshot lanjutan</label><button class="btn primary" id="conf">Konfirmasi hasil M${m.match_no}</button></div>`;
  };
  const confirmed = (m) => {
    const rs = R.filter((r) => r.match_no === m.match_no);
    return `<div class="scroll card"><table><thead><tr><th>Rank</th><th>Kapten</th><th>Booyah</th><th class="num">T.Kill</th><th class="num">Kill pt</th><th class="num">Placement pt</th><th class="num">Total</th><th></th></tr></thead><tbody>${rs.map((r) => `<tr><td>${r.rank}</td><td>${esc(r.captain)}</td><td>${r.booyah}</td><td class="num">${r.total_kill}</td><td class="num">${r.kill_point}</td><td class="num">${r.placement_point}</td><td class="num"><strong>${r.total_point}</strong></td><td><button class="btn sm" data-fix="${esc(r.captain)}">Koreksi</button></td></tr>`).join('')}</tbody></table></div>`;
  };
  const draw = async () => {
    const m = M.find((x) => x.match_no === tab), anyConf = M.some((x) => x.confirmed);
    const ov = anyConf ? await rpc('session_overall', { p_session: sid }) : [];
    const matchesConf = M.filter((x) => x.confirmed).map((x) => x.match_no), byCap = [...new Set(R.map((r) => r.captain))];
    app.innerHTML = `<div class="row" style="justify-content:space-between"><div><h1>${esc(S.tournament_name || 'Sesi analisis')}</h1><span class="muted">${MODE[S.mode]} · ${S.match_count} match · sesi ${esc(sid.slice(0, 8))}</span></div><span class="badge ${left() ? 'ok' : 'bad'}">Sisa koreksi: ${left()} dari 2</span></div>
     <div class="row" role="tablist" style="margin:1rem 0">${M.map((x) => `<button class="btn ${x.match_no === tab ? 'primary' : ''}" role="tab" aria-selected="${x.match_no === tab}" data-tab="${x.match_no}">M${x.match_no} · ${esc(x.map)} ${x.confirmed ? '✓' : ''}</button>`).join('')}</div>
     <div id="panel">${m.confirmed ? confirmed(m) : review(m)}</div>
     <h2 style="margin-top:2rem">Overall</h2>${ov.length ? `<div class="scroll card"><table><thead><tr><th>Rank</th><th>Kapten</th><th>Booyah</th><th class="num">T.Kill</th><th class="num">Placement</th><th class="num">Total</th>${matchesConf.map((n) => `<th class="num">M${n}</th>`).join('')}</tr></thead><tbody>${ov.map((r) => `<tr><td>${r.rank}</td><td>${esc(r.captain)}</td><td>${r.booyah}</td><td class="num">${r.total_kill}</td><td class="num">${r.placement_point}</td><td class="num"><strong>${r.total_point}</strong></td>${matchesConf.map((n) => `<td class="num">${R.find((x) => x.match_no === n && x.captain === r.captain)?.total_point ?? '-'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '<p class="muted">Belum ada match yang dikonfirmasi.</p>'}
     <h2 style="margin-top:2rem">Poster</h2>${T.length ? `<div class="row"><label>Template<select id="tpl">${T.map((t) => `<option value="${t.id}" ${t.id === S.template_id ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></label><label>Sumber data<select id="src"><option value="overall">Overall</option>${matchesConf.map((n) => `<option value="${n}">Match ${n}</option>`).join('')}</select></label><button class="btn" id="pv">Pratinjau</button><button class="btn primary" id="dl">${ic('download')} Download JPG</button></div><p><canvas id="poster" width="10" height="10" aria-label="Pratinjau poster"></canvas></p>` : '<p class="muted">Belum ada template aktif. Admin perlu mengunggahnya di Result Templates.</p>'}`;
    bind(ov);
  };
  const bind = (ov) => {
    document.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => { tab = +b.dataset.tab; draw(); }));
    const m = M.find((x) => x.match_no === tab), d = drafts[tab];
    if (!m.confirmed) {
      document.querySelectorAll('[data-row]').forEach((c) => c.addEventListener('change', (e) => {
        const r = d[+c.dataset.row], f = e.target.dataset.f; if (!f) return;
        if (f === 'rank') r.rank = +e.target.value; if (f === 'captain') { r.captain = e.target.value; r.status = r.captain ? (r.status === 'matched' ? 'matched' : 'manual') : r.status; }
        if (f === 'pname') r.players[+e.target.dataset.p].name = e.target.value;
        if (f === 'pkill') r.players[+e.target.dataset.p].kill = e.target.value === '' ? null : parseInt(e.target.value, 10);
        draw();
      }));
      document.querySelectorAll('[data-use]').forEach((b) => (b.onclick = () => { const r = d[+b.dataset.use]; r.captain = r.suggest; r.status = 'manual'; draw(); }));
      document.querySelectorAll('[data-del]').forEach((b) => (b.onclick = () => { d.splice(+b.dataset.del, 1); draw(); }));
      document.getElementById('add').onclick = () => { const used = new Set(d.map((r) => r.rank)); let n = 1; while (used.has(n) && n < 12) n++; d.push({ rank: n, status: 'manual', captain: '', suggest: '', players: Array.from({ length: 4 }, () => ({ name: '', kill: null })) }); draw(); };
      document.getElementById('more').onchange = async (e) => {
        try { geo ??= await loadGeometry(); const rs = []; for (const f of e.target.files) rs.push(await analyzeScreenshot(f, geo)); const old = m.ocr_raw?.teams ?? [];
          await rpc('set_ocr_result', { p_session: sid, p_match: tab, p_status: 'review', p_paths: m.screenshot_path ? JSON.parse(m.screenshot_path) : [], p_raw: { teams: mergeShots([{ teams: old }, ...rs]) } });
          delete drafts[tab]; await load(); draw(); } catch (err) { toast(err.message, true); }
      };
      document.getElementById('conf').onclick = async () => {
        const bad = d.find((r) => !r.captain || r.players.some((p) => !Number.isInteger(p.kill) || p.kill < 0)); if (bad) return toast(`Rank ${bad.rank}: kapten atau kill belum lengkap.`, true);
        if (new Set(d.map((r) => r.captain)).size !== d.length) return toast('Ada kapten yang dipakai dua kali.', true);
        if (new Set(d.map((r) => r.rank)).size !== d.length) return toast('Ada ranking yang kembar.', true);
        const miss = S.roster.length - d.length; if (miss > 0 && !confirm(`${miss} tim dari roster belum ada di hasil. Tetap konfirmasi?`)) return;
        try { await rpc('save_match_results', { p_session: sid, p_match: tab, p_teams: d.map((r) => ({ rank: r.rank, captain: r.captain, players: r.players })) }); await load(); toast('Hasil match tersimpan.'); draw(); } catch (err) { toast(err.message, true); }
      };
    } else document.querySelectorAll('[data-fix]').forEach((b) => (b.onclick = () => fix(b.dataset.fix)));
    if (T.length) {
      const make = async () => {
        const t = T.find((x) => x.id === document.getElementById('tpl').value), srcv = document.getElementById('src').value;
        const rows = (srcv === 'overall' ? ov : R.filter((r) => r.match_no === +srcv)).map((r) => ({ rank: Number(r.rank), captain: r.captain, booyah: Number(r.booyah), total_kill: Number(r.total_kill), placement_point: Number(r.placement_point), total_point: Number(r.total_point) }));
        const base = await img(sb.storage.from('templates').getPublicUrl(t.image_path).data.publicUrl);
        const logo = S.logo_path ? await img(sb.storage.from('logos').getPublicUrl(S.logo_path).data.publicUrl) : null;
        const cv = document.getElementById('poster'); await renderPoster(cv, base, t.config, rows, { logo, instagram: S.instagram, tiktok: S.tiktok, hideSocial: S.hide_social }); return cv;
      };
      document.getElementById('tpl').onchange = (e) => rpc('set_session_assets', { p_session: sid, p_logo: null, p_template: e.target.value });
      const run = (fn) => async () => { try { fn(await make()); } catch (err) { toast('Poster gagal: ' + err.message, true); } };
      const dlf = (cv) => cv.toBlob((b) => Object.assign(document.createElement('a'), { href: URL.createObjectURL(b), download: `vyron-${sid.slice(0, 8)}.jpg` }).click(), 'image/jpeg', 0.95);
      document.getElementById('pv').onclick = run(() => {}); document.getElementById('dl').onclick = run(dlf);
      if (qs.get('dl') && ov.length) { qs.delete('dl'); run(dlf)(); }
    }
  };
  const fix = (cap) => {
    const r = R.find((x) => x.match_no === tab && x.captain === cap);
    dlg.innerHTML = `<form method="dialog" class="stack" id="cf"><h3>Koreksi ${esc(cap)}</h3><p class="muted">Sisa koreksi sesi: ${left()}. Satu pengiriman dihitung satu koreksi.</p>
     <label>Nama kapten<select name="captain">${caps().map((c) => `<option ${c === cap ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
     <label>Ranking<input name="rank" type="number" min="1" max="12" value="${r.rank}"></label><label>Total kill<input name="total_kill" type="number" min="0" value="${r.total_kill}"></label><label>Booyah<input name="booyah" type="number" min="0" value="${r.booyah}"></label>
     <div class="row"><button class="btn primary" value="ok">Simpan koreksi</button><button class="btn" value="x" formnovalidate>Batal</button></div></form>`;
    dlg.showModal();
    document.getElementById('cf').onsubmit = async (e) => {
      if (e.submitter?.value !== 'ok') return; e.preventDefault(); const f = new FormData(e.target), ch = {};
      if (f.get('captain') !== cap) ch.captain = f.get('captain');
      for (const k of ['rank', 'total_kill', 'booyah']) if (+f.get(k) !== r[k]) ch[k] = +f.get(k);
      if (!Object.keys(ch).length) return dlg.close();
      try { await rpc('apply_correction', { p_session: sid, p_match: tab, p_captain: cap, p_changes: ch }); dlg.close(); await load(); toast('Koreksi tersimpan.'); draw(); } catch (err) { toast(err.message, true); }
    };
  };
  await draw();
};
views.admin = (seg) => renderAdmin(seg[1] ?? 'overview', app);

document.addEventListener('click', (e) => { const b = e.target.closest('[data-scroll]'); if (b) document.getElementById(b.dataset.scroll)?.scrollIntoView(); });
views.help = async () => {
  app.innerHTML = `<h1>Help AI</h1><div class="card stack"><div><span class="badge warn">Temporarily Unavailable</span></div><p class="muted">Help AI belum aktif.</p><h3>Integrasi sosial media</h3><p class="muted">Instagram dan TikTok: Temporarily Unavailable. Username tetap bisa dicetak di poster tanpa integrasi.</p></div>`;
};
async function route() {
  if (!configured) { document.body.classList.add('pub'); nav.innerHTML = ''; app.innerHTML = '<div class="card"><h2>Supabase belum diisi</h2><p>Isi <code>SUPABASE_URL</code> dan <code>SUPABASE_ANON_KEY</code> di <code>web/js/config.js</code>, jalankan 001_schema.sql dan 002_app.sql, lalu muat ulang.</p></div>'; return; }
  const { data: { session } } = await sb.auth.getSession();
  me = session ? { user: session.user, profile: await q(sb.from('profiles').select('*').eq('id', session.user.id).single()) } : null;
  const [path, query] = location.hash.slice(1).split('?'), seg = path.split('/').filter(Boolean), name = seg[0] || 'landing';
  if (['home', 'new', 'session', 'history', 'account', 'admin', 'help'].includes(name) && !me) { location.hash = '#/login'; return; }
  if (name === 'admin' && me.profile.role !== 'ADMIN') { location.hash = '#/home'; return; }
  renderNav();
  try { await (views[name] ?? views.landing)(seg, new URLSearchParams(query)); } catch (e) { app.innerHTML = `<div class="card err">${esc(e.message)}</div>`; }
  window.lucide?.createIcons(); app.focus({ preventScroll: true });
}
window.addEventListener('hashchange', route); route();
