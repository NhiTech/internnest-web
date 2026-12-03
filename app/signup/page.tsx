"use client";

import { useEffect, useState } from "react";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import { claimRememberedReferral, rememberReferral } from "@/lib/billing";
import { myAccountKind } from "@/lib/profiles";

import { ACCENT } from "@/lib/brand";
const CITIES = [
  "San Francisco", "New York", "Boston", "Chicago",
  "Atlanta", "Seattle", "Los Angeles", "Washington, DC",
];
// Personal email providers can't show where someone studies or works, so interns can't verify with them.
const PERSONAL_EMAIL_DOMAINS = [
  "gmail.com", "yahoo.com", "outlook.com", "hotmail.com", "icloud.com", "me.com", "aol.com", "proton.me", "protonmail.com", "live.com",
];

const INTERESTS = [
  "Hiking", "Food", "Fitness", "Tech", "Music", "Art",
  "Gaming", "Coffee", "Travel", "Sports", "Reading", "Nightlife",
];

const page: React.CSSProperties = {
  minHeight: "100vh", background: "#0A0A0F", color: "#fff",
  fontFamily: "'DM Sans', sans-serif", display: "flex",
  alignItems: "center", justifyContent: "center", padding: "40px 20px",
  position: "relative", overflow: "hidden",
};
const card: React.CSSProperties = {
  position: "relative", zIndex: 1, width: "100%", maxWidth: 440,
  background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)",
  borderRadius: 24, padding: 36,
};
const label: React.CSSProperties = {
  fontSize: 13, fontWeight: 600, color: "rgba(255,255,255,0.6)",
  marginBottom: 7, display: "block", letterSpacing: "0.02em",
};
const input: React.CSSProperties = {
  width: "100%", minWidth: 0, boxSizing: "border-box", padding: "13px 16px", borderRadius: 12,
  border: "1px solid rgba(255,255,255,0.1)", background: "rgba(255,255,255,0.04)",
  color: "#fff", fontSize: 15, fontFamily: "'DM Sans', sans-serif", outline: "none",
};

