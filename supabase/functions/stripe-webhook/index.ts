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

  const sub = event.data.object as Stripe.Subscription;
  const { user_id, plan, interval } = sub.metadata ?? {};
  if (!user_id || !plan || !interval) return new Response("no metadata"); // not one of ours

  const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
  const periodEnd = (sub as unknown as { current_period_end?: number }).current_period_end
    ?? sub.items?.data?.[0]?.current_period_end;
  const { error } = await db.from("subscriptions").upsert({
    user_id,
    stripe_customer_id: typeof sub.customer === "string" ? sub.customer : sub.customer.id,
    stripe_subscription_id: sub.id,
    plan,
    billing_interval: interval,
    status: event.type === "customer.subscription.deleted" ? "canceled" : sub.status,
    current_period_end: periodEnd ? new Date(periodEnd * 1000).toISOString() : null,
    updated_at: new Date().toISOString(),
  });
  // A failed write returns 500 so Stripe retries the event.
  return error ? new Response(error.message, { status: 500 }) : new Response("ok");
});
