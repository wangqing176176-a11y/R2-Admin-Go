-- Apply after the existing QingDock schema, BEFORE deploying account security.
-- All session operations are scoped to the authenticated user's Supabase Auth session.
begin;
create or replace function public.app_check_auth_session(p_user uuid, p_session uuid, p_aal text)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when not exists (select 1 from auth.sessions s where s.id = p_session and s.user_id = p_user
      and (s.not_after is null or s.not_after > now())) then 'revoked'
    when coalesce(p_aal, '') <> 'aal2' and exists (
      select 1 from auth.mfa_factors f where f.user_id = p_user and f.status = 'verified'
    ) then 'mfa_required'
    else 'ok' end;
$$;
revoke all on function public.app_check_auth_session(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.app_check_auth_session(uuid, uuid, text) to service_role;

-- The same check for direct authenticated database / Realtime requests.
create or replace function public.app_auth_session_allowed()
returns boolean language sql stable security definer set search_path = '' as $$
  select public.app_check_auth_session(auth.uid(), (auth.jwt()->>'session_id')::uuid, auth.jwt()->>'aal') = 'ok';
$$;
revoke all on function public.app_auth_session_allowed() from public, anon;
grant execute on function public.app_auth_session_allowed() to authenticated;

do $$
declare target text;
begin
  foreach target in array array[
    'public.app_user_profiles','public.app_teams','public.app_team_members','public.app_member_permissions',
    'public.app_permission_requests','public.app_permission_review_hides','public.app_messages',
    'public.app_announcements','public.app_announcement_receipts','public.app_file_editor_presence',
    'public.user_r2_buckets','public.user_r2_shares','public.user_r2_audit_logs','public.user_r2_folder_locks',
    'public.user_r2_favorites','public.user_r2_recycle_bin','realtime.messages'
  ] loop
    if to_regclass(target) is not null then
      execute format('drop policy if exists app_require_valid_session on %s', target);
      execute format('create policy app_require_valid_session on %s as restrictive for all to authenticated using ((select public.app_auth_session_allowed())) with check ((select public.app_auth_session_allowed()))', target);
    end if;
  end loop;
end $$;

create or replace function public.app_list_login_devices(p_user uuid)
returns table (id uuid, user_agent text, ip text, created_at timestamptz, last_active_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select s.id, s.user_agent::text, s.ip::text, s.created_at,
    greatest(s.created_at, s.updated_at, s.refreshed_at)
  from auth.sessions s where s.user_id = p_user and (s.not_after is null or s.not_after > now())
  order by greatest(s.created_at, s.updated_at, s.refreshed_at) desc;
$$;
revoke all on function public.app_list_login_devices(uuid) from public, anon, authenticated;
grant execute on function public.app_list_login_devices(uuid) to service_role;

create or replace function public.app_revoke_login_devices(p_user uuid, p_current uuid, p_target uuid default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare removed integer;
begin
  if not exists(select 1 from auth.sessions s where s.id = p_current and s.user_id = p_user) then
    raise exception 'invalid current session';
  end if;
  -- Delete refresh tokens explicitly as well as sessions. Already-issued JWTs
  -- are rejected by the session guard even before their expiration.
  delete from auth.refresh_tokens r using auth.sessions s
    where r.session_id = s.id and s.user_id = p_user and s.id <> p_current
      and (p_target is null or s.id = p_target);
  delete from auth.sessions s where s.user_id = p_user and s.id <> p_current
    and (p_target is null or s.id = p_target);
  get diagnostics removed = row_count;
  return removed;
end;
$$;
revoke all on function public.app_revoke_login_devices(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.app_revoke_login_devices(uuid, uuid, uuid) to service_role;

commit;
