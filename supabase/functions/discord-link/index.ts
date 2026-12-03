// Links a verified intern's Discord account, adds them to the InternNest server, and gives them their roles.
//
// Flow: the profile page calls start_discord_link() to get a one-time `state`, then sends the user to Discord. Discord
// redirects here with ?code&state. We look up who started the flow from `state` (so nobody can link a Discord account
// to someone else), check they're a verified intern, add them to the server with the Verified Intern, city and cohort
// roles, save their Discord name on the profile, and send them back to the profile page.
//
// Secrets (supabase secrets set ...):
//   DISCORD_CLIENT_ID, DISCORD_CLIENT_SECRET   the Discord application's OAuth2 credentials
//   DISCORD_BOT_TOKEN                          the bot that's in the server, with Manage Roles and Create Invite
//   DISCORD_GUILD_ID                           the server id
//   DISCORD_VERIFIED_ROLE_ID                   the Verified Intern role
//   DISCORD_CITY_ROLES                         JSON from city id to role id, e.g. {"sf":"123","atl":"456"}
//   DISCORD_COHORT_ROLE_ID                     optional, e.g. the Summer 2027 role
//   SITE_URL                                   e.g. https://internnest-web.pages.dev
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
//
// Deploy without JWT checks, because Discord (not a signed-in browser) calls it:
//   supabase functions deploy discord-link --no-verify-jwt

import { createClient } from "jsr:@supabase/supabase-js@2";

const env = (k: string) => Deno.env.get(k) ?? "";
const SITE = env("SITE_URL").replace(/\/$/, "");
const DISCORD = "https://discord.com/api/v10";
const REDIRECT_URI = `${env("SUPABASE_URL")}/functions/v1/discord-link`;
const STATE_MAX_AGE_MS = 15 * 60 * 1000;

const back = (result: string) => Response.redirect(`${SITE}/profile?discord=${encodeURIComponent(result)}#discord`, 302);

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state) return back("cancelled");

  const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

  // 1. Who started this? The state is single-use and expires.
  const { data: request } = await db.from("discord_link_requests").select("user_id, created_at").eq("state", state).maybeSingle();
  await db.from("discord_link_requests").delete().eq("state", state);
  if (!request || Date.now() - Date.parse(request.created_at) > STATE_MAX_AGE_MS) return back("expired");
  const userId: string = request.user_id;

  // 2. Only students get into the server.
  const { data: account } = await db.from("accounts").select("kind").eq("user_id", userId).maybeSingle();
  if (account?.kind !== "student") return back("not_verified"); // the Discord is for students only

  // 3. Exchange the code for the user's Discord token, and find out who they are on Discord.
  const tokenRes = await fetch(`${DISCORD}/oauth2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env("DISCORD_CLIENT_ID"), client_secret: env("DISCORD_CLIENT_SECRET"),
      grant_type: "authorization_code", code, redirect_uri: REDIRECT_URI,
    }),
  });
  if (!tokenRes.ok) return back("discord_error");
  const { access_token } = await tokenRes.json();
  const meRes = await fetch(`${DISCORD}/users/@me`, { headers: { Authorization: `Bearer ${access_token}` } });
  if (!meRes.ok) return back("discord_error");
  const discordUser = await meRes.json();

  // A Discord account can belong to only one InternNest account.
  const { data: taken } = await db.from("profiles").select("user_id").eq("discord_user_id", discordUser.id).neq("user_id", userId).maybeSingle();
  if (taken) return back("already_linked");

  // 4. Roles: Verified Intern, their city, and the cohort.
  const { data: profile } = await db.from("profiles").select("city_id").eq("user_id", userId).maybeSingle();
  let cityRoles: Record<string, string> = {};
  try { cityRoles = JSON.parse(env("DISCORD_CITY_ROLES") || "{}"); } catch { /* no city roles configured */ }
  const roles = [env("DISCORD_VERIFIED_ROLE_ID"), profile?.city_id ? cityRoles[profile.city_id] : "", env("DISCORD_COHORT_ROLE_ID")]
    .filter(Boolean);

  // 5. Add them to the server with those roles, or add the roles if they're already a member.
  const bot = { Authorization: `Bot ${env("DISCORD_BOT_TOKEN")}`, "Content-Type": "application/json" };
  const guild = env("DISCORD_GUILD_ID");
  const joinRes = await fetch(`${DISCORD}/guilds/${guild}/members/${discordUser.id}`, {
    method: "PUT", headers: bot, body: JSON.stringify({ access_token, roles }),
  });
  if (joinRes.status === 204) {
    for (const role of roles) {
      await fetch(`${DISCORD}/guilds/${guild}/members/${discordUser.id}/roles/${role}`, { method: "PUT", headers: bot });
    }
  } else if (!joinRes.ok) {
    return back("join_failed");
  }

  // 6. Remember the link (the browser can't set these fields).
  const { error } = await db.from("profiles").upsert(
    { user_id: userId, discord_user_id: discordUser.id, discord_username: discordUser.global_name || discordUser.username, discord_linked_at: new Date().toISOString() },
    { onConflict: "user_id", ignoreDuplicates: false },
  );
  if (error) return back("save_failed");
  return back("linked");
});
