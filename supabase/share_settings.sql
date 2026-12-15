-- Existing installations: run once in the Supabase SQL editor before deploying.
-- A NULL policy preserves the original permissions and visibility of existing links.
alter table public.user_r2_shares
  add column if not exists share_settings jsonb;
notify pgrst, 'reload schema';
