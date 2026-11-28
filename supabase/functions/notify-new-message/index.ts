// Emails people when they get a new message, at most once every 15 minutes per conversation, and only if they haven't
// read it yet. Called by a Supabase Database Webhook on INSERT into public.messages.
//
// Secrets: RESEND_API_KEY (https://resend.com), NOTIFY_FROM (e.g. "InternNest <hello@yourdomain.com>"),
//          WEBHOOK_SECRET (any long random string, also set as the x-webhook-secret header on the webhook), SITE_URL.
// Deploy:  supabase functions deploy notify-new-message --no-verify-jwt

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
const QUIET_MINUTES = 15;

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));

Deno.serve(async (req) => {
  if (!secretMatches(req.headers.get("x-webhook-secret"))) {
    return new Response("forbidden", { status: 403 });
  }
  const payload = await req.json();
  const message = payload?.record;
  if (payload?.type !== "INSERT" || !message?.conversation_id) return new Response("ignored");

  const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

  const { data: members } = await db.from("conversation_members").select("user_id, last_read_at")
    .eq("conversation_id", message.conversation_id).neq("user_id", message.sender_id);
  const { data: sender } = await db.from("profiles").select("display_name").eq("user_id", message.sender_id).maybeSingle();
  const senderName = sender?.display_name || "An intern";

  for (const m of members ?? []) {
    // Already read it, or turned emails off?
    if (m.last_read_at && Date.parse(m.last_read_at) >= Date.parse(message.created_at)) continue;
    const { data: prefs } = await db.from("profiles").select("email_notifications").eq("user_id", m.user_id).maybeSingle();
    if (prefs && prefs.email_notifications === false) continue;

    // One email per conversation per quiet period.
    const { data: last } = await db.from("message_notifications").select("last_emailed_at")
      .eq("conversation_id", message.conversation_id).eq("user_id", m.user_id).maybeSingle();
    if (last && Date.now() - Date.parse(last.last_emailed_at) < QUIET_MINUTES * 60_000) continue;

    const { data: user } = await db.auth.admin.getUserById(m.user_id);
    const email = user?.user?.email;
    if (!email) continue;

    const link = `${env("SITE_URL").replace(/\/$/, "")}/inbox?c=${message.conversation_id}`;
    const snippet = escapeHtml(String(message.body).slice(0, 200));
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env("RESEND_API_KEY")}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: env("NOTIFY_FROM"),
        to: email,
        subject: `${senderName} sent you a message on InternNest`,
        html: `<p><b>${escapeHtml(senderName)}</b> wrote:</p><blockquote>${snippet}</blockquote>
               <p><a href="${link}">Reply on InternNest</a></p>
               <p style="color:#888;font-size:12px">Never send money before seeing a place in person.
               You can turn these emails off in your profile.</p>`,
      }),
    });
    if (res.ok) {
      await db.from("message_notifications").upsert({
        conversation_id: message.conversation_id, user_id: m.user_id, last_emailed_at: new Date().toISOString(),
      });
    }
  }
  return new Response("ok");
});
