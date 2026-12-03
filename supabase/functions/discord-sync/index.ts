// Keeps Discord roles in step with InternNest: removes the Verified Intern and city roles when someone stops being a
// verified intern, and swaps the city role when they change their internship city. Called by Supabase Database
// Webhooks on UPDATE of public.accounts and public.profiles.
//
// Secrets: the same DISCORD_* secrets as discord-link, plus WEBHOOK_SECRET (sent as the x-webhook-secret header).
// Deploy:  supabase functions deploy discord-sync --no-verify-jwt

import { createClient } from "jsr:@supabase/supabase-js@2";

const env = (k: string) => Deno.env.get(k) ?? "";

// Compares the webhook secret in constant time, so response timing doesn't reveal how much of a guess was right.
function secretMatches(given: string | null): boolean {
  const expected = env("WEBHOOK_SECRET");
  if (!expected || given === null) return false;
  const a = new TextEncoder().encode(given);
  const b = new TextEncoder().encode(expected);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}
const DISCORD = "https://discord.com/api/v10";

async function setRole(discordUserId: string, roleId: string, add: boolean) {
  if (!roleId) return;
  await fetch(`${DISCORD}/guilds/${env("DISCORD_GUILD_ID")}/members/${discordUserId}/roles/${roleId}`, {
    method: add ? "PUT" : "DELETE",
    headers: { Authorization: `Bot ${env("DISCORD_BOT_TOKEN")}` },
  });
}

Deno.serve(async (req) => {
  if (!secretMatches(req.headers.get("x-webhook-secret"))) {
    return new Response("forbidden", { status: 403 });
  }
  const { type, table, record, old_record: before } = await req.json();
  if (type !== "UPDATE" || !record?.user_id) return new Response("ignored");

  const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
  const { data: profile } = await db.from("profiles").select("discord_user_id, city_id").eq("user_id", record.user_id).maybeSingle();
  if (!profile?.discord_user_id) return new Response("not linked");

  let cityRoles: Record<string, string> = {};
  try { cityRoles = JSON.parse(env("DISCORD_CITY_ROLES") || "{}"); } catch { /* none configured */ }
  const verified = env("DISCORD_VERIFIED_ROLE_ID");

  if (table === "accounts" && before?.kind !== record.kind) {
    const isIntern = record.kind === "student";
    await setRole(profile.discord_user_id, verified, isIntern);
    if (profile.city_id) await setRole(profile.discord_user_id, cityRoles[profile.city_id] ?? "", isIntern);
  }

  if (table === "profiles" && before?.city_id !== record.city_id) {
    const { data: account } = await db.from("accounts").select("kind").eq("user_id", record.user_id).maybeSingle();
    if (before?.city_id) await setRole(profile.discord_user_id, cityRoles[before.city_id] ?? "", false);
    if (record.city_id && account?.kind === "student") {
      await setRole(profile.discord_user_id, cityRoles[record.city_id] ?? "", true);
    }
  }
  return new Response("ok");
});
