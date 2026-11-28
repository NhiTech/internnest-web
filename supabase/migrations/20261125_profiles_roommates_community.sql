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
