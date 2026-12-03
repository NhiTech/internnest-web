import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import { milesBetween } from "@/lib/geo";

// Intern profiles, the "vibe", and roommate compatibility. Who can see a profile is decided by Supabase (verified
// interns only, and only discoverable profiles), see supabase/migrations/20261125_profiles_roommates_community.sql.

export type Profile = {
  user_id: string;
  display_name: string;
  school: string | null;
  company: string | null;
  city_id: string | null;
  office_label: string | null;
  office_lat: number | null;
  office_lng: number | null;
  start_date: string | null;
  end_date: string | null;
  bio: string | null;
  linkedin: string | null;
  interests: string[];
  skills: string[];
  schedule: "early_bird" | "night_owl" | "flexible" | null;
  social: "quiet" | "balanced" | "social" | null;
  looking_for_roommate: boolean;
  budget_min: number | null;
  budget_max: number | null;
  neighborhoods: string[];
  cleanliness: number | null;
  guests: "rarely" | "sometimes" | "often" | null;
  smoking: boolean | null;
  pets: boolean | null;
  roommate_gender_pref: "any" | "women" | "men" | "nonbinary" | null;
  discoverable: boolean;
  email_notifications?: boolean;
  discord_username?: string | null;
};

export const EMPTY_PROFILE: Omit<Profile, "user_id"> = {
  display_name: "", school: null, company: null, city_id: null, office_label: null, office_lat: null, office_lng: null,
  start_date: null, end_date: null, bio: null, linkedin: null, interests: [], skills: [], schedule: null, social: null,
  looking_for_roommate: false, budget_min: null, budget_max: null, neighborhoods: [], cleanliness: null, guests: null,
  // Hidden until the intern turns it on (matches the database default).
  smoking: null, pets: null, roommate_gender_pref: null, discoverable: false,
};

export const INTERESTS = [
  "Hiking", "Food", "Fitness", "Coffee", "Music", "Art", "Gaming", "Travel", "Sports", "Reading", "Nightlife",
  "Running", "Photography", "Cooking", "Volunteering", "Startups",
];
export const SKILLS = [
  "Software", "Data", "Product", "Design", "Finance", "Consulting", "Marketing", "Research", "Hardware", "Operations",
];

export type AccountKind = "student" | "landlord" | "unverified";

export async function currentUserId(): Promise<string | null> {
  if (!isSupabaseConfigured || !supabase) return null;
  const { data } = await supabase.auth.getUser();
  return data.user?.id ?? null;
}

export async function myAccountKind(): Promise<AccountKind | null> {
  if (!supabase) return null;
  const id = await currentUserId();
  if (!id) return null;
  const { data } = await supabase.from("accounts").select("kind").eq("user_id", id).maybeSingle();
  return (data?.kind as AccountKind) ?? "unverified";
}

export async function getMyProfile(): Promise<Profile | null> {
  if (!supabase) return null;
  const id = await currentUserId();
  if (!id) return null;
  const { data, error } = await supabase.from("profiles").select("*").eq("user_id", id).maybeSingle();
  if (error) throw new Error(error.message);
  return (data as Profile) ?? null;
}

export async function saveMyProfile(p: Omit<Profile, "user_id">): Promise<void> {
  if (!supabase) throw new Error("Profiles aren't available right now.");
  const id = await currentUserId();
  if (!id) throw new Error("Please sign in.");
  // Discord fields are set only by the server; never send them from the browser.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { discord_username, ...rest } = p as Profile;
  const { error } = await supabase.from("profiles").upsert({ ...rest, user_id: id });
  if (error) throw new Error(error.message);
}

/** Interns in a city who chose to be discoverable (Supabase returns only what the viewer may see). */
export async function listPeople(cityId: string): Promise<Profile[]> {
  if (!supabase) return [];
  const me = await currentUserId();
  const { data, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("city_id", cityId)
    .eq("discoverable", true)
    .order("updated_at", { ascending: false })
    .limit(200);
  if (error) throw new Error(error.message);
  return ((data ?? []) as Profile[]).filter((p) => p.user_id !== me);
}

// Compatibility ---------------------------------------------------------------------------------------------------

export type Match = { score: number; reasons: string[] };

const daysOverlap = (a1: string, a2: string, b1: string, b2: string) => {
  const start = Math.max(Date.parse(a1), Date.parse(b1));
  const end = Math.min(Date.parse(a2), Date.parse(b2));
  return Math.max(0, (end - start) / 86_400_000);
};

/**
 * How well two interns would fit as roommates, 0–100, with the reasons. Each part counts only when both people filled
 * it in, so a sparse profile isn't punished for what it left out: the score is the share of the points that could be
 * compared.
 */
export function compatibility(me: Profile, them: Profile): Match {
  let earned = 0;
  let possible = 0;
  const reasons: string[] = [];
  const part = (weight: number, value: number, reason?: string) => {
    possible += weight;
    earned += weight * value;
    if (reason && value >= 0.7) reasons.push(reason);
  };

  if (me.start_date && me.end_date && them.start_date && them.end_date) {
    const mine = Math.max(1, (Date.parse(me.end_date) - Date.parse(me.start_date)) / 86_400_000);
    const overlap = daysOverlap(me.start_date, me.end_date, them.start_date, them.end_date);
    part(30, Math.min(1, overlap / mine), "Same dates");
  }
  if (me.budget_min != null && me.budget_max != null && them.budget_min != null && them.budget_max != null) {
    const overlap = Math.min(me.budget_max, them.budget_max) - Math.max(me.budget_min, them.budget_min);
    part(20, overlap >= 0 ? 1 : Math.max(0, 1 + overlap / 500), "Similar budget");
  }
  if (me.office_lat != null && me.office_lng != null && them.office_lat != null && them.office_lng != null) {
    const miles = milesBetween({ lat: me.office_lat, lng: me.office_lng }, { lat: them.office_lat, lng: them.office_lng });
    part(15, miles <= 1 ? 1 : Math.max(0, 1 - (miles - 1) / 9), miles <= 1 ? "Same office area" : "Nearby offices");
  }
  if (me.schedule && them.schedule) {
    part(10, me.schedule === them.schedule || me.schedule === "flexible" || them.schedule === "flexible" ? 1 : 0,
      me.schedule === them.schedule ? (me.schedule === "early_bird" ? "Both early birds" : me.schedule === "night_owl" ? "Both night owls" : "Both flexible") : undefined);
  }
  if (me.social && them.social) {
    const order = { quiet: 0, balanced: 1, social: 2 };
    part(10, 1 - Math.abs(order[me.social] - order[them.social]) / 2, "Similar social energy");
  }
  if (me.cleanliness != null && them.cleanliness != null) {
    part(10, 1 - Math.abs(me.cleanliness - them.cleanliness) / 4, "Similar tidiness");
  }
  if (me.smoking != null && them.smoking != null) part(5, me.smoking === them.smoking ? 1 : 0);
  if (me.pets != null && them.pets != null) part(5, me.pets === them.pets ? 1 : 0.5);
  if (me.interests.length && them.interests.length) {
    const shared = me.interests.filter((i) => them.interests.includes(i));
    part(10, Math.min(1, shared.length / 3), shared.length ? `Both into ${shared.slice(0, 2).join(" & ")}` : undefined);
  }
  if (me.company && them.company && me.company.trim().toLowerCase() === them.company.trim().toLowerCase()) {
    reasons.unshift(`Both at ${them.company}`);
  }
  return { score: possible ? Math.round((earned / possible) * 100) : 0, reasons: reasons.slice(0, 4) };
}
