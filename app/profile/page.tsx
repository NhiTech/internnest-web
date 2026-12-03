"use client";

import Icon from "@/components/Icon";

import { useEffect, useState } from "react";
import SiteNav from "@/components/SiteNav";
import MyListings from "@/components/MyListings";
import { Billing, FREE_UNTIL, MAX_REFERRAL_SEASONS, PLANS, STRIPE_ENABLED, Subscription, myBilling, mySubscription, referralLink, seasonOf, startCheckout } from "@/lib/billing";
import { supabase, isSupabaseConfigured, checkSession } from "@/lib/supabase";
import { geocode, approximate } from "@/lib/geo";
import {
  AccountKind, EMPTY_PROFILE, INTERESTS, Profile, SKILLS, getMyProfile, myAccountKind, saveMyProfile,
} from "@/lib/profiles";
import { ACCENT, CITIES, DANGER, FONTS, SUCCESS, WARNING, button, card, chip, ghostButton, input, label, page } from "@/lib/brand";

type Draft = Omit<Profile, "user_id">;

const KIND_TEXT: Record<AccountKind, { text: string; color: string }> = {
  student: { text: "✓ Verified student", color: SUCCESS },
  landlord: { text: "✓ Verified landlord", color: SUCCESS },
  unverified: { text: "Not verified yet", color: WARNING },
};

// Discord sign-in sends people back to the discord-link Edge Function, which links the account and assigns roles.
const DISCORD_CLIENT_ID = process.env.NEXT_PUBLIC_DISCORD_CLIENT_ID;
const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://zezqiuhudfbpivylmprv.supabase.co";

