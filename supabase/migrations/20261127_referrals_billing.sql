-- Referrals, the free launch period, and founding partners. Run after 20261126_listing_tours.sql. Additive.
--
-- The plan:
--   * Listing is free for everyone until the launch free period ends (2027-08-31, the end of Summer 2027). Paid
--     landlord plans start with Fall 2027. Intern sublets are always free.
--   * Seasons: Spring (Jan 1–Apr 30), Summer (May 1–Aug 31), Fall (Sep 1–Dec 31).
--   * Refer a landlord: when their first listing is approved, the referrer's free period grows by one season (up to
--     3 seasons from referrals).
--   * Founding partners: landlords who post during the free period get 50% off their first paid year (applied at
--     checkout, which isn't built yet).

-- 1. Account fields ---------------------------------------------------------------------------------------------------
alter table public.accounts add column if not exists referral_code text unique
  default lower(substr(encode(extensions.gen_random_bytes(6), 'hex'), 1, 8));
alter table public.accounts add column if not exists referred_by uuid references auth.users (id) on delete set null;
alter table public.accounts add column if not exists free_until date not null default date '2027-08-31';
alter table public.accounts add column if not exists founding_partner boolean not null default false;
-- Rows created before this migration get a code too (the default fills new rows only on some setups).
update public.accounts set referral_code = lower(substr(encode(extensions.gen_random_bytes(6), 'hex'), 1, 8))
 where referral_code is null;

create table if not exists public.referrals (
  referred_id uuid primary key references auth.users (id) on delete cascade, -- a person can be referred once
  referrer_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  earned_at timestamptz,
  check (referred_id <> referrer_id)
);
create index if not exists referrals_referrer_idx on public.referrals (referrer_id);
alter table public.referrals enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'referrals' and policyname = 'referrers see their referrals') then
    create policy "referrers see their referrals" on public.referrals for select to authenticated
      using (referrer_id = auth.uid() or public.is_admin());
  end if;
end $$;
-- Rows are written only by claim_referral() and the review function.

-- 2. Seasons ----------------------------------------------------------------------------------------------------------
-- The last day of the season after the one containing d.
create or replace function public.next_season_end(d date) returns date
language sql immutable as $$
  select case
    when d <= make_date(extract(year from d)::int, 4, 30) then make_date(extract(year from d)::int, 8, 31)   -- Spring → Summer
    when d <= make_date(extract(year from d)::int, 8, 31) then make_date(extract(year from d)::int, 12, 31)  -- Summer → Fall
    else make_date(extract(year from d)::int + 1, 4, 30)                                                     -- Fall → Spring
  end;
$$;

-- 3. Claiming a referral (called once, right after sign-up) -------------------------------------------------------------
create or replace function public.claim_referral(code text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  referrer uuid;
begin
  if me is null or code is null then return false; end if;
  select user_id into referrer from public.accounts where referral_code = lower(btrim(code));
  if referrer is null or referrer = me then return false; end if;
  -- Only new accounts can be referred, and only once.
  if not exists (select 1 from public.accounts where user_id = me and referred_by is null
                 and created_at > now() - interval '7 days') then
    return false;
  end if;
  update public.accounts set referred_by = referrer where user_id = me;
  insert into public.referrals (referred_id, referrer_id) values (me, referrer) on conflict do nothing;
  return true;
end $$;
revoke all on function public.claim_referral(text) from public, anon;
grant execute on function public.claim_referral(text) to authenticated;

-- 4. Founding partners: landlords who post during the free period ------------------------------------------------------
create or replace function public.mark_founding_partner() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.poster_type = 'landlord' and current_date <= date '2027-08-31' then
    update public.accounts set founding_partner = true where user_id = new.owner_id and not founding_partner;
  end if;
  return new;
end $$;
drop trigger if exists mark_founding_partner on public.listings;
create trigger mark_founding_partner after insert on public.listings
  for each row execute function public.mark_founding_partner();

-- 5. Review: approving a referred landlord's first listing rewards the referrer -----------------------------------------
create or replace function public.review_verification_doc(
  doc_id uuid, approve boolean, notes text, new_level smallint default null, publish boolean default false
) returns void
language plpgsql security definer set search_path = public as $$
declare
  doc public.verification_docs;
  ref public.referrals;
  rewarded int;
begin
  if not public.is_admin() then
    raise exception 'not authorized';
  end if;
  if new_level is not null and new_level not between 1 and 4 then
    raise exception 'level must be between 1 and 4';
  end if;
  update public.verification_docs
     set status = case when approve then 'approved' else 'rejected' end,
         reviewer_id = auth.uid(),
         review_notes = notes,
         reviewed_at = now(),
         delete_after = now() + interval '30 days'
   where id = doc_id and status = 'submitted'
  returning * into doc;
  if doc.id is null then
    raise exception 'document not found or already reviewed';
  end if;
  if approve and new_level is not null then
    update public.listings
       set verification_level = greatest(verification_level, new_level),
           verified = greatest(verification_level, new_level) >= 2,
           verified_at = now(),
           status = case when publish then 'published' else status end
     where id = doc.listing_id;
  end if;
  if approve and doc.doc_type = 'landlord_ownership' then
    update public.accounts set kind = 'landlord', verified_at = now()
     where user_id = doc.owner_id and kind = 'unverified';
  end if;

  -- Referral reward: the first approved listing of a referred landlord earns the referrer one more free season.
  if approve then
    select * into ref from public.referrals where referred_id = doc.owner_id and earned_at is null;
    if ref.referred_id is not null
       and exists (select 1 from public.listings where id = doc.listing_id and poster_type = 'landlord') then
      select count(*) into rewarded from public.referrals where referrer_id = ref.referrer_id and earned_at is not null;
      update public.referrals set earned_at = now() where referred_id = ref.referred_id;
      if rewarded < 3 then
        update public.accounts set free_until = public.next_season_end(greatest(free_until, current_date))
         where user_id = ref.referrer_id;
      end if;
    end if;
  end if;
end $$;

-- 6. What the profile page shows ----------------------------------------------------------------------------------------
create or replace function public.my_billing()
returns table (referral_code text, free_until date, founding_partner boolean, referrals_earned int, referrals_pending int)
language sql stable security definer set search_path = public as $$
  select a.referral_code, a.free_until, a.founding_partner,
         (select count(*)::int from public.referrals r where r.referrer_id = a.user_id and r.earned_at is not null),
         (select count(*)::int from public.referrals r where r.referrer_id = a.user_id and r.earned_at is null)
  from public.accounts a where a.user_id = auth.uid();
$$;
revoke all on function public.my_billing() from public, anon;
grant execute on function public.my_billing() to authenticated;
