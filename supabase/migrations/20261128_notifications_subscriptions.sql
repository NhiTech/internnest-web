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
