"use client";

import Icon from "@/components/Icon";

import { useEffect, useMemo, useState } from "react";
import SiteNav from "@/components/SiteNav";
import { supabase, isSupabaseConfigured, checkSession } from "@/lib/supabase";
import { AccountKind, Profile, compatibility, getMyProfile, listPeople, myAccountKind } from "@/lib/profiles";
import { messagePerson, report } from "@/lib/conversations";
import { ACCENT, CITIES, DANGER, FONTS, SUCCESS, WARNING, button, card, chip, ghostButton, input, page } from "@/lib/brand";

const SCHEDULE: Record<string, string> = { early_bird: "Early bird", night_owl: "Night owl", flexible: "Flexible" };
const SOCIAL: Record<string, string> = { quiet: "Quiet", balanced: "Balanced", social: "Social" };
const fmtDate = (d: string | null) => (d ? new Date(d + "T00:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "");

// People & Roommates: verified students in a city, ranked by how well they'd fit as roommates.
export default function ConnectPage() {
  const [state, setState] = useState<"loading" | "signed_out" | "not_verified" | "ready">("loading");
  const [me, setMe] = useState<Profile | null>(null);
  const [cityId, setCityId] = useState("sf");
  const [people, setPeople] = useState<Profile[]>([]);
  const [roommatesOnly, setRoommatesOnly] = useState(false);
  const [sameCompany, setSameCompany] = useState(false);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [composeTo, setComposeTo] = useState<Profile | null>(null);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) { setState("signed_out"); return; }
    (async () => {
      const { user, offline } = await checkSession();
      if (offline) throw new Error("offline"); // signed in or not, nothing can load: say so below
      if (!user) { setState("signed_out"); return; }
      const kind: AccountKind | null = await myAccountKind();
      if (kind !== "student") { setState("not_verified"); return; }
      const mine = await getMyProfile().catch(() => null);
      setMe(mine);
      if (mine?.city_id) setCityId(mine.city_id);
      setState("ready");
    })().catch(() => {
      // Offline or unreachable: don't spin forever.
      setError("Couldn't reach InternNest. Check your connection and refresh.");
      setState("signed_out");
    });
  }, []);

  useEffect(() => {
    if (state !== "ready") return;
    listPeople(cityId).then(setPeople).catch((e) => setError(e.message));
  }, [state, cityId]);

  const ranked = useMemo(() => {
    const q = query.trim().toLowerCase();
    return people
      .filter((p) => !roommatesOnly || p.looking_for_roommate)
      .filter((p) => !sameCompany || (me?.company && p.company?.toLowerCase() === me.company.toLowerCase()))
      .filter((p) => !q || [p.display_name, p.school, p.company, ...p.interests].some((x) => x?.toLowerCase().includes(q)))
      .map((p) => ({ p, match: me ? compatibility(me, p) : null }))
      .sort((a, b) => (b.match?.score ?? 0) - (a.match?.score ?? 0));
  }, [people, roommatesOnly, sameCompany, query, me]);

  return (
    <div style={page}>
      <style>{FONTS}</style>
      <div style={{ maxWidth: 1100, margin: "0 auto", padding: "0 20px 60px" }}>
        <SiteNav active="Roommates" />
        <h1 style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontSize: 40, fontWeight: 400 }}>Find your people</h1>
        <p style={{ color: "rgba(255,255,255,0.55)", marginTop: 6, maxWidth: 620, lineHeight: 1.6 }}>
          Verified students interning in your city, matched by dates, budget, office and vibe. Find a roommate or just someone to explore the city with.
        </p>

        {state === "loading" && <p style={{ marginTop: 24, color: "rgba(255,255,255,0.5)" }}>Loading…</p>}
        {state === "signed_out" && (
          <Notice text={error || "Sign up with your school email to meet other students."} cta={error ? ["Try again", "/connect"] : ["Sign up →", "/signup"]} />
        )}
        {state === "not_verified" && (
          <Notice text="Only verified students can see other students. Sign up with your school (.edu) email to get verified." cta={["Back to housing", "/"]} />
        )}

        {state === "ready" && (
          <>
            {!me && <Notice text="Fill in your profile (dates, budget, vibe) to see how well you'd match with each person." cta={["Complete profile →", "/profile"]} />}

            <div style={{ ...card, marginTop: 20, display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center" }}>
              <select value={cityId} onChange={(e) => setCityId(e.target.value)} style={{ ...input, width: "auto", appearance: "none" }}>
                {CITIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search school, company, interest…" style={{ ...input, flex: 1, minWidth: 200 }} />
              <button onClick={() => setRoommatesOnly((v) => !v)} style={chip(roommatesOnly)}>Looking for roommates</button>
              {me?.company && <button onClick={() => setSameCompany((v) => !v)} style={chip(sameCompany)}>Also at {me.company}</button>}
            </div>

            {error && <p style={{ color: DANGER, marginTop: 14 }}>{error}</p>}
            {ranked.length === 0 && !error && (
              <div style={{ ...card, marginTop: 20, textAlign: "center", padding: 40, borderStyle: "dashed" }}>
                <div style={{ display: "flex", justifyContent: "center" }}><Icon name="users" size={32} color="rgba(255,255,255,0.6)" /></div>
                <p style={{ marginTop: 8, color: "rgba(255,255,255,0.6)" }}>No one here yet. Share InternNest with the interns at your company to get things started!</p>
              </div>
            )}

            <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", marginTop: 20 }}>
              {ranked.map(({ p, match }) => (
                <PersonCard key={p.user_id} p={p} score={match?.score} reasons={match?.reasons ?? []} onSayHi={() => setComposeTo(p)} />
              ))}
            </div>
          </>
        )}
      </div>
      {composeTo && <Composer to={composeTo} onClose={() => setComposeTo(null)} />}
    </div>
  );
}

function PersonCard({ p, score, reasons, onSayHi }: { p: Profile; score?: number; reasons: string[]; onSayHi: () => void }) {
  const initials = (p.display_name || "?").split(" ").map((n) => n[0]).slice(0, 2).join("").toUpperCase();
  const url = p.linkedin ? (p.linkedin.startsWith("http") ? p.linkedin : `https://${p.linkedin}`) : null;
  return (
    <div style={{ ...card, display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{ width: 48, height: 48, borderRadius: "50%", background: `linear-gradient(135deg, ${ACCENT}, ${ACCENT}88)`, display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 700, flexShrink: 0 }}>{initials}</div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontSize: 21 }}>{p.display_name}</div>
          <div style={{ fontSize: 13, color: "rgba(255,255,255,0.55)" }}>
            {[p.company && `${p.company} intern`, p.school].filter(Boolean).join(" · ")}
          </div>
        </div>
        {score != null && score > 0 && (
          <div style={{ textAlign: "center", flexShrink: 0 }}>
            <div style={{ fontSize: 20, fontWeight: 800, color: score >= 75 ? SUCCESS : score >= 50 ? ACCENT : "rgba(255,255,255,0.6)" }}>{score}%</div>
            <div style={{ fontSize: 10, color: "rgba(255,255,255,0.45)", textTransform: "uppercase", letterSpacing: "0.06em" }}>match</div>
          </div>
        )}
      </div>

      {(p.start_date || p.office_label) && (
        <div style={{ fontSize: 13, color: "rgba(255,255,255,0.7)" }}>
          {p.start_date && p.end_date && <>{fmtDate(p.start_date)} – {fmtDate(p.end_date)}</>}
          {p.office_label && <> · {p.office_label}</>}
        </div>
      )}
      {p.bio && <p style={{ fontSize: 14, color: "rgba(255,255,255,0.75)", lineHeight: 1.5 }}>{p.bio}</p>}

      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {p.looking_for_roommate && <Tag strong>Looking for a roommate{p.budget_max ? ` · up to $${p.budget_max}` : ""}</Tag>}
        {p.schedule && <Tag>{SCHEDULE[p.schedule]}</Tag>}
        {p.social && <Tag>{SOCIAL[p.social]}</Tag>}
        {p.interests.slice(0, 5).map((i) => <Tag key={i}>{i}</Tag>)}
      </div>
      {reasons.length > 0 && <div style={{ fontSize: 12, color: SUCCESS }}>✓ {reasons.join(" · ")}</div>}

      <div style={{ display: "flex", gap: 8, marginTop: "auto", paddingTop: 4 }}>
        <button onClick={onSayHi} style={{ ...button, padding: "9px 18px", fontSize: 14 }}>Say hi</button>
        {url && <a href={url} target="_blank" rel="noopener noreferrer" style={{ ...ghostButton, textDecoration: "none", padding: "9px 14px" }}>LinkedIn ↗</a>}
      </div>
    </div>
  );
}

