"use client";

import { useState } from "react";
import SiteNav from "@/components/SiteNav";
import Icon, { IconTile, type IconName } from "@/components/Icon";
import { ACCENT, FONTS, SUCCESS, WARNING, card, page } from "@/lib/brand";

// How InternNest works, and the house rules for interns and hosts. Like a furnished-rentals site for one audience:
// stays of a month or longer that follow the internship calendar. The rules here match what the site enforces
// (school-email sign-up, review before going live, 30-day minimum, private addresses).

const muted = "rgba(255,255,255,0.65)";
const BLUE = "#5aa9ff";

const STAYS: [IconName, string, string, string][] = [
  ["calendar", "Month-to-month", "1 month or more", "Flexible stays that renew each month. Good for internships with an uncertain end date."],
  ["home", "Summer season", "About 10–12 weeks", "The classic internship: late May or June to mid-August, furnished and ready on day one."],
  ["building", "Semester or co-op", "4–6 months", "Fall, spring or co-op terms. Longer stays, often with a lower monthly price."],
];

const INTERN_STEPS: [IconName, string, string][] = [
  ["shield", "Sign up with your school email", "A one-time code to your .edu (or school) email verifies you as a student. No passwords."],
  ["building", "Add your office", "Listings are sorted by your commute, with walk, bike and transit estimates."],
  ["search", "Compare verified places", "Look for the Verified badge, photos and a video tour. Exact addresses stay private until you agree with the host."],
  ["message", "Message the host on InternNest", "Ask about dates, furnishing and the lease. Keep the conversation here so it's on record."],
  ["checkCircle", "See it, then sign", "Tour in person or on a live video call, get a written lease or sublease, then pay the host directly."],
];

const HOST_STEPS: [IconName, string, string][] = [
  ["home", "List your place", "Free through Summer 2027. Add dates, price, photos and a description. It starts as pending."],
  ["shield", "Get verified", "Upload proof of ownership or management (or, for a sublet, your landlord's permission). We review it before it goes live."],
  ["video", "Add a video tour", "A short walkthrough from the InternNest iPhone app builds the most trust, and listings with tours stand out."],
  ["message", "Answer interns", "Interns message you on InternNest. Your contact details stay private until you share them."],
  ["checkCircle", "Sign a written lease", "Agree on dates and deposit in writing. Rent is between you and your tenant; we never take a cut."],
];

const RULES_EVERYONE: string[] = [
  "Stays are at least 30 days. InternNest is for internships, not vacation rentals.",
  "Be honest: real photos, the real price, and the dates you actually have.",
  "Keep first conversations on InternNest, so there's a record if something goes wrong.",
  "Never ask for or send money before the place has been seen in person or on a live video call.",
  "No payments by wire, gift card or crypto, and no payment for a \"hold\" before signing.",
  "Report anything suspicious with \"Report this listing\". We review every report.",
];
const RULES_HOSTS: string[] = [
  "Only list places you own, manage, or have written permission to sublet.",
  "Places should be furnished, or say clearly what's included.",
  "Changing a verified listing's photos, description, link, tour or address sends it back for review.",
  "Mark the place as taken as soon as it's rented, so interns don't waste their time.",
];
const RULES_INTERNS: string[] = [
  "Sign up with your own school email: your Verified Student status is personal.",
  "Get a written lease or sublease, and check that the landlord allows sublets.",
  "Read what's included (utilities, Wi-Fi, parking, deposit) before you agree.",
];

const FAQ: [string, string][] = [
  ["Do interns pay anything?", "No. Searching, messaging, roommate matching and community are free for interns."],
  ["How much does it cost to list?", "Listing is free through Summer 2027. After that, landlords choose a season or yearly plan; interns subletting their own place always list free."],
  ["Why at least 30 days?", "Internships last months, not nights. A 30-day minimum keeps InternNest focused on real internship housing and away from short-term rentals."],
  ["What does Verified mean?", "We reviewed proof that the poster owns or manages the place, or has permission to sublet it, before it went live."],
  ["Does InternNest handle rent or deposits?", "No. Rent and deposits are between you and the host, under your written lease. We never hold or move money."],
  ["Is my address public?", "No. Interns see the general area on the map. The exact address is shared only when the host chooses."],
];

