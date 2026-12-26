-- Personal history visibility only. Keep the shared request available for review.
alter table public.app_permission_requests
  add column if not exists requester_hidden boolean not null default false;

-- Each reviewer manages their own processed list. Requests and receipts stay intact.
create table if not exists public.app_permission_review_hides (
  reviewer_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null references public.app_permission_requests(id) on delete cascade,
  primary key (reviewer_id, request_id)
);
alter table public.app_permission_review_hides enable row level security;
revoke all on public.app_permission_review_hides from public, anon, authenticated;
grant select, insert on public.app_permission_review_hides to service_role;

create or replace function public.clear_permission_reviews(
  p_team_id uuid, p_reviewer_id uuid, p_filter text, p_request_id uuid
) returns integer language sql security invoker set search_path = public as $$
  with hidden as (
    insert into public.app_permission_review_hides (reviewer_id, request_id)
    select p_reviewer_id, id from public.app_permission_requests
    where team_id = p_team_id and status in ('approved', 'rejected', 'canceled')
      and ((p_filter = 'single' and id = p_request_id)
        or (p_filter = 'approved' and status = 'approved')
        or p_filter = 'all')
    on conflict do nothing
    returning 1
  )
  select count(*)::integer from hidden;
$$;
revoke all on function public.clear_permission_reviews(uuid, uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.clear_permission_reviews(uuid, uuid, text, uuid) to service_role;
notify pgrst, 'reload schema';
