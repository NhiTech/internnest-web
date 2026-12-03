# InternNest launch checklist

Everything a person must do to turn on verification, private listings, real messages, profiles, roommates, groups and
Discord. Do them in order. Nothing here is automatic: the site keeps working on sample data until each step is done.

## 1. Database (Supabase → SQL Editor)

Check first: `listings.id` must be a `uuid` (Table Editor → listings → id). If it's a number, stop and adjust the
migrations before running them.

Easiest: paste **`supabase/ALL_MIGRATIONS.sql`** (all nine files below, in order) into the SQL Editor and run it once.
Or run these files, in this order, each once:

1. `supabase/migrations/20261123_listing_verification.sql`: admins, verification levels, private proof documents.
2. `supabase/migrations/20261124_accounts_locations_messages.sql`: account types from email, posting rules, map
   locations, private addresses.
3. `supabase/migrations/20261125_profiles_roommates_community.sql`: profiles, roommates, conversations, groups,
   waitlist, Discord linking.
4. `supabase/migrations/20261126_listing_tours.sql`: video tours (bucket, upload rules, listing columns).
5. `supabase/migrations/20261127_referrals_billing.sql`: referral codes, free period through Summer 2027, founding
   partners, referral rewards on approval.
6. `supabase/migrations/20261128_notifications_subscriptions.sql`: message email preferences and landlord
   subscriptions.
7. `supabase/migrations/20261129_listing_details.sql`: photos, descriptions, availability, saved listings.
8. `supabase/migrations/20261130_prelaunch_security.sql`: re-review when a verified listing's photos, description,
   link, tour or address change; https-only links; founding-partner pricing on publish; profiles hidden by default;
   at most 5 listings waiting for review per person; row level security on the reference tables.
9. `supabase/migrations/20261201_account_kind_on_confirm.sql`: student status only after the email is confirmed.

Then check these settings (Authentication):
- **Email confirmation is required**, and only **email one-time codes** are enabled (no passwords, no other providers).
- The **email template** includes `{{ .Token }}`, so people get the 6-digit code the site asks for.
- The `listings` table's own policies aren't in these files: confirm in Table Editor → listings → Policies that anyone
  can read only `published` rows and only the owner can insert or update their own.

Then make yourself an admin (your id is in Authentication → Users):

```sql
insert into public.admins (user_id) values ('<your-user-id>');
```

Existing listings only show on the site when `status = 'published'`.

## 2. School email domains

InternNest is for students only. `.edu` emails are verified automatically. To verify students from schools without
`.edu` (for example Canadian or UK universities), add their domains:

```sql
insert into public.allowed_email_domains (domain, note) values ('mcgill.ca', 'McGill'), ('ox.ac.uk', 'Oxford');
```

Accounts created before a domain is added keep their old type; update them in Table Editor → accounts if needed.

## 3. Test the whole flow (two accounts)

1. Sign up as an intern with a `.edu` email. Profile → fill in dates, office, vibe, roommate preferences → Save.
2. List a place (`/list`) with a street address. Upload a proof document.
3. As the admin, open `/admin/review`, tick the checks, approve. The listing should now show in Housing, on the map
   near its area (never the exact address).
4. Sign up a second intern in the same city. On **Roommates** (`/connect`) the first intern should appear with a match
   score. Say hi → the message should appear in both **Inboxes**.
5. From the second account, open the listing → Contact → the owner gets it in their Inbox.
6. Community tab: create a group, join it from the other account, check the member count.
7. Try the things that should fail: a Gmail or work-email account can't post a sublet, message, or see Roommates; a signed-out visitor
   can't see profiles.

## 4. Discord (optional, for automatic roles)

1. In the Discord developer portal, open your application:
   - OAuth2 → Redirects: add `https://zezqiuhudfbpivylmprv.supabase.co/functions/v1/discord-link`
   - Bot: make sure the bot is in your server with **Manage Roles** and **Create Instant Invite**, and that its role
     is **above** the Verified Intern and city roles.
