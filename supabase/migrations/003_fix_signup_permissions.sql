-- Perbaiki signup: trigger Auth berjalan dengan search_path milik service Auth.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.profiles (id, email, username)
  values (
    new.id,
    new.email,
    coalesce(nullif(trim(new.raw_user_meta_data->>'username'), ''), 'user') || '_' || substr(new.id::text, 1, 4)
  );
  return new;
end $$;

-- Fungsi SECURITY DEFINER harus memakai schema public secara eksplisit.
alter function public.is_admin() set search_path = public, pg_temp;
alter function public.start_analysis(text, int, text, text, text, boolean, jsonb, text[]) set search_path = public, pg_temp;
alter function public.apply_correction(uuid, int, text, jsonb) set search_path = public, pg_temp;
alter function public.admin_adjust_credit(uuid, int, text) set search_path = public, pg_temp;
alter function public.admin_set_role(uuid, app_role) set search_path = public, pg_temp;
alter function public.set_session_assets(uuid, text, uuid) set search_path = public, pg_temp;
alter function public.set_ocr_result(uuid, int, text, jsonb, jsonb) set search_path = public, pg_temp;
alter function public.save_match_results(uuid, int, jsonb) set search_path = public, pg_temp;
alter function public.session_overall(uuid) set search_path = public, pg_temp;

-- Hak akses PostgREST untuk frontend.
grant usage on schema public to anon, authenticated;
grant select on public.pricing_plans, public.plan_quotas, public.point_config, public.announcements, public.templates to anon, authenticated;
grant select on public.profiles, public.analysis_sessions, public.session_matches, public.team_results, public.corrections, public.credit_ledger, public.activity_logs, public.pricing_plans, public.plan_quotas, public.point_config, public.announcements, public.system_settings, public.templates to authenticated;
grant execute on function public.start_analysis(text, int, text, text, text, boolean, jsonb, text[]) to authenticated;
grant execute on function public.apply_correction(uuid, int, text, jsonb) to authenticated;
grant execute on function public.admin_adjust_credit(uuid, int, text) to authenticated;
grant execute on function public.admin_set_role(uuid, app_role) to authenticated;
grant execute on function public.set_session_assets(uuid, text, uuid) to authenticated;
grant execute on function public.set_ocr_result(uuid, int, text, jsonb, jsonb) to authenticated;
grant execute on function public.save_match_results(uuid, int, jsonb) to authenticated;
grant execute on function public.session_overall(uuid) to authenticated;