export default function SignupPage() {
  const [status, setStatus] = useState<"form" | "code" | "done" | "stub">("form");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [code, setCode] = useState("");
  // What the database decided for this email: only school emails become verified students.
  const [verifiedStudent, setVerifiedStudent] = useState(true);
  const [resent, setResent] = useState(false);
  const [f, setF] = useState({
    name: "", email: "", school: "", city: CITIES[0],
    company: "", startDate: "", endDate: "", budget: "", bio: "", linkedin: "",
  });
  const [interests, setInterests] = useState<string[]>([]);
  // Students sign up with their school email; landlords with any email. The database decides who is verified.
  const [role, setRole] = useState<"intern" | "landlord">("intern");
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("role") === "landlord") setRole("landlord");
    rememberReferral();
  }, []);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF({ ...f, [k]: e.target.value });
  const toggleInterest = (i: string) =>
    setInterests((prev) => (prev.includes(i) ? prev.filter((x) => x !== i) : [...prev, i]));
  const emailDomain = f.email.trim().toLowerCase().split("@")[1] ?? "";
  const isEdu = /\.edu$/.test(emailDomain);
  const isPersonal = PERSONAL_EMAIL_DOMAINS.includes(emailDomain);
  const eduOk = role === "landlord" || (emailDomain !== "" && !isPersonal);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!eduOk) { setError("Students: use your school email (.edu) so we can verify you."); return; }
    setBusy(true);
    const profile = { ...f, interests, role };
    localStorage.setItem("internnest_user", JSON.stringify(profile));

    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.auth.signInWithOtp({
        email: f.email.trim(),
        options: { data: profile },
      });
      setBusy(false);
      if (error) { setError(error.message); return; }
      setStatus("code");
    } else {
      setBusy(false);
      setStatus("stub");
    }
  };

  const verify = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    if (isSupabaseConfigured && supabase) {
      const { error } = await supabase.auth.verifyOtp({ email: f.email.trim(), token: code.trim(), type: "email" });
      setBusy(false);
      if (error) { setError("Invalid or expired code — try again."); return; }
      await claimRememberedReferral();
      if (role === "intern") setVerifiedStudent((await myAccountKind()) === "student");
      setStatus("done");
    } else {
      setBusy(false);
      setStatus("done");
    }
  };

  return (
    <div style={page}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Instrument+Serif:ital@0;1&display=swap');
        input:focus,select:focus,textarea:focus{border-color:${ACCENT}!important;box-shadow:0 0 0 3px ${ACCENT}22}
        select option{background:#1a1a2e;color:#fff}`}</style>
      <div style={{ position: "fixed", top: "-15%", right: "-10%", width: 600, height: 600, borderRadius: "50%", background: `radial-gradient(circle, ${ACCENT}12, transparent 65%)`, pointerEvents: "none" }} />

      <div style={card}>
        <a href="/" style={{ color: "rgba(255,255,255,0.5)", fontSize: 13, textDecoration: "none" }}>← Back to InternNest</a>

        {status === "done" || status === "stub" ? (
          <div style={{ textAlign: "center", paddingTop: 24 }}>
            <div style={{ fontSize: 40 }}>🪺</div>
            <h1 style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontSize: 30, fontWeight: 400, marginTop: 10 }}>{role === "landlord" ? "Welcome!" : verifiedStudent ? "You're in!" : "Almost there"}</h1>
            <p style={{ color: "rgba(255,255,255,0.55)", fontSize: 15, marginTop: 10, lineHeight: 1.6 }}>
              {role === "landlord"
                ? "Your account is set up. Post a listing and upload proof of ownership to get verified."
                : verifiedStudent
                  ? "Your intern profile is set up. Welcome to InternNest."
                  : `We couldn't verify ${emailDomain} as a school email. You can still browse listings, but to message posters and meet other interns, sign up with your school email.`}
            </p>
            <a href="/profile?welcome=1" style={{ display: "inline-block", marginTop: 22, padding: "13px 30px", borderRadius: 100, background: ACCENT, color: "#fff", fontWeight: 600, textDecoration: "none" }}>Set up your profile →</a>
          </div>
        ) : status === "code" ? (
          <>
            <h1 style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontSize: 32, fontWeight: 400, marginTop: 18 }}>Check your email</h1>
            <p style={{ color: "rgba(255,255,255,0.5)", fontSize: 14, marginTop: 6, marginBottom: 24 }}>
              We sent a 6-digit code to <b>{f.email}</b>. Enter it to confirm it&apos;s you.
            </p>
            <form onSubmit={verify} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <input required inputMode="numeric" autoComplete="one-time-code" maxLength={6} aria-label="6-digit code" style={{ ...input, textAlign: "center", fontSize: 24, letterSpacing: 8 }} placeholder="000000" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} />
              {error && <p style={{ color: "#ff6b6b", fontSize: 13 }}>{error}</p>}
              <button type="submit" disabled={busy} style={{ padding: "14px", borderRadius: 100, border: "none", background: ACCENT, color: "#fff", fontSize: 15, fontWeight: 700, cursor: busy ? "not-allowed" : "pointer", opacity: busy ? 0.6 : 1 }}>
                {busy ? "Verifying…" : "Verify & create account"}
              </button>
              <button type="button" disabled={busy || resent} onClick={async () => {
                if (!supabase) return;
                setError("");
                const { error } = await supabase.auth.signInWithOtp({ email: f.email.trim(), options: { data: { ...f, interests, role } } });
                if (error) setError(error.message); else setResent(true);
              }} style={{ background: "none", border: "none", color: ACCENT, fontSize: 13, cursor: resent ? "default" : "pointer", opacity: resent ? 0.6 : 1 }}>
                {resent ? "New code sent" : "Resend code"}
              </button>
              <button type="button" onClick={() => setStatus("form")} style={{ background: "none", border: "none", color: "rgba(255,255,255,0.45)", fontSize: 13, cursor: "pointer" }}>← Edit details</button>
            </form>
          </>
        ) : (
          <>
            <h1 style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontSize: 34, fontWeight: 400, marginTop: 18 }}>Create your account</h1>
            <p style={{ color: "rgba(255,255,255,0.5)", fontSize: 14, marginTop: 6, marginBottom: 24 }}>
              {role === "intern"
                ? "For interns: find housing near your office and meet your people."
                : "For landlords and property managers: list short-term housing for interns."}
            </p>

            <div style={{ display: "flex", gap: 10, marginBottom: 20 }}>
              {([["intern", "🎓 I'm a student"], ["landlord", "🏠 I'm a landlord"]] as const).map(([v, text]) => (
                <button key={v} type="button" onClick={() => setRole(v)} style={{
                  flex: 1, padding: "12px", borderRadius: 14, cursor: "pointer",
                  background: role === v ? `${ACCENT}22` : "rgba(255,255,255,0.04)",
                  border: role === v ? `1.5px solid ${ACCENT}` : "1px solid rgba(255,255,255,0.1)",
                  color: role === v ? "#fff" : "rgba(255,255,255,0.6)", fontSize: 14, fontWeight: 600, fontFamily: "'DM Sans', sans-serif",
                }}>{text}</button>
              ))}
            </div>

            <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div><label style={label} htmlFor="signup-field-1">Full name</label>
                <input id="signup-field-1" required style={input} placeholder="Jordan Lee" value={f.name} onChange={set("name")} /></div>

              <div><label style={label} htmlFor="signup-field-2">{role === "intern" ? "School email (.edu)" : "Email"}</label>
                <input id="signup-field-2" required type="email" style={input} placeholder={role === "intern" ? "you@university.edu" : "you@property.com"} value={f.email} onChange={set("email")} />
                {role === "intern" && f.email.includes("@") && isPersonal && <p style={{ color: "#f0b34a", fontSize: 12, marginTop: 6 }}>Personal emails can&apos;t be verified. Use your school email.</p>}
                {role === "intern" && isEdu && <p style={{ color: "#3ecf8e", fontSize: 12, marginTop: 6 }}>✓ School emails are verified automatically.</p>}
                {role === "intern" && emailDomain.includes(".") && !isEdu && !isPersonal && <p style={{ color: "#f0b34a", fontSize: 12, marginTop: 6 }}>InternNest is for students. If this isn&apos;t a school email, use your .edu email instead, or your account won&apos;t be verified.</p>}
                {role === "landlord" && <p style={{ color: "rgba(255,255,255,0.45)", fontSize: 12, marginTop: 6 }}>After you post, upload proof of ownership or management to get verified.</p>}</div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 14 }}>
                <div><label style={label} htmlFor="signup-field-3">School</label>
                  <input id="signup-field-3" style={input} placeholder="University of…" value={f.school} onChange={set("school")} /></div>
                <div><label style={label} htmlFor="signup-field-4">Company</label>
                  <input id="signup-field-4" style={input} placeholder="e.g. Meta" value={f.company} onChange={set("company")} /></div>
              </div>

              <div><label style={label} htmlFor="signup-field-5">Internship city</label>
                <select id="signup-field-5" style={{ ...input, appearance: "none", cursor: "pointer" }} value={f.city} onChange={set("city")}>
                  {CITIES.map((c) => <option key={c}>{c}</option>)}
                </select></div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 14 }}>
                <div><label style={label} htmlFor="signup-field-6">Start date</label>
                  <input id="signup-field-6" type="date" style={input} value={f.startDate} onChange={set("startDate")} /></div>
                <div><label style={label} htmlFor="signup-field-7">End date</label>
                  <input id="signup-field-7" type="date" style={input} value={f.endDate} onChange={set("endDate")} /></div>
              </div>

              <div><label style={label} htmlFor="signup-field-8">Monthly budget ($)</label>
                <input id="signup-field-8" type="number" style={input} placeholder="2000" value={f.budget} onChange={set("budget")} /></div>

              <div><label style={label} htmlFor="signup-field-9">LinkedIn (optional — so others can connect)</label>
                <input id="signup-field-9" style={input} placeholder="linkedin.com/in/you" value={f.linkedin} onChange={set("linkedin")} /></div>

              <div>
                <span style={label} id="signup-interests-label">Interests (pick a few — helps you find your people)</span>
                <div role="group" aria-labelledby="signup-interests-label" style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {INTERESTS.map((i) => {
                    const on = interests.includes(i);
                    return (
                      <button type="button" key={i} aria-pressed={on} onClick={() => toggleInterest(i)} style={{
                        padding: "7px 14px", borderRadius: 100, cursor: "pointer",
                        fontSize: 13, fontFamily: "'DM Sans', sans-serif",
                        background: on ? `${ACCENT}22` : "rgba(255,255,255,0.04)",
                        border: on ? `1.5px solid ${ACCENT}` : "1px solid rgba(255,255,255,0.1)",
                        color: on ? "#fff" : "rgba(255,255,255,0.6)",
                      }}>{i}</button>
                    );
                  })}
                </div>
              </div>

              <div><label style={label} htmlFor="signup-field-10">Short bio (optional)</label>
                <textarea id="signup-field-10" style={{ ...input, minHeight: 70, resize: "vertical" }} placeholder="CS major who loves hiking and good coffee ☕" value={f.bio} onChange={set("bio")} /></div>

              {error && <p style={{ color: "#ff6b6b", fontSize: 13 }}>{error}</p>}

              <button type="submit" disabled={busy} style={{ marginTop: 6, padding: "14px", borderRadius: 100, border: "none", background: ACCENT, color: "#fff", fontSize: 15, fontWeight: 700, cursor: busy ? "not-allowed" : "pointer", opacity: busy ? 0.6 : 1, boxShadow: `0 4px 24px ${ACCENT}40` }}>
                {busy ? "Sending code…" : "Create account"}
              </button>
              <p style={{ textAlign: "center", fontSize: 12, color: "rgba(255,255,255,0.4)" }}>
                By creating an account, you agree to our <a href="/terms" style={{ color: ACCENT, textDecoration: "none" }}>Terms</a> and <a href="/privacy" style={{ color: ACCENT, textDecoration: "none" }}>Privacy Policy</a>.
              </p>
              <p style={{ textAlign: "center", fontSize: 13, color: "rgba(255,255,255,0.45)" }}>
                Already have an account? <a href="/login" style={{ color: ACCENT, textDecoration: "none" }}>Log in</a>
              </p>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
