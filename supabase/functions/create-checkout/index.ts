// Starts a Stripe Checkout for a landlord plan. The first charge waits until the account's free period ends
// (accounts.free_until: the launch period plus any referral seasons), and founding partners get the 50% coupon.
// Called from the profile page with the signed-in user's token.
//
// Secrets: STRIPE_SECRET_KEY, STRIPE_FOUNDING_COUPON (a 50%-off coupon id, e.g. "repeating, 12 months"),
//          STRIPE_PRICE_LANDLORD_SEASON, STRIPE_PRICE_LANDLORD_YEAR, STRIPE_PRICE_PLUS_SEASON, STRIPE_PRICE_PLUS_YEAR,
//          STRIPE_PRICE_PM_SEASON, STRIPE_PRICE_PM_YEAR, SITE_URL.
//          Season prices are recurring every 4 months; yearly prices every 12 months.
// Deploy:  supabase functions deploy create-checkout   (JWT verification stays on)

import { createClient } from "jsr:@supabase/supabase-js@2";
import Stripe from "npm:stripe@17";

const env = (k: string) => Deno.env.get(k) ?? "";
const PLANS = ["landlord", "plus", "pm"] as const;
const INTERVALS = ["season", "year"] as const;
const cors = {
  // Only the site may call this from a browser. Without SITE_URL set, no other site is allowed either.
  "Access-Control-Allow-Origin": env("SITE_URL") || "https://internnest-web.pages.dev",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return reply({ error: "POST only" }, 405);

  const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer /, "");
  const { data: auth } = await db.auth.getUser(token);
  const user = auth?.user;
  if (!user) return reply({ error: "Please sign in." }, 401);

  const { plan, interval } = await req.json().catch(() => ({}));
  if (!PLANS.includes(plan) || !INTERVALS.includes(interval)) return reply({ error: "Unknown plan." }, 400);
  const price = env(`STRIPE_PRICE_${plan.toUpperCase()}_${interval.toUpperCase()}`);
  if (!price) return reply({ error: "This plan isn't available yet." }, 400);

  const { data: account } = await db.from("accounts").select("free_until, founding_partner").eq("user_id", user.id).maybeSingle();
  const { data: existing } = await db.from("subscriptions").select("stripe_customer_id, status").eq("user_id", user.id).maybeSingle();
  if (existing && ["active", "trialing", "past_due"].includes(existing.status)) {
    return reply({ error: "You already have a plan. Manage it from your profile." }, 409);
  }

  const stripe = new Stripe(env("STRIPE_SECRET_KEY"));
  // The idempotency key makes a double click reuse one customer instead of creating two.
  const customer = existing?.stripe_customer_id
    ?? (await stripe.customers.create({ email: user.email, metadata: { user_id: user.id } }, { idempotencyKey: `customer-${user.id}` })).id;

  // The database only learns about a plan from the webhook, so also ask Stripe: a checkout finished moments ago may
  // not be recorded yet.
  const current = await stripe.subscriptions.list({ customer, status: "all", limit: 20 });
  if (current.data.some((s) => ["active", "trialing", "past_due"].includes(s.status))) {
    return reply({ error: "You already have a plan. Manage it from your profile." }, 409);
  }

  // No charge until the free period ends. Stripe needs a trial end at least 48 hours away.
  const freeUntil = account?.free_until ? Date.parse(`${account.free_until}T23:59:59Z`) / 1000 : 0;
  const trialEnd = Math.max(Math.floor(freeUntil), Math.floor(Date.now() / 1000) + 48 * 3600 + 60);

  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer,
    client_reference_id: user.id,
    line_items: [{ price, quantity: 1 }],
    subscription_data: { trial_end: trialEnd, metadata: { user_id: user.id, plan, interval } },
    ...(account?.founding_partner && env("STRIPE_FOUNDING_COUPON")
      ? { discounts: [{ coupon: env("STRIPE_FOUNDING_COUPON") }] }
      : { allow_promotion_codes: true }),
    success_url: `${env("SITE_URL")}/profile?billing=success#invite`,
    cancel_url: `${env("SITE_URL")}/pricing`,
  });
  return reply({ url: session.url });
});
