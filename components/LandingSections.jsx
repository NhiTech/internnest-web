"use client";

// The marketing sections of the home page around the housing explorer. They use the page's CSS variables
// (--surface, --text, ...) so they follow light and dark mode, and the selected city's color.

const serif = "'Instrument Serif', Georgia, serif";
const sans = "'DM Sans', sans-serif";

/** A small "product preview" under the hero: what a listing, a roommate match and a chat look like. Desktop only. */
export function HeroPreview({ color }) {
  const glass = {
    background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 18, padding: 16,
    boxShadow: "0 20px 60px rgba(0,0,0,0.35)", backdropFilter: "blur(12px)", fontFamily: sans, textAlign: "left",
  };
  return (
    <div className="inn-preview" style={{ position: "relative", height: 210, maxWidth: 980, margin: "44px auto 0" }}>
      <div style={{ ...glass, position: "absolute", left: "2%", top: 30, width: 300, transform: "rotate(-3deg)", animation: "floatA 7s ease-in-out infinite" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
          <b style={{ fontFamily: serif, fontSize: 18, color: "var(--text)" }}>Sunny 1BR near the office</b>
          <span style={{ color, fontWeight: 800 }}>$1,950</span>
        </div>
        <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>Jun 1 – Aug 31 · Furnished</div>
        <div style={{ fontSize: 13, marginTop: 10, color: "var(--text)" }}>🏢 <b>0.8 mi</b> to your office · ~16 min walk</div>
        <div style={{ display: "flex", gap: 6, marginTop: 10 }}>
          <span style={{ padding: "2px 8px", borderRadius: 100, background: "#22c55e22", color: "#22c55e", fontSize: 11, fontWeight: 700 }}>✓ Verified</span>
          <span style={{ padding: "2px 8px", borderRadius: 100, background: `${color}22`, color, fontSize: 11, fontWeight: 700 }}>▶ Tour</span>
        </div>
      </div>
      <div style={{ ...glass, position: "absolute", left: "36%", top: 0, width: 270, zIndex: 2, animation: "floatB 8s ease-in-out infinite" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ width: 40, height: 40, borderRadius: "50%", background: `linear-gradient(135deg, ${color}, ${color}88)`, display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", fontWeight: 700 }}>MC</div>
          <div style={{ flex: 1 }}>
            <b style={{ color: "var(--text)" }}>Maya C.</b>
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>SWE intern · Stanford</div>
          </div>
          <div style={{ textAlign: "center" }}>
            <div style={{ fontSize: 20, fontWeight: 800, color: "#22c55e" }}>92%</div>
            <div style={{ fontSize: 9, color: "var(--text-subtle)", letterSpacing: "0.08em" }}>MATCH</div>
          </div>
        </div>
        <div style={{ fontSize: 12, color: "#22c55e", marginTop: 10 }}>✓ Same dates · Same office · Both early birds</div>
      </div>
      <div style={{ ...glass, position: "absolute", right: "2%", top: 40, width: 270, transform: "rotate(3deg)", animation: "floatA 9s ease-in-out infinite" }}>
        <div style={{ fontSize: 12, color: "var(--text-subtle)" }}>🏠 Roommate chat</div>
        <div style={{ marginTop: 8, padding: "8px 12px", borderRadius: 14, background: "var(--surface-hover)", fontSize: 13, color: "var(--text)", width: "fit-content" }}>Want to split a 2BR near work?</div>
        <div style={{ marginTop: 6, marginLeft: "auto", padding: "8px 12px", borderRadius: 14, background: color, fontSize: 13, color: "#fff", width: "fit-content" }}>Yes! I found one 10 min away 🙌</div>
      </div>
    </div>
  );
}

/** Three steps, from "where's your office" to moving in. */
export function HowItWorks({ color }) {
  const steps = [
    ["🏢", "Tell us your office", "Type your internship address. We sort every place by your commute and show it on the map."],
    ["✓", "Pick a verified place", "Students sign up with a school email, landlords verify ownership, and every listing is reviewed before it goes live."],
    ["🤝", "Meet your people", "Match with roommates on dates, budget and vibe, then join your city's community before you arrive."],
  ];
  return (
    <section style={{ margin: "72px 0 24px" }}>
      <SectionTitle color={color} eyebrow="How it works" title="From offer letter to move-in day" />
      <div className="inn-grid3" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 18, marginTop: 28 }}>
        {steps.map(([icon, title, text], i) => (
          <div key={title} style={{ position: "relative", padding: 26, borderRadius: 22, background: "var(--surface)", border: "1px solid var(--border)", fontFamily: sans }}>
            <div style={{ position: "absolute", top: 18, right: 22, fontFamily: serif, fontSize: 46, color: `${color}33`, lineHeight: 1 }}>{i + 1}</div>
            <div style={{ width: 46, height: 46, borderRadius: 14, background: `${color}1f`, color, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22, fontWeight: 800 }}>{icon}</div>
            <div style={{ fontFamily: serif, fontSize: 23, color: "var(--text)", marginTop: 16 }}>{title}</div>
            <p style={{ fontSize: 14, color: "var(--text-muted)", marginTop: 8, lineHeight: 1.6 }}>{text}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Why InternNest instead of Facebook groups and Craigslist. */
export function WhyInternNest({ color }) {
  const items = [
    ["🗺️", "Search by your commute", "Pick your office and see the closest places first, with walk, bike and transit times."],
    ["🔒", "Trust built in", "School email for students, document checks for listings, exact addresses kept private, and no payments through strangers."],
    ["🎥", "See it before you go", "Short video walkthroughs and real photos, added from the InternNest iPhone app, so you see the actual place."],
    ["💬", "Roommates & community", "Compatibility on dates, budget, office and lifestyle, plus city groups and Discord channels."],
  ];
  return (
    <section style={{ margin: "64px 0 24px" }}>
      <SectionTitle color={color} eyebrow="Why InternNest" title="Housing built around your internship" />
      <div className="inn-grid2" style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 18, marginTop: 28 }}>
        {items.map(([icon, title, text]) => (
          <div key={title} style={{ display: "flex", gap: 16, padding: 24, borderRadius: 22, background: "var(--surface)", border: "1px solid var(--border)", fontFamily: sans }}>
            <div style={{ fontSize: 28, flexShrink: 0 }}>{icon}</div>
            <div>
              <div style={{ fontFamily: serif, fontSize: 22, color: "var(--text)" }}>{title}</div>
              <p style={{ fontSize: 14, color: "var(--text-muted)", marginTop: 6, lineHeight: 1.6 }}>{text}</p>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

/** For landlords, and interns leaving their place: list free through Summer 2027. */
export function LandlordBand({ color }) {
  return (
    <section style={{
      margin: "64px 0 0", padding: "36px 32px", borderRadius: 28, fontFamily: sans,
      background: `radial-gradient(circle at 15% 20%, ${color}40, transparent 55%), radial-gradient(circle at 90% 90%, ${color}26, transparent 50%), var(--surface)`,
      border: `1px solid ${color}40`, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 24, flexWrap: "wrap",
    }}>
      <div style={{ maxWidth: 620 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color, letterSpacing: "0.1em", textTransform: "uppercase" }}>For landlords & leaving interns</div>
        <div style={{ fontFamily: serif, fontSize: 32, color: "var(--text)", marginTop: 8, lineHeight: 1.15 }}>List free through Summer 2027</div>
        <p style={{ fontSize: 15, color: "var(--text-muted)", marginTop: 8, lineHeight: 1.6 }}>
          Reach student interns searching near their office. Founding partners get 50% off their first paid year, and every
          landlord you refer earns you another free season.
        </p>
      </div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <a href="/list" style={{ padding: "13px 26px", borderRadius: 100, background: color, color: "#fff", fontWeight: 700, textDecoration: "none" }}>List your place</a>
        <a href="/pricing" style={{ padding: "13px 22px", borderRadius: 100, border: "1px solid var(--border)", color: "var(--text)", fontWeight: 600, textDecoration: "none" }}>See pricing</a>
      </div>
    </section>
  );
}

export function SectionTitle({ eyebrow, title, color }) {
  return (
    <div style={{ textAlign: "center" }}>
      <div style={{ fontSize: 12, fontWeight: 700, color, letterSpacing: "0.12em", textTransform: "uppercase", fontFamily: sans }}>{eyebrow}</div>
      <h2 style={{ fontFamily: serif, fontSize: "clamp(30px, 4vw, 44px)", fontWeight: 400, color: "var(--text)", marginTop: 10, letterSpacing: "-0.01em" }}>{title}</h2>
    </div>
  );
}
