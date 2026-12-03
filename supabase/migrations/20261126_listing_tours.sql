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