export default function ProfilePage() {
  const [state, setState] = useState<"loading" | "signed_out" | "ready">("loading");
  const [kind, setKind] = useState<AccountKind | null>(null);
  // Landlords get a simpler profile: no vibe, roommates or Discord (those are for students).
  const [isLandlordView, setIsLandlordView] = useState(false);
  const [p, setP] = useState<Draft>(EMPTY_PROFILE);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [officeQuery, setOfficeQuery] = useState("");
  const [welcome, setWelcome] = useState(false);
  const [discordNote, setDiscordNote] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setWelcome(params.get("welcome") === "1");
    const d = params.get("discord");
    const DISCORD_RESULTS: Record<string, string> = {
      linked: "Discord linked! You're in the server with your city's channels.",
      not_verified: "The Discord is for students only. Sign up with your school email.",
      already_linked: "That Discord account is already linked to another InternNest account.",
      expired: "That link expired. Please try again.",
      cancelled: "Discord linking was cancelled.",
    };
    if (d) setDiscordNote(DISCORD_RESULTS[d] ?? "We couldn't link Discord. Please try again.");

    if (!isSupabaseConfigured || !supabase) { setState("signed_out"); return; }
    (async () => {
      const { user, offline } = await checkSession();
      if (offline) throw new Error("offline"); // handled below: a note instead of a sign-up prompt that would mislead
      if (!user) { setState("signed_out"); return; }
      const data = { user };
      const k = await myAccountKind();
      setKind(k);
      setIsLandlordView(k === "landlord" || (k !== "student" && data.user.user_metadata?.role === "landlord"));
      const mine = await getMyProfile().catch(() => null);
      if (mine) {
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { user_id, ...rest } = mine;
        setP({ ...EMPTY_PROFILE, ...rest });
      } else {
        // First visit: start from what they entered at sign-up.
        const m = data.user.user_metadata ?? {};
        setP({
          ...EMPTY_PROFILE,
          display_name: m.name ?? "",
          school: m.school || null,
          company: m.company || null,
          city_id: CITIES.find((c) => c.name === m.city)?.id ?? null,
          start_date: m.startDate || null,
          end_date: m.endDate || null,
          bio: m.bio || null,
          linkedin: m.linkedin || null,
          interests: Array.isArray(m.interests) ? m.interests.filter((i: string) => INTERESTS.includes(i)) : [],
        });
      }
      setState("ready");
    })().catch(() => {
      // Offline or unreachable: show the signed-out view with a note instead of "Loading…" forever.
      setDiscordNote("Couldn't reach InternNest. Check your connection and refresh.");
      setState("signed_out");
    });
  }, []);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => { setP((x) => ({ ...x, [k]: v })); setSaved(false); };
  const toggleIn = (k: "interests" | "skills", v: string) =>
    set(k, p[k].includes(v) ? p[k].filter((x) => x !== v) : [...p[k], v].slice(0, 15));

  const setOffice = async () => {
    if (officeQuery.trim().length < 3) return;
    const city = CITIES.find((c) => c.id === p.city_id)?.name;
    const found = await geocode(officeQuery, city);
    if (!found) { setError("Couldn't find that office. Try the full street address."); return; }
    const area = approximate(found);
    setError("");
    setP((x) => ({ ...x, office_label: officeQuery.trim(), office_lat: area.lat, office_lng: area.lng }));
    setSaved(false);
  };

  const save = async () => {
    setError("");
    if (!p.display_name.trim()) { setError("Add your name so other interns know who you are."); return; }
    setBusy(true);
    try {
      await saveMyProfile({ ...p, display_name: p.display_name.trim() });
      setSaved(true);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Couldn't save your profile.");
    } finally {
      setBusy(false);
    }
  };

  const linkDiscord = async () => {
    if (!supabase || !DISCORD_CLIENT_ID) return;
    const { data, error } = await supabase.rpc("start_discord_link");
    if (error || !data) { setDiscordNote(error?.message ?? "Couldn't start linking."); return; }
    const q = new URLSearchParams({
      client_id: DISCORD_CLIENT_ID, response_type: "code", scope: "identify guilds.join",
      redirect_uri: `${SUPABASE_URL}/functions/v1/discord-link`, state: data as string, prompt: "consent",
    });
    window.location.href = `https://discord.com/oauth2/authorize?${q}`;
  };

  const isIntern = kind === "student";
  const steps = isLandlordView ? [
    { done: false, text: "Post your first listing, with photos and a description" },
    { done: false, text: "Upload proof of ownership or management to get verified" },
    { done: false, text: "Share your referral link with other landlords for free seasons" },
  ] : [
    { done: !!p.office_lat, text: "Set your office, so we can sort housing by commute" },
    { done: !!p.schedule && p.interests.length > 0, text: "Add your vibe: schedule, social energy and interests" },
    { done: !!p.discord_username, text: "Link Discord to join your city's channels" },
  ];

  return (
    <div style={page}>
      <style>{FONTS}</style>
      <div style={{ maxWidth: 760, margin: "0 auto", padding: "0 20px 60px" }}>
        <SiteNav active="Profile" />

        {state === "loading" && <p style={{ color: "rgba(255,255,255,0.5)" }}>Loading…</p>}

        {state === "signed_out" && discordNote.startsWith("Couldn't reach") && (
          <div role="alert" style={{ ...card, textAlign: "center", padding: 40 }}>
            <div style={{ display: "flex", justifyContent: "center" }}><Icon name="alert" size={40} color="#f0b34a" /></div>
            <p style={{ color: "rgba(255,255,255,0.75)", marginTop: 8 }}>{discordNote}</p>
            <a href="/profile" style={{ ...button, display: "inline-block", marginTop: 18, textDecoration: "none" }}>Try again</a>
          </div>
        )}
        {state === "signed_out" && !discordNote.startsWith("Couldn't reach") && (
          <div style={{ ...card, textAlign: "center", padding: 40 }}>
            <div style={{ display: "flex", justifyContent: "center" }}><Icon name="users" size={40} color="rgba(255,255,255,0.7)" /></div>
            <h1 style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontSize: 30, fontWeight: 400, marginTop: 10 }}>Your intern profile</h1>
            <p style={{ color: "rgba(255,255,255,0.55)", marginTop: 8 }}>Sign up to find roommates and meet interns in your city.</p>
            <a href="/signup" style={{ ...button, display: "inline-block", marginTop: 18, textDecoration: "none" }}>Sign up →</a>
            <p style={{ marginTop: 12, fontSize: 13 }}><a href="/login" style={{ color: "rgba(255,255,255,0.6)" }}>Already have an account? Log in</a></p>
          </div>
        )}

        {state === "ready" && (
          <>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 12, flexWrap: "wrap" }}>
              <div>
                <h1 style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontSize: 36, fontWeight: 400 }}>Your profile</h1>
                {kind && <div style={{ fontSize: 14, color: KIND_TEXT[kind].color, fontWeight: 600, marginTop: 4 }}>{KIND_TEXT[kind].text}</div>}
              </div>
              <a href="/inbox" style={{ ...ghostButton, textDecoration: "none" }}>Inbox</a>
            </div>
            {kind === "unverified" && (
              <p style={{ fontSize: 13, color: "rgba(255,255,255,0.55)", marginTop: 8, lineHeight: 1.6 }}>
                Students are verified by signing up with their school (.edu) email. Landlords are verified when we approve proof of ownership.
              </p>
            )}

            {welcome && (
              <div style={{ ...card, marginTop: 20, borderColor: `${ACCENT}55`, background: `${ACCENT}10` }}>
                <div style={{ fontSize: 17, fontWeight: 700 }}>Welcome to InternNest! Three quick steps:</div>
                {steps.map((s, i) => (
                  <div key={i} style={{ marginTop: 10, fontSize: 14, color: s.done ? SUCCESS : "rgba(255,255,255,0.8)" }}>
                    {s.done ? "✓" : `${i + 1}.`} {s.text}
                  </div>
                ))}
              </div>
            )}

            <MyListings />

            <Section title="About you">
              <Grid>
                <Field label="Name"><input style={input} value={p.display_name} onChange={(e) => set("display_name", e.target.value)} placeholder="Jordan Lee" /></Field>
                <Field label="Internship city">
                  <select style={{ ...input, appearance: "none" }} value={p.city_id ?? ""} onChange={(e) => set("city_id", e.target.value || null)}>
                    <option value="">Choose a city</option>
                    {CITIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </Field>
                {!isLandlordView && <Field label="School"><input style={input} value={p.school ?? ""} onChange={(e) => set("school", e.target.value || null)} placeholder="Georgia Tech" /></Field>}
                <Field label={isLandlordView ? "Company or property name" : "Company"}><input style={input} value={p.company ?? ""} onChange={(e) => set("company", e.target.value || null)} placeholder={isLandlordView ? "Bay Property Management" : "Meta"} /></Field>
{!isLandlordView && (<>
                <Field label="Internship starts"><input type="date" style={input} value={p.start_date ?? ""} onChange={(e) => set("start_date", e.target.value || null)} /></Field>
                <Field label="Internship ends"><input type="date" style={input} value={p.end_date ?? ""} onChange={(e) => set("end_date", e.target.value || null)} /></Field>
              </>)}
              </Grid>
{!isLandlordView && (
              <Field label="Office">
                <div style={{ display: "flex", gap: 8 }}>
                  <input style={input} value={officeQuery} onChange={(e) => setOfficeQuery(e.target.value)} placeholder={p.office_label ?? "Office address, e.g. 1 Hacker Way"} />
                  <button type="button" onClick={setOffice} style={{ ...ghostButton, flexShrink: 0 }}>Set</button>
                </div>
                {p.office_label && <p style={{ fontSize: 12, color: SUCCESS, marginTop: 6 }}>{p.office_label} (only the general area is stored)</p>}
              </Field>
              )}
              <Field label="Short bio">
                <textarea style={{ ...input, minHeight: 80, resize: "vertical" }} maxLength={500} value={p.bio ?? ""} onChange={(e) => set("bio", e.target.value || null)} placeholder="CS @ Georgia Tech, SWE intern at Meta this summer. Looking for hiking buddies!" />
              </Field>
              <Field label="LinkedIn (optional)"><input style={input} value={p.linkedin ?? ""} onChange={(e) => set("linkedin", e.target.value || null)} placeholder="linkedin.com/in/you" /></Field>
            </Section>

            {!isLandlordView && (<>
            <Section title="Your vibe">
              <Field label="Schedule">
                <Chips value={p.schedule} onChange={(v) => set("schedule", v)} options={[["early_bird", "Early bird"], ["night_owl", "Night owl"], ["flexible", "Flexible"]]} />
              </Field>
              <Field label="Social energy">
                <Chips value={p.social} onChange={(v) => set("social", v)} options={[["quiet", "Quiet"], ["balanced", "Balanced"], ["social", "Social"]]} />
              </Field>
              <Field label="Interests">
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {INTERESTS.map((i) => <button type="button" key={i} onClick={() => toggleIn("interests", i)} style={chip(p.interests.includes(i))}>{i}</button>)}
                </div>
              </Field>
              <Field label="What you work on">
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {SKILLS.map((i) => <button type="button" key={i} onClick={() => toggleIn("skills", i)} style={chip(p.skills.includes(i))}>{i}</button>)}
                </div>
              </Field>
            </Section>

            <Section title="Roommates">
              <label style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 15, cursor: "pointer" }}>
                <input type="checkbox" checked={p.looking_for_roommate} onChange={(e) => set("looking_for_roommate", e.target.checked)} />
                I&apos;m looking for a roommate
              </label>
              {p.looking_for_roommate && (
                <>
                  <Grid>
                    <Field label="Budget from ($/mo)"><input type="number" min={0} step={50} style={input} value={p.budget_min ?? ""} onChange={(e) => set("budget_min", e.target.value ? Number(e.target.value) : null)} /></Field>
                    <Field label="Budget up to ($/mo)"><input type="number" min={0} step={50} style={input} value={p.budget_max ?? ""} onChange={(e) => set("budget_max", e.target.value ? Number(e.target.value) : null)} /></Field>
                  </Grid>
                  <Field label="Neighborhoods you like (comma separated)">
                    <input style={input} value={p.neighborhoods.join(", ")} onChange={(e) => set("neighborhoods", e.target.value.split(",").map((x) => x.trim()).filter(Boolean).slice(0, 10))} placeholder="Midtown, Mission, Capitol Hill" />
                  </Field>
                  <Field label={`Tidiness: ${p.cleanliness ?? "–"} / 5`}>
                    <input type="range" min={1} max={5} value={p.cleanliness ?? 3} onChange={(e) => set("cleanliness", Number(e.target.value))} style={{ width: "100%", accentColor: ACCENT }} />
                  </Field>
                  <Field label="Guests over">
                    <Chips value={p.guests} onChange={(v) => set("guests", v)} options={[["rarely", "Rarely"], ["sometimes", "Sometimes"], ["often", "Often"]]} />
                  </Field>
                  <Grid>
                    <Field label="Smoking"><Chips value={p.smoking == null ? null : p.smoking ? "yes" : "no"} onChange={(v) => set("smoking", v == null ? null : v === "yes")} options={[["no", "Non-smoker"], ["yes", "Smoker"]]} /></Field>
                    <Field label="Pets"><Chips value={p.pets == null ? null : p.pets ? "yes" : "no"} onChange={(v) => set("pets", v == null ? null : v === "yes")} options={[["no", "No pets"], ["yes", "Have / OK with pets"]]} /></Field>
                  </Grid>
                  <Field label="Roommate preference (optional)">
                    <Chips value={p.roommate_gender_pref} onChange={(v) => set("roommate_gender_pref", v)} options={[["any", "Anyone"], ["women", "Women"], ["men", "Men"], ["nonbinary", "Nonbinary"]]} />
                  </Field>
                </>
              )}
            </Section>

            <Section title="Privacy">
              <label style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 15, cursor: "pointer" }}>
                <input type="checkbox" checked={p.discoverable} onChange={(e) => set("discoverable", e.target.checked)} />
                Show my profile to other students
              </label>
              <p style={{ fontSize: 12, color: "rgba(255,255,255,0.45)", marginTop: 6 }}>Off by default. Turn it on to appear in roommate matches and so other interns can message you. Only verified students can see profiles; landlords and visitors can&apos;t.</p>
              <label style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 15, cursor: "pointer", marginTop: 12 }}>
                <input type="checkbox" checked={p.email_notifications ?? true} onChange={(e) => set("email_notifications", e.target.checked)} />
                Email me when I get a new message
              </label>
            </Section>

            <Section title="Discord" id="discord">
              {p.discord_username ? (
                <p style={{ fontSize: 14, color: SUCCESS }}>✓ Linked as <b>{p.discord_username}</b></p>
              ) : !isIntern ? (
                <p style={{ fontSize: 14, color: "rgba(255,255,255,0.55)" }}>The InternNest Discord is for students only.</p>
              ) : DISCORD_CLIENT_ID ? (
                <button type="button" onClick={linkDiscord} style={{ ...button, background: "#5865F2" }}>Link Discord</button>
              ) : (
                <p style={{ fontSize: 14, color: "rgba(255,255,255,0.55)" }}>Discord linking is coming soon.</p>
              )}
              {discordNote && <p style={{ fontSize: 13, color: discordNote.startsWith("Discord linked!") ? SUCCESS : WARNING, marginTop: 8 }}>{discordNote}</p>}
            </Section>
            </>)}

            {isLandlordView && (
              <Section title="Notifications">
                <label style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 15, cursor: "pointer" }}>
                  <input type="checkbox" checked={p.email_notifications ?? true} onChange={(e) => set("email_notifications", e.target.checked)} />
                  Email me when a student messages me about a listing
                </label>
              </Section>
            )}

            <InviteCard isLandlord={isLandlordView} />

            {error && <p style={{ color: DANGER, fontSize: 14, marginTop: 16 }}>{error}</p>}
            <div style={{ display: "flex", alignItems: "center", gap: 14, marginTop: 20, position: "sticky", bottom: 16 }}>
              <button onClick={save} disabled={busy} style={{ ...button, opacity: busy ? 0.6 : 1, boxShadow: "0 6px 24px rgba(0,0,0,0.4)" }}>{busy ? "Saving…" : "Save profile"}</button>
              {saved && <span style={{ color: SUCCESS, fontSize: 14 }}>✓ Saved</span>}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function Section({ title, children, id }: { title: string; children: React.ReactNode; id?: string }) {
  return (
    <section id={id} style={{ ...card, marginTop: 20, display: "flex", flexDirection: "column", gap: 16 }}>
      <h2 style={{ fontSize: 13, fontWeight: 700, color: ACCENT, textTransform: "uppercase", letterSpacing: "0.08em" }}>{title}</h2>
      {children}
    </section>
  );
}
function Grid({ children }: { children: React.ReactNode }) {
  return <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14 }}>{children}</div>;
}
function Field({ label: text, children }: { label: string; children: React.ReactNode }) {
  return <div><span style={label}>{text}</span>{children}</div>;
}
function Chips<T extends string>({ value, onChange, options }: { value: T | null; onChange: (v: T | null) => void; options: [T, string][] }) {
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
      {options.map(([v, text]) => (
        <button type="button" key={v} onClick={() => onChange(value === v ? null : v)} style={chip(value === v)}>{text}</button>
      ))}
    </div>
  );
}

