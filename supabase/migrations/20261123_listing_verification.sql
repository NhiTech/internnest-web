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