function Composer({ to, onClose }: { to: Profile; onClose: () => void }) {
  const [msg, setMsg] = useState(to.looking_for_roommate
    ? `Hi ${to.display_name.split(" ")[0]}! I'm also looking for a roommate for my internship. Want to chat about it?`
    : `Hi ${to.display_name.split(" ")[0]}! I'm interning in the same city this summer. Want to grab coffee sometime?`);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [reporting, setReporting] = useState(false);

  const send = async () => {
    setBusy(true); setError("");
    const r = await messagePerson(to.user_id, msg);
    setBusy(false);
    if (r.ok) window.location.href = `/inbox?c=${r.conversationId}`;
    else if (r.reason === "sign_in") window.location.href = "/signup";
    else setError(r.message ?? "Couldn't send.");
  };
  const sendReport = async () => {
    const reason = window.prompt("What's wrong with this profile?");
    if (!reason) return;
    try { await report(reason, { userId: to.user_id }); setReporting(true); } catch (e) { setError(e instanceof Error ? e.message : "Couldn't report."); }
  };

  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.65)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20, zIndex: 50 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ ...card, background: "#141420", maxWidth: 440, width: "100%" }}>
        <div style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontSize: 24 }}>Message {to.display_name}</div>
        <textarea value={msg} onChange={(e) => setMsg(e.target.value)} maxLength={2000} style={{ ...input, minHeight: 110, marginTop: 14, resize: "vertical" }} />
        {error && <p style={{ color: DANGER, fontSize: 13, marginTop: 8 }}>{error}</p>}
        <button onClick={send} disabled={busy || !msg.trim()} style={{ ...button, width: "100%", marginTop: 12, opacity: busy || !msg.trim() ? 0.6 : 1 }}>{busy ? "Sending…" : "Send"}</button>
        <p style={{ fontSize: 12, color: "rgba(255,255,255,0.45)", marginTop: 10, textAlign: "center" }}>
          Meet in public first, and never send money before seeing a place in person.{" "}
          {reporting ? <span style={{ color: WARNING }}>Reported. Thank you.</span> : <button onClick={sendReport} style={{ background: "none", border: "none", color: "rgba(255,255,255,0.5)", textDecoration: "underline", cursor: "pointer", fontSize: 12 }}>Report profile</button>}
        </p>
      </div>
    </div>
  );
}

function Tag({ children, strong }: { children: React.ReactNode; strong?: boolean }) {
  return <span style={{ padding: "4px 10px", borderRadius: 100, fontSize: 12, background: strong ? `${ACCENT}22` : "rgba(255,255,255,0.06)", color: strong ? "#fff" : "rgba(255,255,255,0.65)" }}>{children}</span>;
}
function Notice({ text, cta }: { text: string; cta: [string, string] }) {
  return (
    <div style={{ ...card, marginTop: 20, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14, flexWrap: "wrap" }}>
      <span style={{ color: "rgba(255,255,255,0.8)" }}>{text}</span>
      <a href={cta[1]} style={{ ...button, textDecoration: "none", padding: "10px 20px", fontSize: 14 }}>{cta[0]}</a>
    </div>
  );
}