function InviteCard({ isLandlord }: { isLandlord: boolean }) {
  const [b, setB] = useState<Billing | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => { myBilling().then(setB).catch(() => undefined); }, []);
  if (!b) return null;

  const link = referralLink(b.referral_code);
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch {}
  };
  const extended = b.free_until > FREE_UNTIL;

  return (
    <Section title="Invite & earn" id="invite">
      {isLandlord ? (
        <>
          <p style={{ fontSize: 15, lineHeight: 1.6 }}>
            Your listings are <b>free through {seasonOf(b.free_until)}</b>
            {extended ? " (extended by your referrals)" : ""}. Paid plans start with Fall 2027.
          </p>
          {b.founding_partner && (
            <p style={{ fontSize: 14, color: SUCCESS }}>⭐ Founding partner: 50% off your first paid year.</p>
          )}
          <p style={{ fontSize: 13, color: "rgba(255,255,255,0.6)" }}>
            Refer another landlord: when their listing is verified, you get one more season free (up to {MAX_REFERRAL_SEASONS}).
          </p>
          {STRIPE_ENABLED && <PlanPicker freeThrough={seasonOf(b.free_until)} />}
        </>
      ) : (
        <p style={{ fontSize: 14, color: "rgba(255,255,255,0.7)", lineHeight: 1.6 }}>
          Know an intern leaving their place, or a landlord near an office? Invite them. Every verified listing helps the
          next intern find a home, and referrals earn you a Founding Member badge.
        </p>
      )}
      <div style={{ display: "flex", gap: 8 }}>
        <input readOnly value={link} style={{ ...input, fontSize: 13 }} onFocus={(e) => e.currentTarget.select()} />
        <button type="button" onClick={copy} style={{ ...ghostButton, flexShrink: 0 }}>{copied ? "✓ Copied" : "Copy link"}</button>
      </div>
      <div style={{ fontSize: 13, color: "rgba(255,255,255,0.6)" }}>
        {b.referrals_earned} verified · {b.referrals_pending} waiting for their first verified listing
        {!isLandlord && b.referrals_earned > 0 && <span style={{ color: ACCENT, fontWeight: 700 }}> · Founding Member</span>}
      </div>
    </Section>
  );
}

