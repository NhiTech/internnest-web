-- Accounts, map locations, private details and real messages. Run after 20261123_listing_verification.sql.
-- Additive like the first migration: nothing existing is dropped or renamed.
--
-- What this adds:
--   * Every account gets a kind, decided by the database from the sign-up email (never by the browser):
--       student    .edu, or a school domain in allowed_email_domains (InternNest is for students only)
--       landlord   set by an admin when a landlord's ownership document is approved
--       unverified anything else (landlords start here; they can post, but only an admin can publish)
--   * Posting rules enforced in the database: you must be signed in, you own what you post, and only students can post a
--     sublet.
--   * Listings get a map location that is always rounded to about 100 m, so the exact address is never public. The exact
--     address and a landlord's contact live in listing_private, which only the owner and admins can read.
--   (Messages between interns and listing owners are in the next migration, as two-way conversations.)

-- 1. Allowed email domains -------------------------------------------------------------------------------------------
create table if not exists public.allowed_email_domains (
  domain text primary key check (domain = lower(domain) and domain !~ '@'),
  kind text not null default 'school' check (kind = 'school'),
  note text
);
alter table public.allowed_email_domains enable row level security;
-- Readable by anyone (it's not secret, and the sign-up page can use it for hints); editable only in the dashboard.
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'allowed_email_domains' and policyname = 'anyone reads domains') then
    create policy "anyone reads domains" on public.allowed_email_domains for select using (true);
  end if;
end $$;
-- Schools without a .edu email. Add more here.
insert into public.allowed_email_domains (domain, kind, note) values
  ('utoronto.ca', 'school', 'University of Toronto'),
  ('ubc.ca', 'school', 'University of British Columbia'),
  ('uwaterloo.ca', 'school', 'University of Waterloo')
on conflict (domain) do nothing;

-- 2. Accounts --------------------------------------------------------------------------------------------------------
create table if not exists public.accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email_domain text not null,
  kind text not null default 'unverified' check (kind in ('student', 'landlord', 'unverified')),
  verified_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.accounts enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'accounts' and policyname = 'read own account') then
    create policy "read own account" on public.accounts
      for select to authenticated using (user_id = auth.uid() or public.is_admin());
  end if;
end $$;
-- No insert/update policies: only the trigger below and admins (dashboard, review function) can set a kind.

create or replace function public.kind_for_email(email text) returns text
language sql stable security definer set search_path = public as $$
  with d as (select lower(split_part(email, '@', 2)) as domain)
  select case
    when d.domain ~ '\.edu$' then 'student'
    when exists (select 1 from public.allowed_email_domains a
                 where a.kind = 'school' and (d.domain = a.domain or d.domain like '%.' || a.domain)) then 'student'
    else 'unverified'
  end
  from d;
$$;

create or replace function public.create_account_for_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  k text := public.kind_for_email(new.email);
begin
  insert into public.accounts (user_id, email_domain, kind, verified_at)
  values (new.id, lower(split_part(new.email, '@', 2)), k, case when k = 'unverified' then null else now() end)
  on conflict (user_id) do nothing;
  return new;
end $$;

drop trigger if exists create_account_for_user on auth.users;
create trigger create_account_for_user
  after insert on auth.users
  for each row execute function public.create_account_for_user();

-- Accounts for people who signed up before this migration.
insert into public.accounts (user_id, email_domain, kind, verified_at)
select u.id, lower(split_part(u.email, '@', 2)), public.kind_for_email(u.email),
       case when public.kind_for_email(u.email) = 'unverified' then null else now() end
from auth.users u
where u.email is not null
on conflict (user_id) do nothing;

create or replace function public.current_account_kind() returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select kind from public.accounts where user_id = auth.uid()), 'unverified');
$$;
revoke all on function public.current_account_kind() from public, anon;
grant execute on function public.current_account_kind() to authenticated;

-- 3. Map location on listings ----------------------------------------------------------------------------------------
alter table public.listings add column if not exists lat double precision;
alter table public.listings add column if not exists lng double precision;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'listings_lat_lng_range') then
    alter table public.listings add constraint listings_lat_lng_range
      check ((lat is null or lat between -90 and 90) and (lng is null or lng between -180 and 180));
  end if;
end $$;

-- 4. Posting rules (replaces the guard from the first migration, keeping everything it did) ---------------------------
-- Runs as the caller (not security definer) so current_user tells posters (`authenticated`) from admin work.
create or replace function public.guard_listing_verification() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  -- The public map shows an area, not a door: about 100 m of rounding.
  new.lat := round(new.lat::numeric, 3)::double precision;
  new.lng := round(new.lng::numeric, 3)::double precision;
  -- A landlord's contact never goes on the public row (it's kept in listing_private).
  new.landlord_contact := null;

  if tg_op = 'INSERT' then
    if auth.uid() is null then
      raise exception 'Please sign in to post a listing.';
    end if;
    new.owner_id := auth.uid();
    if new.poster_type is distinct from 'landlord'
       and public.current_account_kind() <> 'student' then
      raise exception 'Posting a sublet needs a student account (school email).';
    end if;
    new.verification_level := 0;
    new.verified := false;
    new.verified_at := null;
    new.status := 'pending';
    return new;
  end if;

  new.owner_id := old.owner_id;
  new.poster_type := old.poster_type;
  new.verification_level := old.verification_level;
  new.verified := old.verified;
  new.verified_at := old.verified_at;
  if new.status is distinct from old.status and new.status is distinct from 'removed' then
    new.status := old.status;
  end if;
  if (new.title, new.neighborhood, new.type, new.price, new.start_date, new.end_date, new.city_id, new.lat, new.lng)
     is distinct from
     (old.title, old.neighborhood, old.type, old.price, old.start_date, old.end_date, old.city_id, old.lat, old.lng) then
    new.verification_level := 0;
    new.verified := false;
    new.verified_at := null;
    if new.status = 'published' then
      new.status := 'pending';
    end if;
  end if;
  return new;
end $$;

-- 5. Private listing details -----------------------------------------------------------------------------------------
create table if not exists public.listing_private (
  listing_id uuid primary key references public.listings (id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  address text check (char_length(address) <= 300),
  contact text check (char_length(contact) <= 200),
  updated_at timestamptz not null default now()
);
alter table public.listing_private enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'listing_private' and policyname = 'owner writes private details') then
    create policy "owner writes private details" on public.listing_private
      for insert to authenticated with check (
        owner_id = auth.uid()
        and exists (select 1 from public.listings l where l.id = listing_id and l.owner_id = auth.uid())
      );
  end if;
  if not exists (select 1 from pg_policies where tablename = 'listing_private' and policyname = 'owner updates private details') then
    create policy "owner updates private details" on public.listing_private
      for update to authenticated using (owner_id = auth.uid()) with check (owner_id = auth.uid());
  end if;
  if not exists (select 1 from pg_policies where tablename = 'listing_private' and policyname = 'owner and admins read private details') then
    create policy "owner and admins read private details" on public.listing_private
      for select to authenticated using (owner_id = auth.uid() or public.is_admin());
  end if;
end $$;

-- 7. Review: approving a landlord's ownership document also verifies the landlord's account ----------------------------
create or replace function public.review_verification_doc(
  doc_id uuid, approve boolean, notes text, new_level smallint default null, publish boolean default false
) returns void
language plpgsql security definer set search_path = public as $$
declare
  doc public.verification_docs;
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
end $$;
