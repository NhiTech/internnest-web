"use client";

import SiteNav from "@/components/SiteNav";
import { ACCENT, FONTS, SUCCESS, card, page } from "@/lib/brand";
import Icon, { IconTile, type IconName } from "@/components/Icon";

// "How it's built": the engineering behind InternNest, for anyone curious (and for interviews). Everything here
// describes what the code actually does; the iPhone app is labeled as in development.

const serif = "'Instrument Serif', Georgia, serif";
const muted = "rgba(255,255,255,0.62)";
const BLUE = "#5aa9ff";

const STATS = [
  ["50", "intern interviews across 30 companies before building"],
  ["8", "city hubs, from San Francisco to Washington DC"],
  ["0", "servers of my own: every rule is enforced in the database"],
  ["17", "Swift tests, including end-to-end runs on real video"],
];

const PROBLEMS = [
  ["home", "Sight unseen", "Interns sign leases for a city they've never visited, often in a few weeks, from a few photos."],
  ["alert", "Scams target them", "Fake listings and deposit scams look for people who can't visit first and are in a hurry."],
  ["compass", "Alone in a new city", "Housing is half of it. The other half is knowing anyone when you arrive."],
];

const TRUST = [
  ["School-email sign-up", "A one-time code to a school email makes you a verified student. No passwords to leak."],
  ["Every listing reviewed", "Listings start as pending. An admin checks proof of ownership or permission to sublet before the Verified badge."],
  ["Re-review on change", "Swap the photos, description, link, tour or address of a verified listing, and it goes back to review automatically."],
  ["Rules in the database", "There's no server of my own, so Postgres row level security and triggers decide who can read or change every row."],
];

const PRIVACY = [
  ["pin", "Location stripped on the phone", "Photos are re-encoded with no metadata, so the GPS position a phone records never leaves the device."],
  ["map", "Approximate map pins", "Map positions are rounded to about 100 m. The exact address stays private until the poster shares it."],
  ["eyeOff", "Profiles are opt-in", "Intern profiles are hidden until you choose to show yours, and only verified students can see them."],
];

const VIDEO_STEPS = [
  ["Inspect", "AVFoundation reads duration, size, rotation, codec, frame rate and audio."],
  ["Check", "10 s to 2 min and at least 720p block; HEVC, portrait or silent get tips."],
  ["Normalize", "H.264 at up to 1080p, fast-start MP4 (plays before it fully downloads); 720p if it's over 200 MB."],
  ["Package", "A thumbnail from the most detailed of five frames, never a black fade-in."],
];
const PHOTO_STEPS = [
  ["Inspect", "ImageIO reads size, orientation, GPS and quality without decoding the full image."],
  ["Check", "At least 600 px; dark or blurry photos (a Laplacian edge measure) get tips."],
  ["Normalize", "HEIC to JPEG, upright, sRGB, at most 2048 px; a 48 MP photo never sits in memory at full size."],
  ["Package", "Only the pixels are written: EXIF and the GPS location are gone, and a test proves it."],
];

const NOTES = [
  ["NaN passed every rule", "An unreadable video's duration came back as NaN, and every comparison with NaN is false, so it slipped past all the checks. Now there's an explicit rule and tests for NaN, 0, negative and infinite durations."],
  ["Cancel didn't cancel", "AVAssetExportSession doesn't watch Swift task cancellation, so backing out kept the phone compressing. withTaskCancellationHandler now calls cancelExport() the moment the task is cancelled, and each run's temp folder is deleted."],
  ["Black thumbnails", "A fixed timestamp often landed on a fade-in. Sampling five frames with a tight time tolerance and keeping the highest-contrast one fixed it."],
  ["Out-of-order payments", "Stripe can deliver events late or twice, so an old \"active\" could overwrite a cancellation. The webhook now reads the subscription's current state from Stripe instead of trusting the event."],
];

const ROADMAP = [
  ["Now", ["Web app with verified listings, messaging, roommates and community", "Swift media pipeline with 17 tests", "Security review and fixes before launch"]],
  ["Next", ["The iPhone app in Xcode, then TestFlight with real interns", "Launch with a first group of interns", "An accelerator program for mentorship, exposure and marketing"]],
  ["Later", ["HLS streaming for longer tours", "Resumable uploads with progress", "AI that drafts a listing description from the tour, approved by the poster"]],
];

const CODE = `// The exporter ignores task cancellation, so bridge it:
await withTaskCancellationHandler {
    await export.export()
} onCancel: {
    export.cancelExport()
}
if export.status == .cancelled { throw CancellationError() }`;