2. Set the secrets and deploy the function (Supabase CLI):

   ```bash
   supabase secrets set DISCORD_CLIENT_ID=... DISCORD_CLIENT_SECRET=... DISCORD_BOT_TOKEN=... \
     DISCORD_GUILD_ID=... DISCORD_VERIFIED_ROLE_ID=... DISCORD_COHORT_ROLE_ID=... \
     DISCORD_CITY_ROLES='{"sf":"<role id>","atl":"<role id>"}' SITE_URL=https://internnest-web.pages.dev
   supabase functions deploy discord-link --no-verify-jwt
   ```

3. In Cloudflare Pages → Settings → Environment variables, add `NEXT_PUBLIC_DISCORD_CLIENT_ID` (the client id is
   public; never put the secret or bot token here). Redeploy.
4. Profile → **Link Discord** should add you to the server with your roles.

Not built yet: removing roles automatically if someone's verification is removed (do it by hand in Discord for now).

## 5. Before going public

- Review the Terms and Privacy pages with someone who knows housing law (a school legal clinic is a good start).
- Launch with 1–2 cities that have real listings; the others show a waitlist.
- Decide who reviews listings and reports, and how quickly (the review queue is `/admin/review`; reports are in the
  `reports` table).

## 6. Message emails (recommended before launch)

1. Create a free [Resend](https://resend.com) account and verify your sending domain.
2. `supabase secrets set RESEND_API_KEY=... NOTIFY_FROM="InternNest <hello@yourdomain.com>" WEBHOOK_SECRET=<long random string> SITE_URL=https://internnest-web.pages.dev`
3. `supabase functions deploy notify-new-message --no-verify-jwt`
4. Supabase → Database → Webhooks → new webhook on **messages**, event **Insert**, type **Supabase Edge Function** →
   `notify-new-message`, and add the HTTP header `x-webhook-secret: <the same secret>`.

People get at most one email per conversation every 15 minutes, only for unread messages, and can turn emails off in
their profile.

## 7. Discord role cleanup

After step 4 (Discord) is working: `supabase functions deploy discord-sync --no-verify-jwt`, then add two webhooks
(type Supabase Edge Function → `discord-sync`, header `x-webhook-secret`): one on **accounts**, event **Update**, and one
on **profiles**, event **Update**. Losing verification removes the Verified and city roles; changing city swaps the
city role.

## 8. Landlord plans (before Sep 1, 2027)

1. In Stripe, create the three products with two prices each: per season (recurring every **4 months**) and yearly.
   Create a coupon for founding partners: 50% off, repeating for 12 months.
2. `supabase secrets set STRIPE_SECRET_KEY=... STRIPE_FOUNDING_COUPON=... STRIPE_PRICE_LANDLORD_SEASON=... STRIPE_PRICE_LANDLORD_YEAR=... STRIPE_PRICE_PLUS_SEASON=... STRIPE_PRICE_PLUS_YEAR=... STRIPE_PRICE_PM_SEASON=... STRIPE_PRICE_PM_YEAR=...`
3. `supabase functions deploy create-checkout` (keeps JWT checks) and `supabase functions deploy stripe-webhook --no-verify-jwt`.
4. Stripe → Developers → Webhooks → endpoint `https://zezqiuhudfbpivylmprv.supabase.co/functions/v1/stripe-webhook`
   with the `customer.subscription.created/updated/deleted` events; `supabase secrets set STRIPE_WEBHOOK_SECRET=...`.
5. Cloudflare Pages → environment variable `NEXT_PUBLIC_STRIPE_ENABLED=true`, redeploy. Landlords then see
   "Choose a plan" on their profile; the first charge waits until their free period ends (referral seasons included).
6. Test with Stripe's test mode and card `4242 4242 4242 4242` first.

Not built yet: Featured boost purchases and a "manage billing" button (Stripe's customer portal).
