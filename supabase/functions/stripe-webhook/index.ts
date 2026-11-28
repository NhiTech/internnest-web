// Records landlord subscriptions from Stripe's signed events. Only events whose signature checks out are trusted.
//
// Secrets: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET (from the webhook endpoint in the Stripe dashboard).
// Stripe webhook events: customer.subscription.created, customer.subscription.updated, customer.subscription.deleted.
// Deploy:  supabase functions deploy stripe-webhook --no-verify-jwt

import { createClient } from "jsr:@supabase/supabase-js@2";
import Stripe from "npm:stripe@17";

const env = (k: string) => Deno.env.get(k) ?? "";
const stripe = new Stripe(env("STRIPE_SECRET_KEY"));
const crypto = Stripe.createSubtleCryptoProvider();

Deno.serve(async (req) => {
  const signature = req.headers.get("Stripe-Signature");
  if (!signature) return new Response("missing signature", { status: 400 });
  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(await req.text(), signature, env("STRIPE_WEBHOOK_SECRET"), undefined, crypto);
  } catch {
    return new Response("bad signature", { status: 400 });
  }
  if (!event.type.startsWith("customer.subscription.")) return new Response("ignored");

  // Stripe can deliver events late, twice, or out of order, so the event's copy of the subscription may be stale (an
  // old "active" arriving after "canceled"). Read the subscription as it is now and record that instead.
  const eventSub = event.data.object as Stripe.Subscription;
  let sub: Stripe.Subscription;
  try {
    sub = await stripe.subscriptions.retrieve(eventSub.id);
  } catch {
    return new Response("could not read subscription", { status: 500 }); // Stripe retries
  }
  const { user_id, plan, interval } = sub.metadata ?? {};
  if (!user_id || !plan || !interval) return new Response("no metadata"); // not one of ours
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  const live = ["active", "trialing", "past_due"];

  // One plan per account. If two checkouts finished (two tabs, a double click), keep the older subscription and
  // cancel the newer one while it's still in its free trial, before it's ever charged.
  if (live.includes(sub.status)) {
    const others = await stripe.subscriptions.list({ customer: customerId, status: "all", limit: 20 });
    const older = others.data.find((o) => o.id !== sub.id && live.includes(o.status) && o.metadata?.user_id === user_id && o.created < sub.created);
    if (older) {
      if (sub.status === "trialing") await stripe.subscriptions.cancel(sub.id);
      console.warn(`Duplicate subscription ${sub.id} for user ${user_id}; keeping ${older.id}.`);
      return new Response("duplicate");
    }
  }

  const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
  // A canceled duplicate must not overwrite the account's real, live plan.
  const { data: stored } = await db.from("subscriptions").select("stripe_subscription_id, status").eq("user_id", user_id).maybeSingle();
  if (stored && stored.stripe_subscription_id !== sub.id && live.includes(stored.status) && !live.includes(sub.status)) {
    return new Response("ignored: not the account's current plan");
  }
  const periodEnd = (sub as unknown as { current_period_end?: number }).current_period_end
    ?? sub.items?.data?.[0]?.current_period_end;
  const { error } = await db.from("subscriptions").upsert({
    user_id,
    stripe_customer_id: customerId,
    stripe_subscription_id: sub.id,
    plan,
    billing_interval: interval,
    status: sub.status,
    current_period_end: periodEnd ? new Date(periodEnd * 1000).toISOString() : null,
    updated_at: new Date().toISOString(),
  });
  // A failed write returns 500 so Stripe retries the event.
  return error ? new Response(error.message, { status: 500 }) : new Response("ok");
});
