"use client";

import Icon from "@/components/Icon";

import { useState } from "react";
import SiteNav from "@/components/SiteNav";
import { FEATURED_BOOST_PER_WEEK, MAX_REFERRAL_SEASONS, PLANS, SEASONS } from "@/lib/billing";
import { ACCENT, FONTS, SUCCESS, button, card, page } from "@/lib/brand";

const FAQ = [
  ["Do interns ever pay?", "No. Searching, messaging, roommate matching and community are free for interns, and interns subletting their own place list for free forever."],
  ["What's free right now?", "Everything. Every listing is free through Summer 2027 (Aug 31). Paid landlord plans start with Fall 2027."],
  ["What's a season?", "We follow the internship calendar: Spring (Jan–Apr), Summer (May–Aug) and Fall (Sep–Dec). A season plan keeps your listing live for that term; yearly covers all three."],
  ["How do referrals work?", `Share your link from your profile. When a landlord you referred gets their first listing verified, you get one more season free, up to ${MAX_REFERRAL_SEASONS}.`],
  ["What does verified mean?", "We review proof of ownership or management (and, for sublets, permission to sublet) before a listing gets the Verified badge. Interns trust verified listings far more."],
  ["Do you take a cut of rent?", "No. Rent is between you and your tenant. We never handle payments."],
];