function SectionTitle({ kicker, title, intro }: { kicker: string; title: string; intro?: string }) {
  return (
    <div style={{ textAlign: "center", margin: "72px auto 26px", maxWidth: 720 }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: ACCENT, letterSpacing: "0.12em", textTransform: "uppercase" }}>{kicker}</div>
      <h2 style={{ fontFamily: serif, fontWeight: 400, fontSize: "clamp(30px, 4vw, 42px)", marginTop: 10, lineHeight: 1.15 }}>{title}</h2>
      {intro && <p style={{ color: muted, fontSize: 16, lineHeight: 1.65, marginTop: 12 }}>{intro}</p>}
    </div>
  );
}

function Pipeline({ title, icon, color, steps }: { title: string; icon: IconName; color: string; steps: string[][] }) {
  return (
    <div style={{ ...card, borderColor: `${color}40` }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, fontWeight: 700, fontSize: 16, color }}><Icon name={icon} size={20} color={color} /> {title}</div>
      <ol style={{ listStyle: "none", padding: 0, margin: "16px 0 0", display: "grid", gap: 10 }}>
        {steps.map(([name, text], i) => (
          <li key={name} style={{ display: "grid", gridTemplateColumns: "34px minmax(0, 1fr)", gap: 12, alignItems: "start" }}>
            <span aria-hidden="true" style={{ width: 34, height: 34, borderRadius: 10, display: "flex", alignItems: "center", justifyContent: "center", background: `${color}1f`, color, fontWeight: 700, fontSize: 14 }}>{i + 1}</span>
            <div>
              <div style={{ fontWeight: 700, fontSize: 14 }}>{name}</div>
              <div style={{ color: muted, fontSize: 14, lineHeight: 1.55, marginTop: 2 }}>{text}</div>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Layer({ title, color, items }: { title: string; color: string; items: string[] }) {
  return (
    <div style={{ ...card, borderColor: `${color}55`, background: `${color}0b` }}>
      <div style={{ fontWeight: 700, color, fontSize: 15 }}>{title}</div>
      <ul style={{ margin: "12px 0 0", paddingLeft: 18, color: "rgba(255,255,255,0.8)", fontSize: 14, lineHeight: 1.7 }}>
        {items.map((t) => <li key={t}>{t}</li>)}
      </ul>
    </div>
  );
}

export default function BuiltPage() {
  return (
    <div style={page}>
      <style>{FONTS}</style>
      <div style={{ maxWidth: 1080, margin: "0 auto", padding: "0 20px 90px", position: "relative" }}>
        <SiteNav active="How it's built" />

        <header style={{ textAlign: "center", padding: "34px 0 10px" }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: ACCENT, letterSpacing: "0.12em", textTransform: "uppercase" }}>How it&apos;s built</div>
          <h1 style={{ fontFamily: serif, fontWeight: 400, fontSize: "clamp(40px, 6vw, 68px)", lineHeight: 1.05, marginTop: 14 }}>
            Trust, privacy and media,<br /><span style={{ fontStyle: "italic", color: ACCENT }}>built in from the start.</span>
          </h1>
          <p style={{ color: muted, fontSize: 18, lineHeight: 1.65, maxWidth: 680, margin: "18px auto 0" }}>
            InternNest helps interns find verified housing near their office, match with roommates, and meet interns in
            their city. Here&apos;s the engineering behind it.
          </p>
        </header>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 14, marginTop: 40 }}>
          {STATS.map(([n, t]) => (
            <div key={t} style={{ ...card, padding: 20 }}>
              <div style={{ fontSize: 38, fontWeight: 700, color: "#fff", lineHeight: 1, letterSpacing: "-0.02em" }}>{n}</div>
              <div style={{ color: muted, fontSize: 14, marginTop: 8, lineHeight: 1.5 }}>{t}</div>
            </div>
          ))}
        </div>

        <SectionTitle kicker="The problem" title="Moving for an internship is a leap of faith" />
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 14 }}>
          {PROBLEMS.map(([icon, t, d]) => (
            <div key={t} style={card}>
              <IconTile name={icon as IconName} color={ACCENT} />
              <div style={{ fontSize: 18, fontWeight: 700, marginTop: 14 }}>{t}</div>
              <p style={{ color: muted, fontSize: 15, lineHeight: 1.6, marginTop: 6 }}>{d}</p>
            </div>
          ))}
        </div>

        <SectionTitle kicker="Trust & safety" title="Verified by design, not by promise" intro="The site is a static export with no server of its own, so the rules can't live in the browser. They live in Postgres." />
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 14 }}>
          {TRUST.map(([t, d]) => (
            <div key={t} style={card}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, fontSize: 15 }}><Icon name="checkCircle" size={18} color={SUCCESS} /> {t}</div>
              <p style={{ color: muted, fontSize: 14, lineHeight: 1.6, marginTop: 8 }}>{d}</p>
            </div>
          ))}
        </div>

        <SectionTitle kicker="Privacy" title="What stays on the phone, stays on the phone" />
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 14 }}>
          {PRIVACY.map(([icon, t, d]) => (
            <div key={t} style={card}>
              <IconTile name={icon as IconName} color={BLUE} />
              <div style={{ fontWeight: 700, fontSize: 16, marginTop: 14 }}>{t}</div>
              <p style={{ color: muted, fontSize: 14, lineHeight: 1.6, marginTop: 6 }}>{d}</p>
            </div>
          ))}
        </div>

        <SectionTitle kicker="Swift · ListingMediaKit" title="One media pipeline for video and photos"
          intro="Phones produce messy media: 4K HEVC, sideways frames, 48-megapixel HEIC photos with GPS inside. A Swift package in the iPhone app prepares every file on the device before upload: inspect, check against a spec, normalize, package." />
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 14 }}>
          <Pipeline title="Video tours · AVFoundation" icon="video" color={ACCENT} steps={VIDEO_STEPS} />
          <Pipeline title="Listing photos · ImageIO" icon="image" color={BLUE} steps={PHOTO_STEPS} />
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 14, marginTop: 14 }}>
          <pre role="region" aria-label="Swift example: cancelling a video export" style={{ ...card, margin: 0, overflowX: "auto", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: 13, lineHeight: 1.65, color: "#e8e8ef" }}>{CODE}</pre>
          <div style={card}>
            <div style={{ fontWeight: 700, fontSize: 15 }}>Tested like a delivery pipeline</div>
            <ul style={{ margin: "10px 0 0", paddingLeft: 18, color: muted, fontSize: 14, lineHeight: 1.75 }}>
              <li>17 Swift Testing tests, run three times in a row without a flake</li>
              <li>End-to-end runs on video generated with AVAssetWriter: fits the limit, falls back to 720p, cleans up on failure and cancel</li>
              <li>Photos: GPS gone, sRGB out, portrait stays upright, 4032×3024 becomes 2048 px</li>
              <li>A <code>mediacheck</code> command-line tool runs the same checks on any file</li>
            </ul>
          </div>
        </div>

        <SectionTitle kicker="Architecture" title="Two clients, one backend, no servers of my own" />
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 14, alignItems: "stretch" }}>
          <Layer title="Web app" color={ACCENT} items={["Next.js, React, TypeScript", "Static export on Cloudflare Pages", "Installable as a PWA"]} />
          <Layer title="iPhone app (in development)" color={BLUE} items={["Capacitor wraps the same web app", "Swift plugins: video tours, photos", "ListingMediaKit for on-device media"]} />
          <Layer title="Supabase" color={SUCCESS} items={["Auth with school-email codes", "Postgres with row level security + triggers", "Storage in owner-only folders", "Edge functions for Stripe, Discord, email"]} />
          <Layer title="Services" color="#a78bfa" items={["Stripe for landlord plans", "Discord community with city roles", "Resend email alerts", "OpenStreetMap maps + geocoding"]} />
        </div>

        <SectionTitle kicker="Engineering notes" title="Bugs worth telling" intro="A few of the problems that taught me the most." />
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 420px), 1fr))", gap: 14 }}>
          {NOTES.map(([t, d]) => (
            <div key={t} style={card}>
              <div style={{ fontSize: 17, fontWeight: 700 }}>{t}</div>
              <p style={{ color: muted, fontSize: 14, lineHeight: 1.65, marginTop: 8 }}>{d}</p>
            </div>
          ))}
        </div>

        <SectionTitle kicker="Roadmap" title="Where it's going" />
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 14 }}>
          {ROADMAP.map(([stage, items]) => (
            <div key={stage as string} style={{ ...card, borderColor: stage === "Now" ? `${ACCENT}66` : "rgba(255,255,255,0.08)" }}>
              <div style={{ fontWeight: 700, color: stage === "Now" ? ACCENT : "#fff", fontSize: 15 }}>{stage}</div>
              <ul style={{ margin: "10px 0 0", paddingLeft: 18, color: muted, fontSize: 14, lineHeight: 1.75 }}>
                {(items as string[]).map((t) => <li key={t}>{t}</li>)}
              </ul>
            </div>
          ))}
        </div>

        <footer style={{ ...card, marginTop: 72, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
          <div>
            <div style={{ fontFamily: serif, fontSize: 24 }}>Built by Celine Vo</div>
            <div style={{ color: muted, fontSize: 14, marginTop: 4 }}>Computer Science at Georgia Tech</div>
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <a href="https://github.com/NhiTech/internnest-web" target="_blank" rel="noopener noreferrer" style={{ padding: "10px 18px", borderRadius: 100, border: "1px solid rgba(255,255,255,0.15)", color: "#fff", textDecoration: "none", fontSize: 14, fontWeight: 600 }}>View the code ↗</a>
            <a href="/" style={{ padding: "10px 18px", borderRadius: 100, background: ACCENT, color: "#fff", textDecoration: "none", fontSize: 14, fontWeight: 700 }}>Try InternNest →</a>
          </div>
        </footer>
      </div>
    </div>
  );
}
