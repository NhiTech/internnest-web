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
