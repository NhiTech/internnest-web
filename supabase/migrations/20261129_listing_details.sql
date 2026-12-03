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
