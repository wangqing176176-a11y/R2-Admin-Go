-- Optional cleanup for projects that installed QingDock's former security email feature.
-- Run after deploying the version without the email feature.
-- Only QingDock notification triggers/functions are removed. Supabase Auth's
-- built-in registration/recovery emails, login sessions and MFA are untouched.
begin;
drop trigger if exists qingdock_security_new_session on auth.sessions;
drop trigger if exists qingdock_security_password_change on auth.users;
drop trigger if exists qingdock_security_mfa_change on auth.mfa_factors;
drop function if exists public.app_security_auth_event();
drop function if exists public.app_queue_security_email(uuid, text, text);
drop function if exists public.app_security_email_available();
-- Disable legacy preferences without destroying any prior account data.
do $$
begin
  if to_regclass('public.app_account_security') is not null then
    update public.app_account_security set email_notifications = false where email_notifications;
  end if;
end $$;
commit;
