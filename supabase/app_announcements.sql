-- Login announcements. Run after app_rbac.sql for existing installations.
create table if not exists public.app_announcements (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.app_teams(id) on delete cascade,
  created_by uuid references auth.users(id) on delete set null,
  revision integer not null default 1 check (revision > 0),
  status text not null default 'draft' check (status in ('draft', 'published')),
  config jsonb not null check (jsonb_typeof(config) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, team_id)
);
create index if not exists app_announcements_team_idx on public.app_announcements(team_id, status, updated_at desc);
create table if not exists public.app_announcement_receipts (
  announcement_id uuid not null,
  team_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  revision integer not null check (revision > 0),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  acknowledged_at timestamptz,
  primary key (announcement_id, user_id, revision),
  foreign key (announcement_id, team_id) references public.app_announcements(id, team_id) on delete cascade
);
create index if not exists app_announcement_receipts_user_idx on public.app_announcement_receipts(team_id, user_id);
alter table public.app_announcements enable row level security;
alter table public.app_announcement_receipts enable row level security;
-- All access goes through authenticated, team-scoped route handlers. Clients
-- cannot forge receipts or read announcements addressed to other recipients.
revoke all on public.app_announcements, public.app_announcement_receipts from anon, authenticated;
grant all on public.app_announcements, public.app_announcement_receipts to service_role;

create or replace function public.record_announcement_receipt(p_announcement_id uuid, p_team_id uuid, p_user_id uuid, p_revision integer, p_acknowledge boolean)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  -- Lock the version while recording; a concurrent edit/unpublish cannot leave
  -- an acknowledgement against a different published version.
  perform 1 from public.app_announcements where id = p_announcement_id and team_id = p_team_id and revision = p_revision and status = 'published' for share;
  if not found then return false; end if;
  insert into public.app_announcement_receipts(announcement_id, team_id, user_id, revision, acknowledged_at)
  values(p_announcement_id, p_team_id, p_user_id, p_revision, case when p_acknowledge then now() else null end)
  on conflict (announcement_id, user_id, revision) do update
    set last_seen_at = greatest(app_announcement_receipts.last_seen_at, excluded.last_seen_at),
        acknowledged_at = coalesce(app_announcement_receipts.acknowledged_at, excluded.acknowledged_at);
  return true;
end $$;
revoke all on function public.record_announcement_receipt(uuid, uuid, uuid, integer, boolean) from public, anon, authenticated;
grant execute on function public.record_announcement_receipt(uuid, uuid, uuid, integer, boolean) to service_role;
notify pgrst, 'reload schema';
