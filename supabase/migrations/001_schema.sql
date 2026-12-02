-- VYRON schema. Jalankan di Supabase SQL Editor. Semua aturan credit, kuota, dan koreksi dijaga di sini, bukan di browser.
create type app_role as enum ('ADMIN','FREE','PLUS','PREMIUM');

create table profiles (
  id uuid primary key references auth.users on delete cascade,
  username text unique not null,
  email text,
  role app_role not null default 'FREE',
  credit int not null default 0 check (credit >= 0),
  created_at timestamptz not null default now()
);

-- Kuota per paket, diubah admin. FREE: 2 proses/hari, 3 hari aktif/bulan. NULL = tidak dibatasi oleh kolom itu.
create table plan_quotas (
  role app_role primary key,
  daily_limit int, active_days_per_month int, uses_credit boolean not null default false
);
insert into plan_quotas values ('FREE',2,3,false),('PLUS',null,null,true),('PREMIUM',null,null,true),('ADMIN',null,null,false);

-- Aturan poin, diubah admin. Tidak ada angka poin di frontend.
create table point_config (
  id int primary key default 1 check (id = 1),
  kill_point numeric not null default 1,
  placement jsonb not null default '{"1":12,"2":9,"3":8,"4":7,"5":6,"6":5,"7":4,"8":3,"9":2,"10":1,"11":0,"12":0}',
  booyah_bonus_enabled boolean not null default false,
  booyah_bonus numeric not null default 0
);
insert into point_config default values;

create table templates (
  id uuid primary key default gen_random_uuid(),
  name text not null, sort_order int not null default 0, active boolean not null default true,
  image_path text not null, config jsonb not null  -- ukuran, kolom, baris, header_overrides, logo, social
);

create table analysis_sessions (
  id uuid primary key default gen_random_uuid(),   -- session ID stabil
  user_id uuid not null references profiles on delete cascade,
  mode text not null check (mode in ('FAST_TOURNAMENT','SCRIM')),
  match_count int not null check (match_count between 3 and 6),
  tournament_name text, instagram text, tiktok text, hide_social boolean not null default false,
  roster jsonb not null,                      -- [{captain, players:[..]}], maks 12
  template_id uuid references templates,
  corrections_used int not null default 0 check (corrections_used between 0 and 2),
  created_at timestamptz not null default now()
);

create table session_matches (
  session_id uuid references analysis_sessions on delete cascade,
  match_no int check (match_no between 1 and 6),
  map text not null check (map in ('Bermuda','Purgatory','Kalahari','Nexttera','Solara')),
  screenshot_path text, ocr_status text not null default 'pending', ocr_raw jsonb, confirmed boolean not null default false,
  primary key (session_id, match_no)
);

create table team_results (
  session_id uuid, match_no int, captain text not null,
  rank int check (rank between 1 and 12), total_kill int not null default 0,
  kill_point numeric not null default 0, placement_point numeric not null default 0, total_point numeric not null default 0,
  booyah int not null default 0, unmatched boolean not null default false, players jsonb,
  primary key (session_id, match_no, captain),
  foreign key (session_id, match_no) references session_matches on delete cascade
);

create table corrections (
  id bigserial primary key, session_id uuid references analysis_sessions on delete cascade,
  user_id uuid, changes jsonb not null, created_at timestamptz not null default now()
);
create table credit_ledger (
  id bigserial primary key, user_id uuid references profiles on delete cascade, delta int not null,
  reason text not null, admin_id uuid, session_id uuid, balance_after int, created_at timestamptz not null default now()
);
create table activity_logs (
  id bigserial primary key, actor_id uuid, action text not null, detail jsonb, created_at timestamptz not null default now()
);

create function is_admin() returns boolean language sql security definer stable as
$$ select exists (select 1 from profiles where id = auth.uid() and role = 'ADMIN') $$;

-- RLS: user hanya membaca miliknya. Tidak ada policy INSERT/UPDATE untuk user; semua tulis lewat fungsi di bawah.
alter table profiles enable row level security;          alter table analysis_sessions enable row level security;
alter table session_matches enable row level security;   alter table team_results enable row level security;
alter table corrections enable row level security;       alter table credit_ledger enable row level security;
alter table templates enable row level security;         alter table plan_quotas enable row level security;
alter table point_config enable row level security;      alter table activity_logs enable row level security;

create policy p_own on profiles for select using (id = auth.uid() or is_admin());
create policy s_own on analysis_sessions for select using (user_id = auth.uid() or is_admin());
create policy m_own on session_matches for select using (exists (select 1 from analysis_sessions s where s.id = session_id and (s.user_id = auth.uid() or is_admin())));
create policy r_own on team_results for select using (exists (select 1 from analysis_sessions s where s.id = session_id and (s.user_id = auth.uid() or is_admin())));
create policy c_own on corrections for select using (user_id = auth.uid() or is_admin());
create policy l_own on credit_ledger for select using (user_id = auth.uid() or is_admin());
create policy t_read on templates for select using (active or is_admin());
create policy q_read on plan_quotas for select using (true);
create policy pc_read on point_config for select using (true);
create policy a_admin on activity_logs for select using (is_admin());
create policy t_admin on templates for all using (is_admin()) with check (is_admin());
create policy q_admin on plan_quotas for all using (is_admin()) with check (is_admin());
create policy pc_admin on point_config for update using (is_admin());