function Steps({ steps, color }: { steps: [IconName, string, string][]; color: string }) {
  return (
    <ol style={{ listStyle: "none", padding: 0, margin: 0, display: "grid", gap: 12 }}>
      {steps.map(([icon, title, text], i) => (
        <li key={title} style={{ ...card, display: "flex", gap: 16, alignItems: "flex-start", padding: 20 }}>
          <IconTile name={icon} color={color} />
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: "rgba(255,255,255,0.45)" }}>Step {i + 1}</div>
            <div style={{ fontSize: 17, fontWeight: 700, marginTop: 2 }}>{title}</div>
            <p style={{ color: muted, fontSize: 14, lineHeight: 1.6, marginTop: 4 }}>{text}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

function RuleList({ title, items, color }: { title: string; items: string[]; color: string }) {
  return (
    <div style={card}>
      <div style={{ fontWeight: 700, fontSize: 16 }}>{title}</div>
      <ul style={{ listStyle: "none", padding: 0, margin: "12px 0 0", display: "grid", gap: 10 }}>
        {items.map((t) => (
          <li key={t} style={{ display: "flex", gap: 10, alignItems: "flex-start", color: "rgba(255,255,255,0.82)", fontSize: 14, lineHeight: 1.55 }}>
            <span style={{ marginTop: 2 }}><Icon name="check" size={16} color={color} strokeWidth={2.25} /></span>{t}
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function GuidePage() {
  const [side, setSide] = useState<"intern" | "host">("intern");
  const tab = (on: boolean): React.CSSProperties => ({
    padding: "10px 18px", borderRadius: 10, border: on ? `1px solid ${ACCENT}` : "1px solid rgba(255,255,255,0.12)",
    background: on ? `${ACCENT}1f` : "transparent", color: on ? "#fff" : muted, fontWeight: 700, fontSize: 14, cursor: "pointer",
    fontFamily: "'DM Sans', sans-serif",
  });

  return (
    <div style={page}>
      <style>{FONTS}</style>
      <div style={{ maxWidth: 1040, margin: "0 auto", padding: "0 20px 90px" }}>
        <SiteNav active="How it works" />

        <header style={{ padding: "30px 0 6px", maxWidth: 760 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: ACCENT, letterSpacing: "0.1em", textTransform: "uppercase" }}>How it works</div>
          <h1 style={{ fontSize: "clamp(34px, 5vw, 50px)", fontWeight: 700, lineHeight: 1.1, marginTop: 12, letterSpacing: "-0.02em" }}>
            Furnished, month-to-month housing for interns, by the season.
          </h1>
          <p style={{ color: muted, fontSize: 17, lineHeight: 1.65, marginTop: 14 }}>
            InternNest connects interns with verified hosts for stays of a month or longer: furnished places near the office,
            reviewed before they go live, with clear rules for both sides.
          </p>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 22 }}>
            <a href="/" style={{ padding: "12px 20px", borderRadius: 10, background: ACCENT, color: "#fff", fontWeight: 700, textDecoration: "none" }}>Find housing</a>
            <a href="/list" style={{ padding: "12px 20px", borderRadius: 10, border: "1px solid rgba(255,255,255,0.18)", color: "#fff", fontWeight: 700, textDecoration: "none" }}>List your place</a>
          </div>
        </header>

        <section aria-labelledby="stays" style={{ marginTop: 48 }}>
          <h2 id="stays" style={{ fontSize: 24, fontWeight: 700 }}>Stays that follow the internship calendar</h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 14, marginTop: 16 }}>
            {STAYS.map(([icon, name, length, text]) => (
              <div key={name} style={card}>
                <IconTile name={icon} color={ACCENT} />
                <div style={{ fontSize: 17, fontWeight: 700, marginTop: 14 }}>{name}</div>
                <div style={{ fontSize: 13, color: ACCENT, fontWeight: 700, marginTop: 2 }}>{length}</div>
                <p style={{ color: muted, fontSize: 14, lineHeight: 1.6, marginTop: 6 }}>{text}</p>
              </div>
            ))}
          </div>
          <p style={{ display: "flex", alignItems: "center", gap: 8, color: muted, fontSize: 14, marginTop: 14 }}>
            <Icon name="info" size={16} /> Every stay is at least 30 days. Shorter dates can&apos;t be posted.
          </p>
        </section>

        <section aria-labelledby="steps" style={{ marginTop: 52 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <h2 id="steps" style={{ fontSize: 24, fontWeight: 700 }}>Step by step</h2>
            <div role="tablist" aria-label="Who are you?" style={{ display: "flex", gap: 8 }}>
              <button role="tab" aria-selected={side === "intern"} onClick={() => setSide("intern")} style={tab(side === "intern")}>I&apos;m an intern</button>
              <button role="tab" aria-selected={side === "host"} onClick={() => setSide("host")} style={tab(side === "host")}>I&apos;m a host</button>
            </div>
          </div>
          <div role="tabpanel" style={{ marginTop: 16 }}>
            {side === "intern" ? <Steps steps={INTERN_STEPS} color={ACCENT} /> : <Steps steps={HOST_STEPS} color={BLUE} />}
          </div>
        </section>

        <section aria-labelledby="rules" style={{ marginTop: 52 }}>
          <h2 id="rules" style={{ fontSize: 24, fontWeight: 700 }}>House rules</h2>
          <p style={{ color: muted, fontSize: 15, marginTop: 6 }}>Simple rules that keep InternNest safe and useful for everyone.</p>
          <div style={{ display: "grid", gap: 14, marginTop: 16 }}>
            <RuleList title="For everyone" items={RULES_EVERYONE} color={SUCCESS} />
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 14 }}>
              <RuleList title="For hosts" items={RULES_HOSTS} color={BLUE} />
              <RuleList title="For interns" items={RULES_INTERNS} color={ACCENT} />
            </div>
          </div>
          <div role="note" style={{ ...card, marginTop: 14, display: "flex", gap: 14, alignItems: "flex-start", borderColor: `${WARNING}55`, background: `${WARNING}0d` }}>
            <Icon name="alert" size={22} color={WARNING} />
            <div style={{ fontSize: 14, lineHeight: 1.6 }}>
              <b>Spot a scam:</b> a price far below the area, a host who can&apos;t show the place, pressure to pay a deposit
              to &ldquo;hold&rdquo; it, or a request to move to text or email right away. If you see any of these, stop and
              report the listing.
            </div>
          </div>
        </section>

        <section aria-labelledby="faq" style={{ marginTop: 52 }}>
          <h2 id="faq" style={{ fontSize: 24, fontWeight: 700 }}>Questions</h2>
          <div style={{ display: "grid", gap: 10, marginTop: 16 }}>
            {FAQ.map(([q, a]) => (
              <details key={q} style={{ ...card, padding: "16px 20px" }}>
                <summary style={{ cursor: "pointer", fontWeight: 700, fontSize: 15 }}>{q}</summary>
                <p style={{ color: muted, fontSize: 14, lineHeight: 1.65, marginTop: 10 }}>{a}</p>
              </details>
            ))}
          </div>
        </section>

        <section style={{ ...card, marginTop: 52, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, flexWrap: "wrap", borderLeft: `4px solid ${ACCENT}` }}>
          <div>
            <div style={{ fontSize: 20, fontWeight: 700 }}>Have a place for an intern?</div>
            <div style={{ color: muted, fontSize: 14, marginTop: 4 }}>List free through Summer 2027. Founding partners get 50% off their first paid year.</div>
          </div>
          <a href="/list" style={{ padding: "12px 22px", borderRadius: 10, background: ACCENT, color: "#fff", fontWeight: 700, textDecoration: "none" }}>List your place</a>
        </section>
      </div>
    </div>
  );
}
