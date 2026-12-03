"use client";

// The marketing sections of the home page around the housing explorer. They use the page's CSS variables
// (--surface, --text, ...) so they follow light and dark mode, and the selected city's color.

import Icon, { IconTile } from "./Icon";

const serif = "'Instrument Serif', Georgia, serif";
const sans = "'DM Sans', sans-serif";

/** A small "product preview" under the hero: what a listing, a roommate match and a chat look like. Desktop only. */
export function HeroPreview({ color }) {
  const panel = {
    background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 14, padding: 16,
    boxShadow: "0 1px 2px rgba(0,0,0,0.25), 0 8px 24px rgba(0,0,0,0.18)", fontFamily: sans, textAlign: "left",
  };
  const tag = (bg, fg) => ({ display: "inline-flex", alignItems: "center", gap: 4, padding: "3px 8px", borderRadius: 6, background: bg, color: fg, fontSize: 11, fontWeight: 700 });
  return (
    <div className="inn-preview" aria-label="Product preview" style={{ display: "grid", gridTemplateColumns: "1.15fr 1fr 1fr", gap: 14, maxWidth: 980, margin: "44px auto 0", alignItems: "start" }}>
      <div style={panel}>
        <div style={{ fontSize: 11, fontWeight: 700, color: "var(--text-subtle)", textTransform: "uppercase", letterSpacing: "0.08em" }}>Listing</div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginTop: 6 }}>
          <b style={{ fontSize: 15, color: "var(--text)" }}>1BR near the office</b>
          <span style={{ color: "var(--text)", fontWeight: 700 }}>$1,950<span style={{ fontWeight: 400, fontSize: 12, color: "var(--text-subtle)" }}>/mo</span></span>
        </div>
        <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 3 }}>Jun 1 – Aug 31 · Furnished</div>
        <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, marginTop: 10, color: "var(--text)" }}>
          <Icon name="building" size={15} color="var(--text-muted)" /> <b>0.8 mi</b> to your office · 16 min walk
        </div>
        <div style={{ display: "flex", gap: 6, marginTop: 10 }}>
          <span style={tag("#22c55e1f", "#22c55e")}><Icon name="check" size={12} strokeWidth={2.5} /> Verified</span>
          <span style={tag(`${color}1f`, color)}><Icon name="play" size={11} strokeWidth={2.5} /> Tour</span>
        </div>
      </div>
      <div style={panel}>
        <div style={{ fontSize: 11, fontWeight: 700, color: "var(--text-subtle)", textTransform: "uppercase", letterSpacing: "0.08em" }}>Roommate match</div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 8 }}>
          <div style={{ width: 36, height: 36, borderRadius: "50%", background: "var(--surface-hover)", border: "1px solid var(--border)", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--text)", fontWeight: 700, fontSize: 13 }}>MC</div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <b style={{ color: "var(--text)", fontSize: 14 }}>Maya C.</b>
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>SWE intern</div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: 18, fontWeight: 700, color: "var(--text)" }}>92%</div>
            <div style={{ fontSize: 10, color: "var(--text-subtle)" }}>match</div>
          </div>
        </div>
        <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 10, lineHeight: 1.5 }}>Same dates · same office · similar budget</div>
      </div>
      <div style={panel}>
        <div style={{ fontSize: 11, fontWeight: 700, color: "var(--text-subtle)", textTransform: "uppercase", letterSpacing: "0.08em" }}>Messages</div>
        <div style={{ marginTop: 8, padding: "8px 12px", borderRadius: 12, background: "var(--surface-hover)", fontSize: 13, color: "var(--text)", width: "fit-content" }}>Want to split a 2BR near work?</div>
        <div style={{ marginTop: 6, marginLeft: "auto", padding: "8px 12px", borderRadius: 12, background: color, fontSize: 13, color: "#fff", width: "fit-content" }}>Yes, I found one 10 min away</div>
      </div>
    </div>
  );
}

