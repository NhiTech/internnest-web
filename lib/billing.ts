import { supabase } from "@/lib/supabase";

// Plans, the launch offer and referrals. The prices here are what the pricing page shows; nothing is charged yet
// (checkout comes with Stripe before Fall 2027). The free period and referral rewards are tracked in Supabase,
// see supabase/migrations/20261127_referrals_billing.sql.

export const FREE_UNTIL = "2027-08-31"; // end of Summer 2027
export const PAID_START = "2027-09-01"; // Fall 2027
export const MAX_REFERRAL_SEASONS = 3;

export type Plan = {
  id: string; name: string; perSeason: number | null; perYear: number | null; tagline: string;
  features: string[]; highlight?: boolean;
};

export const PLANS: Plan[] = [
  {
    id: "intern", name: "Intern sublet", perSeason: 0, perYear: 0, tagline: "Always free",
    features: ["List your own place for the next intern", "Verified badge after review", "Messaging & video tour"],
  },
  {
    id: "landlord", name: "Landlord", perSeason: 39, perYear: 89, tagline: "For one place",
    features: ["1 listing", "Verified badge after review", "Messages from student interns", "Video tour"],
  },
  {
    id: "plus", name: "Landlord Plus", perSeason: 69, perYear: 159, tagline: "For a few places", highlight: true,
    features: ["Up to 5 listings", "Everything in Landlord", "1 week Featured near offices each season"],
  },
  {
    id: "pm", name: "Property Manager", perSeason: 199, perYear: 449, tagline: "For buildings & teams",
    features: ["Unlimited listings", "Featured placement", "Views & message stats", "Team logins"],
  },
];

export const FEATURED_BOOST_PER_WEEK = 15;

export const SEASONS = [
  { name: "Spring", months: "Jan 1 – Apr 30" },
  { name: "Summer", months: "May 1 – Aug 31" },
  { name: "Fall", months: "Sep 1 – Dec 31" },
];

/** "Summer 2027" for a date (the season that date falls in). */
export function seasonOf(isoDate: string): string {
  const d = new Date(isoDate + "T00:00:00");
  const m = d.getMonth() + 1;
  const season = m <= 4 ? "Spring" : m <= 8 ? "Summer" : "Fall";
  return `${season} ${d.getFullYear()}`;
}

export type Billing = {
  referral_code: string; free_until: string; founding_partner: boolean;
  referrals_earned: number; referrals_pending: number;
};

export async function myBilling(): Promise<Billing | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc("my_billing");
  if (error || !data || !Array.isArray(data) || data.length === 0) return null;
  return data[0] as Billing;
}

export function referralLink(code: string): string {
  const origin = typeof window !== "undefined" ? window.location.origin : "https://internnest-web.pages.dev";
  return `${origin}/signup?ref=${encodeURIComponent(code)}`;
}

const REF_KEY = "internnest_ref";

/** Remembers a ?ref= code from the sign-up link until the account exists. */
export function rememberReferral(): void {
  try {
    const code = new URLSearchParams(window.location.search).get("ref");
    if (code && /^[a-z0-9]{4,16}$/i.test(code)) localStorage.setItem(REF_KEY, code.toLowerCase());
  } catch {}
}

/** Called right after sign-up: credits the referrer (Supabase checks it's a new account and not a self-referral). */
export async function claimRememberedReferral(): Promise<void> {
  if (!supabase) return;
  let code: string | null = null;
  try { code = localStorage.getItem(REF_KEY); } catch {}
  if (!code) return;
  await supabase.rpc("claim_referral", { code });
  try { localStorage.removeItem(REF_KEY); } catch {}
}

// Checkout -----------------------------------------------------------------------------------------------------------

/** Plans can be bought once Stripe is set up (NEXT_PUBLIC_STRIPE_ENABLED=true). */
export const STRIPE_ENABLED = process.env.NEXT_PUBLIC_STRIPE_ENABLED === "true";

export type Subscription = { plan: string; billing_interval: string; status: string; current_period_end: string | null };

export async function mySubscription(): Promise<Subscription | null> {
  if (!supabase) return null;
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return null;
  const { data } = await supabase.from("subscriptions").select("plan, billing_interval, status, current_period_end")
    .eq("user_id", auth.user.id).maybeSingle();
  return (data as Subscription) ?? null;
}

/** Sends the landlord to Stripe Checkout. The first charge waits until their free period ends. */
export async function startCheckout(plan: "landlord" | "plus" | "pm", interval: "season" | "year"): Promise<void> {
  if (!supabase) throw new Error("Checkout isn't available right now.");
  const { data, error } = await supabase.functions.invoke("create-checkout", { body: { plan, interval } });
  if (error) throw new Error(error.message);
  if (data?.error) throw new Error(data.error);
  if (data?.url) window.location.href = data.url;
}
