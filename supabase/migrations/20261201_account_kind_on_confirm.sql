-- Student status from a confirmed email only. Run after 20261130_prelaunch_security.sql. Safe to run more than once.
--
-- Before: an account became 'student' the moment its auth.users row was inserted, before the email was confirmed, so
-- with password sign-up anyone could claim someone@school.edu. Now (this also needs "Confirm email" switched ON in
-- Supabase Auth: with it off, Supabase marks every email confirmed at sign-up and nothing here can tell):
-- 1. A new account is 'unverified' until its email is confirmed.
-- 2. When the email is confirmed (or changes and is confirmed again), the kind is set from that email: a school email
--    makes a student, any other email makes the account unverified. Landlords keep their kind: an admin grants it after
--    an ownership check, and it doesn't depend on the email.

create or replace function public.create_account_for_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  k text := case when new.email_confirmed_at is not null then public.kind_for_email(new.email) else 'unverified' end;
begin
  insert into public.accounts (user_id, email_domain, kind, verified_at)
  values (new.id, lower(split_part(new.email, '@', 2)), k, case when k = 'unverified' then null else now() end)
  on conflict (user_id) do nothing;
  return new;
end $$;

create or replace function public.sync_account_kind() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  k text;
begin
  if new.email_confirmed_at is null then
    return new;
  end if;
  if old.email_confirmed_at is not null and new.email is not distinct from old.email then
    return new; -- nothing about the email changed
  end if;
  k := public.kind_for_email(new.email);
  update public.accounts
     set email_domain = lower(split_part(new.email, '@', 2)),
         kind = case when kind = 'landlord' then kind else k end,
         verified_at = case when kind = 'landlord' then verified_at
                            when k = 'student' then coalesce(verified_at, now())
                            else null end
   where user_id = new.id;
  return new;
end $$;

-- 3. Existing accounts made 'student' before their email was confirmed go back to unverified (they become students
--    again the moment they confirm).
update public.accounts a
   set kind = 'unverified', verified_at = null
  from auth.users u
 where u.id = a.user_id and a.kind = 'student' and u.email_confirmed_at is null;

drop trigger if exists sync_account_kind on auth.users;
create trigger sync_account_kind
  after update of email, email_confirmed_at on auth.users
  for each row execute function public.sync_account_kind();