/** Three steps, from "where's your office" to moving in. */
export function HowItWorks({ color }) {
  const steps = [
    ["building", "Tell us your office", "Type your internship address. We sort every place by your commute and show it on the map."],
    ["shield", "Pick a verified place", "Students sign up with a school email, landlords verify ownership, and every listing is reviewed before it goes live."],
    ["users", "Meet your people", "Match with roommates on dates, budget and lifestyle, then join your city's community before you arrive."],
  ];
  return (
    <section style={{ margin: "72px 0 24px" }}>
      <SectionTitle color={color} eyebrow="How it works" title="From offer letter to move-in day" />
      <div className="inn-grid3" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 16, marginTop: 28 }}>
        {steps.map(([icon, title, text], i) => (
          <div key={title} style={{ padding: 24, borderRadius: 14, background: "var(--surface)", border: "1px solid var(--border)", fontFamily: sans }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <IconTile name={icon} color={color} />
              <span style={{ fontSize: 13, fontWeight: 700, color: "var(--text-subtle)" }}>Step {i + 1}</span>
            </div>
            <div style={{ fontSize: 18, fontWeight: 700, color: "var(--text)", marginTop: 16 }}>{title}</div>
            <p style={{ fontSize: 14, color: "var(--text-muted)", marginTop: 6, lineHeight: 1.6 }}>{text}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Why InternNest instead of Facebook groups and Craigslist. */
export function WhyInternNest({ color }) {
  const items = [
    ["map", "Search by your commute", "Pick your office and see the closest places first, with walk, bike and transit times."],
    ["lock", "Trust built in", "School email for students, document checks for listings, exact addresses kept private, and no payments through strangers."],
    ["video", "See it before you go", "Short video walkthroughs and real photos, added from the InternNest iPhone app, so you see the actual place."],
    ["message", "Roommates and community", "Compatibility on dates, budget, office and lifestyle, plus city groups and Discord channels."],
  ];
  return (
    <section style={{ margin: "64px 0 24px" }}>
      <SectionTitle color={color} eyebrow="Why InternNest" title="Housing built around your internship" />
      <div className="inn-grid2" style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: 16, marginTop: 28 }}>
        {items.map(([icon, title, text]) => (
          <div key={title} style={{ display: "flex", gap: 16, padding: 22, borderRadius: 14, background: "var(--surface)", border: "1px solid var(--border)", fontFamily: sans }}>
            <IconTile name={icon} color={color} />
            <div>
              <div style={{ fontSize: 17, fontWeight: 700, color: "var(--text)" }}>{title}</div>
              <p style={{ fontSize: 14, color: "var(--text-muted)", marginTop: 5, lineHeight: 1.6 }}>{text}</p>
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
      margin: "64px 0 0", padding: "30px 30px 30px 26px", borderRadius: 14, fontFamily: sans,
      background: "var(--surface)", border: "1px solid var(--border)", borderLeft: `4px solid ${color}`,
      display: "flex", alignItems: "center", justifyContent: "space-between", gap: 24, flexWrap: "wrap",
    }}>
      <div style={{ maxWidth: 620 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color, letterSpacing: "0.08em", textTransform: "uppercase" }}>For landlords and leaving interns</div>
        <div style={{ fontSize: 26, fontWeight: 700, color: "var(--text)", marginTop: 8, lineHeight: 1.2 }}>List free through Summer 2027</div>
        <p style={{ fontSize: 15, color: "var(--text-muted)", marginTop: 8, lineHeight: 1.6 }}>
          Reach student interns searching near their office. Founding partners get 50% off their first paid year, and every
          landlord you refer earns you another free season.
        </p>
      </div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <a href="/list" style={{ padding: "12px 22px", borderRadius: 10, background: color, color: "#fff", fontWeight: 700, textDecoration: "none" }}>List your place</a>
        <a href="/pricing" style={{ padding: "12px 20px", borderRadius: 10, border: "1px solid var(--border)", color: "var(--text)", fontWeight: 600, textDecoration: "none" }}>See pricing</a>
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