export default function PricingPage() {
  const [yearly, setYearly] = useState(true);

  return (
    <div style={page}>
      <style>{FONTS}</style>
      <div style={{ maxWidth: 1120, margin: "0 auto", padding: "0 20px 80px" }}>
        <SiteNav active="For landlords" />

        <section style={{ textAlign: "center", padding: "36px 0 28px" }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: ACCENT, letterSpacing: "0.1em", textTransform: "uppercase" }}>For landlords & property managers</div>
          <h1 style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontSize: "clamp(38px, 5vw, 58px)", fontWeight: 400, lineHeight: 1.1, marginTop: 14 }}>
            Fill your place with <span style={{ fontStyle: "italic", color: ACCENT }}>student interns</span>
          </h1>
          <p style={{ color: "rgba(255,255,255,0.6)", fontSize: 17, maxWidth: 600, margin: "16px auto 0", lineHeight: 1.6 }}>
            Interns search by their office and move in for the season. No booking fees, no cut of your rent.
          </p>
        </section>

        <div style={{ ...card, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, flexWrap: "wrap", background: `linear-gradient(135deg, ${ACCENT}26, ${ACCENT}08)`, borderColor: `${ACCENT}55` }}>
          <div>
            <div style={{ fontSize: 20, fontWeight: 700 }}>Free to list through Summer 2027</div>
            <div style={{ fontSize: 14, color: "rgba(255,255,255,0.75)", marginTop: 4, lineHeight: 1.6 }}>
              Paid plans start Sep 1, 2027. List before then to become a <b>founding partner: 50% off your first paid year</b>.
              Refer a landlord and earn a free season each time (up to {MAX_REFERRAL_SEASONS}).
            </div>
          </div>
          <a href="/signup?role=landlord" style={{ ...button, textDecoration: "none", whiteSpace: "nowrap" }}>List for free →</a>
        </div>

        <div style={{ display: "flex", justifyContent: "center", marginTop: 36 }}>
          <div style={{ display: "flex", padding: 4, borderRadius: 100, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.1)" }}>
            {[["Per season", false], ["Yearly (save up to 30%)", true]].map(([text, v]) => (
              <button key={String(text)} onClick={() => setYearly(v as boolean)} style={{
                padding: "9px 18px", borderRadius: 100, border: "none", cursor: "pointer", fontSize: 14, fontWeight: 600,
                fontFamily: "'DM Sans', sans-serif", background: yearly === v ? ACCENT : "transparent", color: "#fff",
              }}>{text as string}</button>
            ))}
          </div>
        </div>

        <div style={{ display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", marginTop: 24 }}>
          {PLANS.map((p) => {
            const price = yearly ? p.perYear : p.perSeason;
            return (
              <div key={p.id} style={{
                ...card, display: "flex", flexDirection: "column", gap: 14, position: "relative",
                borderColor: p.highlight ? ACCENT : "rgba(255,255,255,0.08)",
                boxShadow: p.highlight ? `0 12px 40px ${ACCENT}22` : "none",
              }}>
                {p.highlight && <span style={{ position: "absolute", top: -11, left: 20, padding: "3px 10px", borderRadius: 100, background: ACCENT, fontSize: 11, fontWeight: 700 }}>MOST POPULAR</span>}
                <div>
                  <div style={{ fontSize: 17, fontWeight: 700 }}>{p.name}</div>
                  <div style={{ fontSize: 13, color: "rgba(255,255,255,0.5)", marginTop: 2 }}>{p.tagline}</div>
                </div>
                <div>
                  <span style={{ fontSize: 40, fontWeight: 800 }}>{price === 0 ? "Free" : `$${price}`}</span>
                  {price !== 0 && <span style={{ color: "rgba(255,255,255,0.5)", fontSize: 14 }}> / {yearly ? "year" : "season"}</span>}
                  {price !== 0 && <div style={{ fontSize: 12, color: SUCCESS, marginTop: 2 }}>$0 until Sep 1, 2027</div>}
                </div>
                <ul style={{ listStyle: "none", padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 8, flex: 1 }}>
                  {p.features.map((f) => <li key={f} style={{ fontSize: 14, color: "rgba(255,255,255,0.8)" }}>✓ {f}</li>)}
                </ul>
                <a href={p.id === "intern" ? "/list" : "/signup?role=landlord"} style={{
                  ...button, textDecoration: "none", textAlign: "center", padding: "11px 0",
                  background: p.highlight ? ACCENT : "rgba(255,255,255,0.08)",
                }}>{p.id === "intern" ? "List your sublet" : "Start free"}</a>
              </div>
            );
          })}
        </div>
        <p style={{ textAlign: "center", fontSize: 14, color: "rgba(255,255,255,0.55)", marginTop: 16 }}>
          Add-on: <b>Featured boost</b>, ${FEATURED_BOOST_PER_WEEK} per listing per week. Show at the top for interns searching near nearby offices.
        </p>

        <section style={{ marginTop: 56 }}>
          <h2 style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontSize: 32, fontWeight: 400, textAlign: "center" }}>Seasons follow the internship calendar</h2>
          <div style={{ display: "grid", gap: 14, gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", marginTop: 20 }}>
            {SEASONS.map((s) => (
              <div key={s.name} style={{ ...card, textAlign: "center" }}>
                <Icon name="calendar" size={26} color={ACCENT} />
                <div style={{ fontSize: 18, fontWeight: 700, marginTop: 6 }}>{s.name}</div>
                <div style={{ fontSize: 14, color: "rgba(255,255,255,0.55)", marginTop: 2 }}>{s.months}</div>
                {s.name === "Summer" && <div style={{ fontSize: 12, color: ACCENT, marginTop: 6 }}>Busiest: interns search Feb–Apr</div>}
              </div>
            ))}
          </div>
        </section>

        <section style={{ marginTop: 56, maxWidth: 760, marginLeft: "auto", marginRight: "auto" }}>
          <h2 style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontSize: 32, fontWeight: 400, textAlign: "center" }}>Questions</h2>
          <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 20 }}>
            {FAQ.map(([q, a]) => (
              <details key={q} style={{ ...card, padding: 18 }}>
                <summary style={{ cursor: "pointer", fontWeight: 600, fontSize: 15 }}>{q}</summary>
                <p style={{ fontSize: 14, color: "rgba(255,255,255,0.7)", marginTop: 10, lineHeight: 1.6 }}>{a}</p>
              </details>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
