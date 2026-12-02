-- VYRON tahap 3: profil otomatis, simpan hasil di server, overall, storage, tabel admin, log perubahan admin.
alter table analysis_sessions add column if not exists logo_path text;

create function handle_new_user() returns trigger language plpgsql security definer as $$
begin
  insert into profiles (id, email, username)
  values (new.id, new.email, coalesce(nullif(new.raw_user_meta_data->>'username',''), split_part(new.email,'@',1)) || '_' || substr(new.id::text,1,4));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

create table announcements (id bigserial primary key, title text not null, body text, active boolean not null default true, created_at timestamptz not null default now());
create table pricing_plans (role app_role primary key, price_text text, features text);   -- price_text NULL = belum diisi
create table system_settings (key text primary key, value jsonb not null);
create table transactions (id bigserial primary key, user_id uuid references profiles on delete set null, amount numeric, note text, created_at timestamptz not null default now());
insert into pricing_plans (role) values ('FREE'),('PLUS'),('PREMIUM');
insert into system_settings values ('help_ai_enabled','false'),('social_integrations_enabled','false');
alter table announcements enable row level security; alter table pricing_plans enable row level security;
alter table system_settings enable row level security; alter table transactions enable row level security;
create policy an_read on announcements for select using (active or is_admin());
create policy an_admin on announcements for all using (is_admin()) with check (is_admin());
create policy pr_read on pricing_plans for select using (true);
create policy pr_admin on pricing_plans for all using (is_admin()) with check (is_admin());
create policy ss_read on system_settings for select using (true);
create policy ss_admin on system_settings for all using (is_admin()) with check (is_admin());
create policy tx_admin on transactions for all using (is_admin()) with check (is_admin());

create function log_admin_change() returns trigger language plpgsql security definer as $$
begin
  insert into activity_logs (actor_id, action, detail)
  values (auth.uid(), tg_op || ':' || tg_table_name, case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end);
  return coalesce(new, old);
end $$;
create trigger lg_t after insert or update or delete on templates for each row execute function log_admin_change();
create trigger lg_q after insert or update or delete on plan_quotas for each row execute function log_admin_change();
create trigger lg_p after update on point_config for each row execute function log_admin_change();
create trigger lg_r after insert or update or delete on pricing_plans for each row execute function log_admin_change();
create trigger lg_s after insert or update or delete on system_settings for each row execute function log_admin_change();
create trigger lg_a after insert or update or delete on announcements for each row execute function log_admin_change();

create function admin_set_role(p_user uuid, p_role app_role) returns void language plpgsql security definer as $$
begin
  if not is_admin() then raise exception 'Akses ditolak.'; end if;
  update profiles set role = p_role where id = p_user;
  insert into activity_logs (actor_id, action, detail) values (auth.uid(), 'role_change', jsonb_build_object('user', p_user, 'role', p_role));
end $$;

create function set_session_assets(p_session uuid, p_logo text, p_template uuid) returns void language sql security definer as $$
  update analysis_sessions set logo_path = coalesce(p_logo, logo_path), template_id = coalesce(p_template, template_id)
  where id = p_session and user_id = auth.uid();
$$;

create function set_ocr_result(p_session uuid, p_match int, p_status text, p_paths jsonb, p_raw jsonb) returns void language sql security definer as $$
  update session_matches set ocr_status = p_status, screenshot_path = p_paths::text, ocr_raw = p_raw
  where session_id = p_session and match_no = p_match and exists (select 1 from analysis_sessions s where s.id = p_session and s.user_id = auth.uid());
$$;

-- Hasil match disimpan dan dihitung di server. Angka poin dari browser tidak dipercaya; browser hanya mengirim ranking, kapten, dan kill per pemain.
create function save_match_results(p_session uuid, p_match int, p_teams jsonb) returns void language plpgsql security definer as $$
declare s analysis_sessions; c point_config; m session_matches; t jsonb; rk int; cap text; kl int; pp numeric; bo int; seen int[] := '{}';
begin
  select * into s from analysis_sessions where id = p_session and user_id = auth.uid() for update;
  if s.id is null then raise exception 'Sesi tidak ditemukan.'; end if;
  select * into m from session_matches where session_id = p_session and match_no = p_match for update;
  if m.match_no is null then raise exception 'Match tidak ada.'; end if;
  if m.confirmed then raise exception 'Hasil match sudah dikonfirmasi. Gunakan koreksi.'; end if;
  select * into c from point_config where id = 1;
  delete from team_results where session_id = p_session and match_no = p_match;
  for t in select value from jsonb_array_elements(p_teams) loop
    rk := (t->>'rank')::int; cap := t->>'captain';
    if rk is null or rk not between 1 and 12 then raise exception 'Ranking tidak valid.'; end if;
    if rk = any(seen) then raise exception 'Ranking % terduplikasi.', rk; end if;
    seen := seen || rk;
    if not exists (select 1 from jsonb_array_elements(s.roster) r where r->>'captain' = cap) then raise exception 'Kapten "%" tidak ada di roster.', cap; end if;
    if exists (select 1 from jsonb_array_elements(t->'players') p where coalesce((p->>'kill')::int, -1) < 0) then raise exception 'Kill pemain belum lengkap untuk %.', cap; end if;
    select coalesce(sum((p->>'kill')::int), 0) into kl from jsonb_array_elements(t->'players') p;
    pp := coalesce((c.placement->>rk::text)::numeric, 0); bo := case when rk = 1 then 1 else 0 end;
    insert into team_results (session_id, match_no, captain, rank, total_kill, kill_point, placement_point, total_point, booyah, players)
    values (p_session, p_match, cap, rk, kl, kl * c.kill_point, pp,
            kl * c.kill_point + pp + case when c.booyah_bonus_enabled then bo * c.booyah_bonus else 0 end, bo, t->'players');
  end loop;
  update session_matches set confirmed = true, ocr_status = 'confirmed' where session_id = p_session and match_no = p_match;
end $$;

create function session_overall(p_session uuid)
returns table (captain text, rank int, total_kill bigint, placement_point numeric, total_point numeric, booyah bigint)
language plpgsql security definer as $$
begin
  if not exists (select 1 from analysis_sessions s where s.id = p_session and (s.user_id = auth.uid() or is_admin())) then raise exception 'Akses ditolak.'; end if;
  return query
    select r.captain, (row_number() over (order by sum(r.total_point) desc, sum(r.total_kill) desc, sum(r.booyah) desc))::int,
           sum(r.total_kill), sum(r.placement_point), sum(r.total_point), sum(r.booyah)
    from team_results r where r.session_id = p_session group by r.captain
    order by 2;
end $$;

-- Storage
insert into storage.buckets (id, name, public) values ('screenshots','screenshots',false), ('logos','logos',true), ('templates','templates',true) on conflict do nothing;
create policy st_own_ins on storage.objects for insert to authenticated with check (bucket_id in ('screenshots','logos') and (storage.foldername(name))[1] = auth.uid()::text);
create policy st_own_sel on storage.objects for select to authenticated using (bucket_id = 'screenshots' and ((storage.foldername(name))[1] = auth.uid()::text or is_admin()));
create policy st_tpl_read on storage.objects for select using (bucket_id in ('templates','logos'));
create policy st_tpl_admin on storage.objects for all to authenticated using (bucket_id = 'templates' and is_admin()) with check (bucket_id = 'templates' and is_admin());
