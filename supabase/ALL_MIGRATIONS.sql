-- All InternNest migrations, in order. Paste this whole file into Supabase → SQL Editor and run it once.
-- Generated from supabase/migrations/*.sql; edit those files, not this one.
-- Check first: listings.id must be a uuid (Table Editor → listings → id).

-- ═════ migrations/20261123_listing_verification.sql ═════
-- Listing verification: private proof documents, admin review, and verification levels on listings.
--
-- The site is a static export with no server, so every rule here is enforced by Postgres (RLS, triggers, functions).
-- The UI only makes the rules convenient. Everything is additive: columns and tables are added if missing, nothing
-- existing is dropped or renamed. Run it in the Supabase SQL editor, then add yourself as an admin (see the end).
--
-- Verification levels on a listing (only an admin can raise them):
--   0  not checked
--   1  poster verified (school or company email)
--   2  address verified (a document shows the poster's name at this address)
--   3  sublease approved (the lease allows subletting, or the landlord agreed in writing)
--   4  ID verified (reserved for a later identity check)

-- 1. Admins ------------------------------------------------------------------------------------------------------------
create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
-- No policies on purpose: nobody can read or change this table through the API. Manage it in the dashboard.
alter table public.admins enable row level security;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;
revoke all on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- 2. Verification fields on listings ----------------------------------------------------------------------------------
alter table public.listings add column if not exists verification_level smallint not null default 0;
alter table public.listings add column if not exists verified boolean not null default false;
alter table public.listings add column if not exists verified_at timestamptz;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'listings_verification_level_range') then
    alter table public.listings
      add constraint listings_verification_level_range check (verification_level between 0 and 4);
  end if;
end $$;

-- Posters can never verify or publish their own listing. On insert the verification fields are reset and the listing
-- starts pending. On update they keep their old values, and changing what a renter relies on (title, place, type, price,
-- dates) sends a published listing back to review with its verification cleared. An owner may still remove a listing.
-- Admin work (the dashboard, or review_verification_doc below) runs as a database role, not as `authenticated`, and
-- is not affected. This function must NOT be `security definer`: it reads current_user to tell posters from admins.
create or replace function public.guard_listing_verification() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.verification_level := 0;
    new.verified := false;
    new.verified_at := null;
    new.status := 'pending';
    return new;
  end if;
  new.verification_level := old.verification_level;
  new.verified := old.verified;
  new.verified_at := old.verified_at;
  if new.status is distinct from old.status and new.status is distinct from 'removed' then
    new.status := old.status;
  end if;
  if (new.title, new.neighborhood, new.type, new.price, new.start_date, new.end_date, new.city_id)
     is distinct from
     (old.title, old.neighborhood, old.type, old.price, old.start_date, old.end_date, old.city_id) then
    new.verification_level := 0;
    new.verified := false;
    new.verified_at := null;
    if new.status = 'published' then
      new.status := 'pending';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists guard_listing_verification on public.listings;
create trigger guard_listing_verification
  before insert or update on public.listings
  for each row execute function public.guard_listing_verification();

-- Owners can read their own listings while they are pending, so the app can attach documents right after posting.
alter table public.listings enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'listings'
                 and policyname = 'owners read own listings') then
    create policy "owners read own listings" on public.listings
      for select to authenticated using (auth.uid() = owner_id);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'listings'
                 and policyname = 'admins read all listings') then
    create policy "admins read all listings" on public.listings
      for select to authenticated using (public.is_admin());
  end if;
end $$;

-- 3. Proof documents --------------------------------------------------------------------------------------------------
create table if not exists public.verification_docs (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings (id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  doc_type text not null check (doc_type in
    ('lease_page', 'sublease_permission', 'proof_of_address', 'landlord_ownership')),
  storage_path text not null,
  status text not null default 'submitted' check (status in ('submitted', 'approved', 'rejected')),
  reviewer_id uuid references auth.users (id),
  review_notes text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  -- When the file must be deleted. Set at review; the admin page deletes files past this date.
  delete_after timestamptz,
  file_deleted_at timestamptz
);
create index if not exists verification_docs_status_idx on public.verification_docs (status, created_at);
create index if not exists verification_docs_listing_idx on public.verification_docs (listing_id);

alter table public.verification_docs enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'verification_docs' and policyname = 'owners submit docs') then
    -- A poster can only submit a document for their own listing, into their own storage folder, as `submitted`.
    create policy "owners submit docs" on public.verification_docs
      for insert to authenticated with check (
        owner_id = auth.uid()
        and status = 'submitted'
        and reviewer_id is null and reviewed_at is null and delete_after is null and file_deleted_at is null
        and storage_path like auth.uid()::text || '/%'
        and exists (select 1 from public.listings l where l.id = listing_id and l.owner_id = auth.uid())
      );
  end if;
  if not exists (select 1 from pg_policies where tablename = 'verification_docs' and policyname = 'owners and admins read docs') then
    create policy "owners and admins read docs" on public.verification_docs
      for select to authenticated using (owner_id = auth.uid() or public.is_admin());
  end if;
  if not exists (select 1 from pg_policies where tablename = 'verification_docs' and policyname = 'admins update docs') then
    create policy "admins update docs" on public.verification_docs
      for update to authenticated using (public.is_admin()) with check (public.is_admin());
  end if;
  if not exists (select 1 from pg_policies where tablename = 'verification_docs' and policyname = 'owners withdraw unreviewed docs') then
    create policy "owners withdraw unreviewed docs" on public.verification_docs
      for delete to authenticated using ((owner_id = auth.uid() and status = 'submitted') or public.is_admin());
  end if;
end $$;

-- 4. Private storage bucket (10 MB, PDF or image only) ----------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('verification-docs', 'verification-docs', false, 10485760,
        array['application/pdf', 'image/jpeg', 'image/png', 'image/heic'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Files live at <user id>/<listing id>/<random id>.<ext>. Owners upload into their own folder and can read it; admins
-- can read and delete everything. There is no update policy, so an uploaded file can't be replaced, only withdrawn.
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
                 and policyname = 'verification docs: owner upload') then
    create policy "verification docs: owner upload" on storage.objects
      for insert to authenticated
      with check (bucket_id = 'verification-docs' and (storage.foldername(name))[1] = auth.uid()::text);
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
                 and policyname = 'verification docs: owner or admin read') then
    create policy "verification docs: owner or admin read" on storage.objects
      for select to authenticated
      using (bucket_id = 'verification-docs'
             and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
                 and policyname = 'verification docs: owner or admin delete') then
    create policy "verification docs: owner or admin delete" on storage.objects
      for delete to authenticated
      using (bucket_id = 'verification-docs'
             and ((storage.foldername(name))[1] = auth.uid()::text or public.is_admin()));
  end if;
end $$;

-- 5. Review, in one step ----------------------------------------------------------------------------------------------
-- Approves or rejects a document and, when approved, raises the listing's level (never lowers it) and optionally
-- publishes it. Only admins. The file is scheduled for deletion 30 days after review either way.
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
end $$;
revoke all on function public.review_verification_doc(uuid, boolean, text, smallint, boolean) from public, anon;
grant execute on function public.review_verification_doc(uuid, boolean, text, smallint, boolean) to authenticated;

-- 6. Make yourself an admin (run once, with your own user id from Authentication → Users) ------------------------------
-- insert into public.admins (user_id) values ('<your-user-id>');

-- ═════ migrations/20261124_accounts_locations_messages.sql ═════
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

-- ═════ migrations/20261125_profiles_roommates_community.sql ═════
-- Profiles with a "vibe", roommate matching, two-way conversations, real groups, a city waitlist and Discord linking.
-- Run after 20261124_accounts_locations_messages.sql. Additive: nothing existing is dropped or renamed.
--
-- Who sees what:
--   * Profiles are visible only to students (school-email accounts), and only if the person chose to be
--     discoverable. Landlords and signed-out visitors can't browse interns.
--   * Conversations are visible only to their members. Only students can start one; anyone in a conversation
--     (including a landlord replying about their listing) can reply.
--   * Discord fields on a profile are set only by the discord-link Edge Function, never by the browser.

-- 1. Profiles ---------------------------------------------------------------------------------------------------------
create table if not exists public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '' check (char_length(display_name) <= 60),
  school text check (char_length(school) <= 80),
  company text check (char_length(company) <= 80),
  city_id text,
  -- The office is rounded to about 100 m, like listings.
  office_label text check (char_length(office_label) <= 80),
  office_lat double precision,
  office_lng double precision,
  start_date date,
  end_date date,
  bio text check (char_length(bio) <= 500),
  linkedin text check (char_length(linkedin) <= 200),
  interests text[] not null default '{}',
  skills text[] not null default '{}',
  -- Vibe
  schedule text check (schedule in ('early_bird', 'night_owl', 'flexible')),
  social text check (social in ('quiet', 'balanced', 'social')),
  -- Roommate search
  looking_for_roommate boolean not null default false,
  budget_min int check (budget_min between 0 and 20000),
  budget_max int check (budget_max between 0 and 20000),
  neighborhoods text[] not null default '{}',
  cleanliness smallint check (cleanliness between 1 and 5),
  guests text check (guests in ('rarely', 'sometimes', 'often')),
  smoking boolean,
  pets boolean,
  roommate_gender_pref text check (roommate_gender_pref in ('any', 'women', 'men', 'nonbinary')),
  -- Privacy
  discoverable boolean not null default true,
  -- Discord (set by the Edge Function only)
  discord_user_id text,
  discord_username text,
  discord_linked_at timestamptz,
  updated_at timestamptz not null default now(),
  check (budget_min is null or budget_max is null or budget_min <= budget_max),
  check (start_date is null or end_date is null or start_date <= end_date),
  check (cardinality(interests) <= 15 and cardinality(skills) <= 15 and cardinality(neighborhoods) <= 10)
);
create index if not exists profiles_city_idx on public.profiles (city_id) where discoverable;

create or replace function public.guard_profile() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  new.updated_at := now();
  new.office_lat := round(new.office_lat::numeric, 3)::double precision;
  new.office_lng := round(new.office_lng::numeric, 3)::double precision;
  if current_user in ('authenticated', 'anon') then
    new.user_id := auth.uid();
    if tg_op = 'INSERT' then
      new.discord_user_id := null; new.discord_username := null; new.discord_linked_at := null;
    else
      new.discord_user_id := old.discord_user_id;
      new.discord_username := old.discord_username;
      new.discord_linked_at := old.discord_linked_at;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists guard_profile on public.profiles;
create trigger guard_profile before insert or update on public.profiles
  for each row execute function public.guard_profile();

alter table public.profiles enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'profiles' and policyname = 'own profile') then
    create policy "own profile" on public.profiles for all to authenticated
      using (user_id = auth.uid()) with check (user_id = auth.uid());
  end if;
  if not exists (select 1 from pg_policies where tablename = 'profiles' and policyname = 'verified interns see discoverable interns') then
    create policy "verified interns see discoverable interns" on public.profiles for select to authenticated
      using (
        discoverable
        and public.current_account_kind() = 'student'
        and exists (select 1 from public.accounts a where a.user_id = profiles.user_id and a.kind = 'student')
      );
  end if;
end $$;

-- 2. Conversations ----------------------------------------------------------------------------------------------------
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('roommate', 'listing', 'direct')),
  listing_id uuid references public.listings (id) on delete set null,
  created_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  last_message_at timestamptz not null default now()
);
create table if not exists public.conversation_members (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  last_read_at timestamptz,
  primary key (conversation_id, user_id)
);
create index if not exists conversation_members_user_idx on public.conversation_members (user_id);
create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  sender_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists messages_conversation_idx on public.messages (conversation_id, created_at);

create or replace function public.is_conversation_member(conv uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.conversation_members where conversation_id = conv and user_id = auth.uid());
$$;
revoke all on function public.is_conversation_member(uuid) from public, anon;
grant execute on function public.is_conversation_member(uuid) to authenticated;

alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.messages enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'conversations' and policyname = 'members read conversations') then
    create policy "members read conversations" on public.conversations for select to authenticated
      using (public.is_conversation_member(id));
  end if;
  if not exists (select 1 from pg_policies where tablename = 'conversation_members' and policyname = 'members read membership') then
    create policy "members read membership" on public.conversation_members for select to authenticated
      using (public.is_conversation_member(conversation_id));
  end if;
  if not exists (select 1 from pg_policies where tablename = 'messages' and policyname = 'members read messages') then
    create policy "members read messages" on public.messages for select to authenticated
      using (public.is_conversation_member(conversation_id));
  end if;
  if not exists (select 1 from pg_policies where tablename = 'messages' and policyname = 'members send messages') then
    create policy "members send messages" on public.messages for insert to authenticated
      with check (sender_id = auth.uid() and public.is_conversation_member(conversation_id));
  end if;
end $$;
-- Conversations and memberships are created only through start_conversation(); reads go through my_conversations().

create or replace function public.prepare_message() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  new.sender_id := auth.uid();
  new.created_at := now();
  if (select count(*) from public.messages where sender_id = new.sender_id and created_at > now() - interval '1 hour') >= 60 then
    raise exception 'You''re sending messages very quickly. Please wait a bit.';
  end if;
  update public.conversations set last_message_at = now() where id = new.conversation_id;
  update public.conversation_members set last_read_at = now()
   where conversation_id = new.conversation_id and user_id = new.sender_id;
  return new;
end $$;
drop trigger if exists prepare_message on public.messages;
create trigger prepare_message before insert on public.messages
  for each row execute function public.prepare_message();

-- Starts (or reopens) a conversation with another intern, or with a listing's owner, and sends the first message.
-- Only verified interns can start one. Returns the conversation id.
create or replace function public.start_conversation(first_message text, other_user uuid default null, about_listing uuid default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  target uuid := other_user;
  conv uuid;
  conv_kind text;
begin
  if me is null then raise exception 'Please sign in.'; end if;
  if public.current_account_kind() <> 'student' then
    raise exception 'Only students with a school email can start conversations.';
  end if;
  if first_message is null or char_length(btrim(first_message)) = 0 then raise exception 'Write a message first.'; end if;

  if about_listing is not null then
    select l.owner_id into target from public.listings l where l.id = about_listing and l.status = 'published';
    if target is null then raise exception 'This listing isn''t available.'; end if;
    conv_kind := 'listing';
  else
    if target is null then raise exception 'Who do you want to message?'; end if;
    -- You can only message interns who are discoverable to you.
    if not exists (select 1 from public.profiles p join public.accounts a on a.user_id = p.user_id
                   where p.user_id = target and p.discoverable and a.kind = 'student') then
      raise exception 'This person isn''t available to message.';
    end if;
    conv_kind := case when exists (select 1 from public.profiles where user_id = target and looking_for_roommate)
                      then 'roommate' else 'direct' end;
  end if;
  if target = me then raise exception 'You can''t message yourself.'; end if;

  -- New conversations per hour are limited, to stop mass messaging.
  if (select count(*) from public.conversations where created_by = me and created_at > now() - interval '1 hour') >= 15 then
    raise exception 'You''ve started a lot of conversations. Please try again later.';
  end if;

  select c.id into conv from public.conversations c
   where c.listing_id is not distinct from about_listing
     and exists (select 1 from public.conversation_members m where m.conversation_id = c.id and m.user_id = me)
     and exists (select 1 from public.conversation_members m where m.conversation_id = c.id and m.user_id = target)
   limit 1;
  if conv is null then
    insert into public.conversations (kind, listing_id, created_by) values (conv_kind, about_listing, me) returning id into conv;
    insert into public.conversation_members (conversation_id, user_id) values (conv, me), (conv, target);
  end if;
  insert into public.messages (conversation_id, body) values (conv, btrim(first_message));
  return conv;
end $$;
revoke all on function public.start_conversation(text, uuid, uuid) from public, anon;
grant execute on function public.start_conversation(text, uuid, uuid) to authenticated;

-- The signed-in user's conversations with the other person's name, the listing title, the last message and unread state.
create or replace function public.my_conversations()
returns table (id uuid, kind text, listing_title text, other_user uuid, other_name text,
               last_message text, last_message_at timestamptz, unread boolean)
language sql stable security definer set search_path = public as $$
  select c.id, c.kind, l.title,
         o.user_id,
         coalesce(nullif(p.display_name, ''), nullif(u.raw_user_meta_data ->> 'name', ''), 'InternNest member'),
         (select m.body from public.messages m where m.conversation_id = c.id order by m.created_at desc limit 1),
         c.last_message_at,
         me.last_read_at is null or me.last_read_at < c.last_message_at
  from public.conversation_members me
  join public.conversations c on c.id = me.conversation_id
  join public.conversation_members o on o.conversation_id = c.id and o.user_id <> me.user_id
  left join public.profiles p on p.user_id = o.user_id
  left join auth.users u on u.id = o.user_id
  left join public.listings l on l.id = c.listing_id
  where me.user_id = auth.uid()
  order by c.last_message_at desc;
$$;
revoke all on function public.my_conversations() from public, anon;
grant execute on function public.my_conversations() to authenticated;

create or replace function public.mark_conversation_read(conv uuid) returns void
language sql security definer set search_path = public as $$
  update public.conversation_members set last_read_at = now() where conversation_id = conv and user_id = auth.uid();
$$;
revoke all on function public.mark_conversation_read(uuid) from public, anon;
grant execute on function public.mark_conversation_read(uuid) to authenticated;

-- Reporting a person or a message, for the review team.
create table if not exists public.reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  reported_user uuid references auth.users (id) on delete cascade,
  listing_id uuid references public.listings (id) on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 3 and 1000),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
alter table public.reports enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'reports' and policyname = 'signed-in users report') then
    create policy "signed-in users report" on public.reports for insert to authenticated with check (reporter_id = auth.uid());
  end if;
  if not exists (select 1 from pg_policies where tablename = 'reports' and policyname = 'admins read reports') then
    create policy "admins read reports" on public.reports for select to authenticated using (public.is_admin());
  end if;
end $$;

-- 3. Groups -----------------------------------------------------------------------------------------------------------
create table if not exists public.community_groups (
  id uuid primary key default gen_random_uuid(),
  city_id text not null,
  name text not null check (char_length(btrim(name)) between 3 and 60),
  emoji text not null default '👥' check (char_length(emoji) <= 8),
  category text not null default 'Social' check (char_length(category) <= 30),
  description text check (char_length(description) <= 300),
  -- A Discord channel, Slack or WhatsApp link. Only https links are accepted.
  link text check (link is null or link ~ '^https://'),
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
create table if not exists public.group_members (
  group_id uuid not null references public.community_groups (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
alter table public.community_groups enable row level security;
alter table public.group_members enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'community_groups' and policyname = 'anyone browses groups') then
    create policy "anyone browses groups" on public.community_groups for select using (true);
  end if;
  if not exists (select 1 from pg_policies where tablename = 'community_groups' and policyname = 'verified interns create groups') then
    create policy "verified interns create groups" on public.community_groups for insert to authenticated
      with check (created_by = auth.uid() and public.current_account_kind() = 'student');
  end if;
  if not exists (select 1 from pg_policies where tablename = 'community_groups' and policyname = 'creators edit groups') then
    create policy "creators edit groups" on public.community_groups for update to authenticated
      using (created_by = auth.uid() or public.is_admin()) with check (created_by = auth.uid() or public.is_admin());
  end if;
  if not exists (select 1 from pg_policies where tablename = 'community_groups' and policyname = 'creators delete groups') then
    create policy "creators delete groups" on public.community_groups for delete to authenticated
      using (created_by = auth.uid() or public.is_admin());
  end if;
  if not exists (select 1 from pg_policies where tablename = 'group_members' and policyname = 'members see own memberships') then
    create policy "members see own memberships" on public.group_members for select to authenticated using (user_id = auth.uid());
  end if;
  if not exists (select 1 from pg_policies where tablename = 'group_members' and policyname = 'verified interns join') then
    create policy "verified interns join" on public.group_members for insert to authenticated
      with check (user_id = auth.uid() and public.current_account_kind() = 'student');
  end if;
  if not exists (select 1 from pg_policies where tablename = 'group_members' and policyname = 'members leave') then
    create policy "members leave" on public.group_members for delete to authenticated using (user_id = auth.uid());
  end if;
end $$;

-- Real member counts for everyone, without revealing who the members are.
create or replace view public.community_groups_with_counts as
  select g.*, (select count(*) from public.group_members m where m.group_id = g.id) as member_count
  from public.community_groups g;
grant select on public.community_groups_with_counts to anon, authenticated;

-- 4. City waitlist ----------------------------------------------------------------------------------------------------
create table if not exists public.city_waitlist (
  id uuid primary key default gen_random_uuid(),
  city_id text not null check (char_length(city_id) <= 20),
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 200),
  created_at timestamptz not null default now(),
  unique (city_id, email)
);
alter table public.city_waitlist enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'city_waitlist' and policyname = 'anyone joins the waitlist') then
    create policy "anyone joins the waitlist" on public.city_waitlist for insert to anon, authenticated with check (true);
  end if;
  if not exists (select 1 from pg_policies where tablename = 'city_waitlist' and policyname = 'admins read the waitlist') then
    create policy "admins read the waitlist" on public.city_waitlist for select to authenticated using (public.is_admin());
  end if;
end $$;

-- 5. Discord linking --------------------------------------------------------------------------------------------------
-- A one-time code the browser gets before going to Discord; the Edge Function exchanges it for the user's id, so a
-- Discord account can only be linked to the person who started the flow.
create table if not exists public.discord_link_requests (
  state text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.discord_link_requests enable row level security;
-- No policies: only start_discord_link() and the Edge Function (service role) touch this table.

create or replace function public.start_discord_link() returns text
language plpgsql security definer set search_path = public as $$
declare
  s text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  if auth.uid() is null then raise exception 'Please sign in.'; end if;
  delete from public.discord_link_requests where user_id = auth.uid() or created_at < now() - interval '15 minutes';
  insert into public.discord_link_requests (state, user_id) values (s, auth.uid());
  return s;
end $$;
revoke all on function public.start_discord_link() from public, anon;
grant execute on function public.start_discord_link() to authenticated;

-- ═════ migrations/20261126_listing_tours.sql ═════
-- Video tours on listings. Run after 20261125_profiles_roommates_community.sql. Additive.
--
-- The iOS app checks and compresses a tour (VideoTourKit), then uploads it to the public listing-tours bucket under
-- the poster's own folder. Tours are public, like listing photos: anyone browsing a published listing can watch it.

alter table public.listings add column if not exists tour_video text;      -- storage path in listing-tours
alter table public.listings add column if not exists tour_thumbnail text;  -- storage path in listing-tours

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('listing-tours', 'listing-tours', true, 209715200, array['video/mp4', 'image/jpeg'])
on conflict (id) do update
  set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Files live at <user id>/<listing id>/<file>. Owners upload into their own folder and can remove their files; a
-- public bucket already lets anyone read them.
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
                 and policyname = 'listing tours: owner upload') then
    create policy "listing tours: owner upload" on storage.objects for insert to authenticated
      with check (
        bucket_id = 'listing-tours'
        and (storage.foldername(name))[1] = auth.uid()::text
        and exists (select 1 from public.listings l
                    where l.id::text = (storage.foldername(name))[2] and l.owner_id = auth.uid())
      );
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
                 and policyname = 'listing tours: owner delete') then
    create policy "listing tours: owner delete" on storage.objects for delete to authenticated
      using (bucket_id = 'listing-tours' and (storage.foldername(name))[1] = auth.uid()::text);
  end if;
end $$;

-- A tour must be a file in the poster's own folder for this listing, so nobody can point their listing at someone
-- else's video.
create or replace function public.guard_listing_tour() returns trigger
language plpgsql security invoker set search_path = public as $$
declare
  prefix text;
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  prefix := new.owner_id::text || '/' || new.id::text || '/';
  if new.tour_video is not null and left(new.tour_video, length(prefix)) <> prefix then
    raise exception 'Tour video must be uploaded for this listing.';
  end if;
  if new.tour_thumbnail is not null and left(new.tour_thumbnail, length(prefix)) <> prefix then
    raise exception 'Tour thumbnail must be uploaded for this listing.';
  end if;
  return new;
end $$;
drop trigger if exists guard_listing_tour on public.listings;
create trigger guard_listing_tour before insert or update of tour_video, tour_thumbnail on public.listings
  for each row execute function public.guard_listing_tour();

-- ═════ migrations/20261127_referrals_billing.sql ═════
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

-- ═════ migrations/20261128_notifications_subscriptions.sql ═════
-- Email notifications for new messages, and landlord subscriptions (Stripe). Run after 20261127_referrals_billing.sql.
-- Additive. The Edge Functions that use these tables are in supabase/functions/.

-- 1. Message emails ---------------------------------------------------------------------------------------------------
alter table public.profiles add column if not exists email_notifications boolean not null default true;

-- When we last emailed someone about a conversation, so a busy chat sends one email, not one per message.
create table if not exists public.message_notifications (
  conversation_id uuid not null references public.conversations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  last_emailed_at timestamptz not null,
  primary key (conversation_id, user_id)
);
alter table public.message_notifications enable row level security;
-- No policies: only the notify-new-message function (service role) uses it.

-- 2. Subscriptions ----------------------------------------------------------------------------------------------------
create table if not exists public.subscriptions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  stripe_customer_id text not null,
  stripe_subscription_id text unique,
  plan text not null check (plan in ('landlord', 'plus', 'pm')),
  billing_interval text not null check (billing_interval in ('season', 'year')),
  status text not null, -- Stripe's status: trialing, active, past_due, canceled, ...
  current_period_end timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.subscriptions enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'subscriptions' and policyname = 'own subscription') then
    create policy "own subscription" on public.subscriptions for select to authenticated
      using (user_id = auth.uid() or public.is_admin());
  end if;
end $$;
-- Written only by the stripe-webhook function (service role), from events Stripe signs.

-- ═════ migrations/20261129_listing_details.sql ═════
-- Listing photos, descriptions, availability and saved listings. Run after 20261128_notifications_subscriptions.sql.
-- Additive.

-- 1. Listing fields ---------------------------------------------------------------------------------------------------
alter table public.listings add column if not exists description text;
alter table public.listings add column if not exists photos text[] not null default '{}';
-- Owners mark a place as taken without deleting it (and can reopen it next season).
alter table public.listings add column if not exists is_available boolean not null default true;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'listings_description_length') then
    alter table public.listings add constraint listings_description_length check (description is null or char_length(description) <= 2000);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'listings_photos_count') then
    alter table public.listings add constraint listings_photos_count check (cardinality(photos) <= 10);
  end if;
end $$;

-- Photos must be files in the poster's own folder for this listing.
create or replace function public.guard_listing_photos() returns trigger
language plpgsql security invoker set search_path = public as $$
declare
  prefix text;
  p text;
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  prefix := new.owner_id::text || '/' || new.id::text || '/';
  foreach p in array coalesce(new.photos, '{}') loop
    if left(p, length(prefix)) <> prefix then
      raise exception 'Photos must be uploaded for this listing.';
    end if;
  end loop;
  return new;
end $$;
drop trigger if exists guard_listing_photos on public.listings;
create trigger guard_listing_photos before insert or update of photos on public.listings
  for each row execute function public.guard_listing_photos();

-- 2. Photo storage (public read, like the cards that show them) ---------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('listing-photos', 'listing-photos', true, 8388608, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
                 and policyname = 'listing photos: owner upload') then
    create policy "listing photos: owner upload" on storage.objects for insert to authenticated
      with check (
        bucket_id = 'listing-photos'
        and (storage.foldername(name))[1] = auth.uid()::text
        and exists (select 1 from public.listings l
                    where l.id::text = (storage.foldername(name))[2] and l.owner_id = auth.uid())
      );
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
                 and policyname = 'listing photos: owner delete') then
    create policy "listing photos: owner delete" on storage.objects for delete to authenticated
      using (bucket_id = 'listing-photos' and (storage.foldername(name))[1] = auth.uid()::text);
  end if;
end $$;

-- 3. Saved listings ---------------------------------------------------------------------------------------------------
create table if not exists public.saved_listings (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  listing_id uuid not null references public.listings (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, listing_id)
);
alter table public.saved_listings enable row level security;
do $$ begin
  if not exists (select 1 from pg_policies where tablename = 'saved_listings' and policyname = 'own saved listings') then
    create policy "own saved listings" on public.saved_listings for all to authenticated
      using (user_id = auth.uid()) with check (user_id = auth.uid());
  end if;
end $$;

-- 4. Owners see who's interested: how many verified interns saved or messaged about each listing ------------------------
create or replace function public.my_listing_stats()
returns table (listing_id uuid, saves int, conversations int)
language sql stable security definer set search_path = public as $$
  select l.id,
         (select count(*)::int from public.saved_listings s where s.listing_id = l.id),
         (select count(*)::int from public.conversations c where c.listing_id = l.id)
  from public.listings l where l.owner_id = auth.uid();
$$;
revoke all on function public.my_listing_stats() from public, anon;
grant execute on function public.my_listing_stats() to authenticated;

-- ═════ migrations/20261130_prelaunch_security.sql ═════
-- Pre-launch security fixes. Run after 20261129_listing_details.sql. Safe to run more than once.
--
-- 1. A verified listing goes back to review when its photos, description, link, tour or private address change, so
--    nobody can get approved and then swap in different photos or a scam link. Removing or reordering photos doesn't.
-- 2. Listing links must be https.
-- 3. A private-details row can't be moved to another listing.
-- 4. Founding-partner pricing is earned when an admin publishes a landlord's listing, not by posting one.
-- 5. Intern profiles are hidden from other interns until the intern chooses to show theirs.
-- 6. At most 5 listings per person can wait in review at once, so storage can't be filled with unreviewed listings.
-- 7. The community view respects row level security, and the read-only reference tables have it switched on.

-- 1. Back to review when what renters see changes ----------------------------------------------------------------------
-- Runs after guard_listing_verification (triggers fire in name order), so its reset isn't undone. Only users' own edits
-- are checked: admin review functions run as the database owner and skip it.
create or replace function public.rereview_on_content_change() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if (to_jsonb(new) -> 'link') is distinct from (to_jsonb(old) -> 'link')
     or new.description is distinct from old.description
     or new.tour_video is distinct from old.tour_video
     or new.tour_thumbnail is distinct from old.tour_thumbnail
     -- New or replaced photos need a look; removing or reordering approved ones doesn't.
     or not (coalesce(new.photos, '{}') <@ coalesce(old.photos, '{}')) then
    new.verification_level := 0;
    new.verified := false;
    new.verified_at := null;
    if new.status = 'published' then
      new.status := 'pending';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists rereview_on_content_change on public.listings;
create trigger rereview_on_content_change before update on public.listings
  for each row execute function public.rereview_on_content_change();

-- 2. Links must be https (blocks javascript: and plain-http links). Existing rows are left as they are.
do $$ begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'listings' and column_name = 'link')
     and not exists (select 1 from pg_constraint where conname = 'listings_link_https') then
    alter table public.listings add constraint listings_link_https
      check (link is null or link ~* '^https://') not valid;
  end if;
end $$;

-- 3. Private details stay with their listing; a changed address sends the listing back to review --------------------
-- Security definer so the review reset below isn't undone by guard_listing_verification (which only guards users).
create or replace function public.guard_listing_private() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- Inside a security definer function current_user is the owner, so check who signed in instead: edits from the
  -- dashboard or the service role (no signed-in user) aren't guarded.
  if auth.uid() is null then
    return new;
  end if;
  new.listing_id := old.listing_id;
  new.owner_id := old.owner_id;
  if new.address is distinct from old.address then
    update public.listings
       set verification_level = 0, verified = false, verified_at = null,
           status = case when status = 'published' then 'pending' else status end
     where id = new.listing_id;
  end if;
  return new;
end $$;
drop trigger if exists guard_listing_private on public.listing_private;
create trigger guard_listing_private before update on public.listing_private
  for each row execute function public.guard_listing_private();

-- 4. Founding partners: earned when an admin publishes a landlord listing ----------------------------------------------
drop trigger if exists mark_founding_partner on public.listings;
-- Accounts flagged by the old insert trigger keep the flag only if they have a published landlord listing.
update public.accounts a set founding_partner = false
 where founding_partner
   and not exists (select 1 from public.listings l
                   where l.owner_id = a.user_id and l.poster_type = 'landlord' and l.status = 'published');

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

  -- Founding partner: a landlord whose listing is published during the free period.
  if approve and publish and current_date <= date '2027-08-31'
     and exists (select 1 from public.listings where id = doc.listing_id and poster_type = 'landlord') then
    update public.accounts set founding_partner = true where user_id = doc.owner_id and not founding_partner;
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

-- 5. Profiles are hidden until the intern opts in. Existing profiles keep their current choice.
alter table public.profiles alter column discoverable set default false;

-- 6. Limit listings waiting in review ---------------------------------------------------------------------------------
create or replace function public.limit_pending_listings() returns trigger
language plpgsql security invoker set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon')
     and (select count(*) from public.listings where owner_id = auth.uid() and status = 'pending') >= 5 then
    raise exception 'You have 5 listings waiting for review. Please wait for those to be reviewed before posting more.';
  end if;
  return new;
end $$;
drop trigger if exists limit_pending_listings on public.listings;
create trigger limit_pending_listings before insert on public.listings
  for each row execute function public.limit_pending_listings();

-- 7. Row level security on the community view and the reference tables -------------------------------------------------
alter view public.community_groups_with_counts set (security_invoker = true);

-- Cities, neighborhoods, transit and interest groups are public reference data: anyone may read them, and only the
-- database owner (the dashboard or the service role) may change them.
do $$
declare
  t text;
begin
  foreach t in array array['cities', 'neighborhoods', 'transport', 'interest_groups'] loop
    if to_regclass('public.' || t) is not null then
      execute format('alter table public.%I enable row level security', t);
      if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t and policyname = 'anyone reads ' || t) then
        execute format('create policy %I on public.%I for select to anon, authenticated using (true)', 'anyone reads ' || t, t);
      end if;
    end if;
  end loop;
end $$;

-- ═════ migrations/20261201_account_kind_on_confirm.sql ═════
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