-- Buat analisis baru: cek kuota lalu potong credit, atomik. Hanya jalur ini yang memotong credit.
create function start_analysis(p_mode text, p_count int, p_name text, p_ig text, p_tt text, p_hide boolean, p_roster jsonb, p_maps text[])
returns uuid language plpgsql security definer as $$
declare u profiles; q plan_quotas; sid uuid; d int; m int; n int;
begin
  select * into u from profiles where id = auth.uid() for update;
  if u.id is null then raise exception 'Tidak terautentikasi.'; end if;
  if jsonb_array_length(p_roster) > 12 then raise exception 'Maksimal 12 tim.'; end if;
  if array_length(p_maps,1) <> p_count then raise exception 'Jumlah map harus sama dengan jumlah match.'; end if;
  select * into q from plan_quotas where role = u.role;
  if u.role <> 'ADMIN' then
    if q.daily_limit is not null then
      select count(*) into d from analysis_sessions where user_id = u.id and created_at::date = current_date;
      if d >= q.daily_limit then raise exception 'Kuota harian habis.'; end if;
    end if;
    if q.active_days_per_month is not null then
      select count(distinct created_at::date) into m from analysis_sessions
        where user_id = u.id and date_trunc('month', created_at) = date_trunc('month', now());
      if m >= q.active_days_per_month and not exists (select 1 from analysis_sessions where user_id = u.id and created_at::date = current_date)
        then raise exception 'Kuota hari aktif bulan ini habis.'; end if;
    end if;
    if q.uses_credit then
      if u.credit < 1 then raise exception 'Credit tidak cukup.'; end if;
      update profiles set credit = credit - 1 where id = u.id;
    end if;
  end if;
  insert into analysis_sessions (user_id, mode, match_count, tournament_name, instagram, tiktok, hide_social, roster)
    values (u.id, p_mode, p_count, p_name, p_ig, p_tt, p_hide, p_roster) returning id into sid;
  for n in 1..p_count loop insert into session_matches (session_id, match_no, map) values (sid, n, p_maps[n]); end loop;
  if q.uses_credit and u.role <> 'ADMIN' then
    insert into credit_ledger (user_id, delta, reason, session_id, balance_after) values (u.id, -1, 'analysis', sid, u.credit - 1);
  end if;
  return sid;
end $$;

-- Koreksi: 1 pengiriman = 1 koreksi (boleh memuat beberapa field). Maksimal 2 per sesi, dikunci di baris sesi. Tidak menyentuh credit.
create function apply_correction(p_session uuid, p_match int, p_captain text, p_changes jsonb)
returns void language plpgsql security definer as $$
declare s analysis_sessions; c point_config; r team_results; rk int; kl int; by int;
begin
  select * into s from analysis_sessions where id = p_session and user_id = auth.uid() for update;
  if s.id is null then raise exception 'Sesi tidak ditemukan.'; end if;
  if s.corrections_used >= 2 then raise exception 'Batas koreksi sesi ini telah tercapai.'; end if;
  select * into c from point_config where id = 1;
  select * into r from team_results where session_id = p_session and match_no = p_match and captain = p_captain for update;
  if r.captain is null then raise exception 'Tim tidak ditemukan.'; end if;
  rk := coalesce((p_changes->>'rank')::int, r.rank);
  kl := coalesce((p_changes->>'total_kill')::int, r.total_kill);
  by := coalesce((p_changes->>'booyah')::int, r.booyah);
  if rk not between 1 and 12 or kl < 0 or by < 0 then raise exception 'Nilai koreksi tidak valid.'; end if;
  update team_results set rank = rk, total_kill = kl, booyah = by,
    kill_point = kl * c.kill_point, placement_point = coalesce((c.placement->>rk::text)::numeric, 0),
    total_point = kl * c.kill_point + coalesce((c.placement->>rk::text)::numeric, 0)
      + case when c.booyah_bonus_enabled then by * c.booyah_bonus else 0 end,
    captain = coalesce(p_changes->>'captain', captain), unmatched = false
  where session_id = p_session and match_no = p_match and captain = p_captain;
  insert into corrections (session_id, user_id, changes) values (p_session, auth.uid(), jsonb_build_object('match', p_match, 'captain', p_captain, 'changes', p_changes, 'before', to_jsonb(r)));
  update analysis_sessions set corrections_used = corrections_used + 1 where id = p_session;
end $$;

-- Admin tambah/kurangi credit. Alasan wajib, saldo tidak boleh minus, tercatat di ledger dan activity log.
create function admin_adjust_credit(p_user uuid, p_delta int, p_reason text)
returns int language plpgsql security definer as $$
declare nb int;
begin
  if not is_admin() then raise exception 'Akses ditolak.'; end if;
  if coalesce(trim(p_reason),'') = '' then raise exception 'Alasan wajib diisi.'; end if;
  update profiles set credit = credit + p_delta where id = p_user and credit + p_delta >= 0 returning credit into nb;
  if nb is null then raise exception 'Saldo tidak boleh minus atau user tidak ada.'; end if;
  insert into credit_ledger (user_id, delta, reason, admin_id, balance_after) values (p_user, p_delta, p_reason, auth.uid(), nb);
  insert into activity_logs (actor_id, action, detail) values (auth.uid(), 'credit_adjust', jsonb_build_object('user', p_user, 'delta', p_delta, 'reason', p_reason));
  return nb;
end $$;