function PlanPicker({ freeThrough }: { freeThrough: string }) {
  const [sub, setSub] = useState<Subscription | null>(null);
  const [yearly, setYearly] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  useEffect(() => { mySubscription().then(setSub).catch(() => undefined); }, []);

  if (sub && ["active", "trialing", "past_due"].includes(sub.status)) {
    const plan = PLANS.find((x) => x.id === sub.plan)?.name ?? sub.plan;
    return (
      <p style={{ fontSize: 14, color: SUCCESS }}>
        ✓ {plan} ({sub.billing_interval === "year" ? "yearly" : "per season"}){sub.status === "trialing" ? ` · free through ${freeThrough}` : ""}
      </p>
    );
  }
  const buy = async (plan: "landlord" | "plus" | "pm") => {
    setError(""); setBusy(plan);
    try { await startCheckout(plan, yearly ? "year" : "season"); } catch (e) { setError(e instanceof Error ? e.message : "Checkout failed."); setBusy(""); }
  };
  return (
    <div>
      <div style={{ fontSize: 14, fontWeight: 600 }}>Choose a plan now. You won&apos;t be charged until after {freeThrough}.</div>
      <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, marginTop: 8, cursor: "pointer" }}>
        <input type="checkbox" checked={yearly} onChange={(e) => setYearly(e.target.checked)} /> Yearly (save up to 30%)
      </label>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
        {PLANS.filter((x) => x.id !== "intern").map((x) => (
          <button key={x.id} type="button" disabled={!!busy} onClick={() => buy(x.id as "landlord" | "plus" | "pm")} style={chip(false)}>
            {busy === x.id ? "Opening…" : `${x.name} · $${yearly ? x.perYear : x.perSeason}`}
          </button>
        ))}
      </div>
      {error && <p style={{ color: DANGER, fontSize: 13, marginTop: 8 }}>{error}</p>}
    </div>
  );
}
