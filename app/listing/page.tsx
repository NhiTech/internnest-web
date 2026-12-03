"use client";

import Icon from "@/components/Icon";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import SiteNav from "@/components/SiteNav";
import { ListingRow, getListing, loadSaved, photoUrl, setSaved } from "@/lib/listings";
import { tourUrl } from "@/lib/videoTour";
import { QUICK_QUESTIONS, messageListingOwner, report } from "@/lib/conversations";
import { bestCommuteLabel, directionsUrl, estimateCommute, formatMiles, Place } from "@/lib/geo";
import { ACCENT, CITIES, DANGER, FONTS, SUCCESS, WARNING, button, card, ghostButton, input, page } from "@/lib/brand";

const ApartmentMap = dynamic(() => import("@/components/ApartmentMap"), { ssr: false });

const fmt = (d: string | null) => (d ? new Date(d + "T00:00:00").toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "");

export default function ListingPage() {
  const [state, setState] = useState<"loading" | "missing" | "error" | "ready">("loading");
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState("");
  const [loadTry, setLoadTry] = useState(0);
  const [l, setL] = useState<ListingRow | null>(null);
  const [photo, setPhoto] = useState(0);
  const [office, setOffice] = useState<Place | null>(null);
  const [saved, setSavedState] = useState(false);
  const [savedAll, setSavedAll] = useState<(string | number)[]>([]);
  const [composing, setComposing] = useState(false);
  const [msg, setMsg] = useState("Hi! I'm an intern interested in your place. Is it still available for my dates?");
  const [note, setNote] = useState("");

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("id");
    // Listing ids are uuids; anything else is a bad link, not a network problem.
    if (!id || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) { setState("missing"); return; }
    setState("loading");
    getListing(id).then(async (row) => {
      if (!row) { setState("missing"); return; }
      setL(row);
      document.title = `${row.title} · InternNest`;
      try {
        const o = JSON.parse(localStorage.getItem(`internnest_office_${row.city_id}`) || "null");
        if (o && typeof o.lat === "number") setOffice(o);
      } catch {}
      // Saved listings are a nice-to-have: if they can't load, the listing still shows.
      const all = await loadSaved().catch(() => [] as (string | number)[]);
      setSavedAll(all);
      setSavedState(all.includes(row.id));
      setState("ready");
    }).catch(() => setState("error")); // offline or the database is unreachable: say so, don't spin forever
  }, [loadTry]);

  if (state !== "ready" || !l) {
    return (
      <div style={page}><style>{FONTS}</style>
        <div style={{ maxWidth: 1100, margin: "0 auto", padding: "0 20px" }}>
          <SiteNav />
          <p role={state === "loading" ? "status" : "alert"} style={{ color: "rgba(255,255,255,0.6)" }}>
            {state === "loading" ? "Loading…" : state === "error" ? "We couldn't load this listing. Check your connection and try again." : "This listing isn't available."}
          </p>
          {state === "error" && <button onClick={() => setLoadTry((n) => n + 1)} style={{ ...ghostButton, marginRight: 12 }}>Try again</button>}
          {state !== "loading" && <a href="/" style={{ color: ACCENT }}>← Back to housing</a>}
        </div>
      </div>
    );
  }

  const photos = l.photos.map(photoUrl);
  const tour = tourUrl(l.tour_video);
  const commute = office && l.lat != null && l.lng != null ? estimateCommute({ lat: l.lat, lng: l.lng }, office) : null;
  const city = CITIES.find((c) => c.id === l.city_id)?.name ?? "";

  const toggleSave = async () => {
    const next = saved ? savedAll.filter((x) => x !== l.id) : [...savedAll, l.id];
    setSavedAll(next); setSavedState(!saved);
    await setSaved(l.id, !saved, next);
  };
  const send = async () => {
    setNote("");
    try {
      const r = await messageListingOwner(l.id, msg);
      if (r.ok) window.location.href = `/inbox?c=${r.conversationId}`;
      else if (r.reason === "sign_in") window.location.href = "/signup";
      else setNote(r.message ?? "Couldn't send.");
    } catch {
      setNote("Couldn't send. Check your connection and try again.");
    }
  };
  const flag = async () => {
    const text = reason.trim();
    if (!text) return;
    try {
      await report(text, { listingId: l.id });
      setReporting(false);
      setReason("");
      setNote("Thanks, our team will review this listing.");
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Couldn't report.");
    }
  };

  return (
    <div style={page}>
      <style>{FONTS + `@media (max-width: 860px) { .lst-cols { flex-direction: column; } .lst-side { width: 100% !important; position: static !important; } }`}</style>
      <div style={{ maxWidth: 1100, margin: "0 auto", padding: "0 20px 60px" }}>
        <SiteNav active="Housing" />
        <a href="/" style={{ color: "rgba(255,255,255,0.55)", fontSize: 14, textDecoration: "none" }}>← Back to {city} housing</a>

        {!l.is_available && (
          <div style={{ ...card, marginTop: 14, borderColor: `${WARNING}66`, color: WARNING, padding: 14 }}>This place has been taken for now.</div>
        )}

        <div style={{ marginTop: 16, borderRadius: 22, overflow: "hidden", background: "rgba(255,255,255,0.04)", aspectRatio: "16 / 8", position: "relative" }}>
          {photos.length > 0 ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photos[photo]} alt={`${l.title}, photo ${photo + 1}`} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
          ) : (
            <div style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center", color: "rgba(255,255,255,0.4)", fontSize: 15 }}>No photos yet</div>
          )}
          {photos.length > 1 && (
            <div style={{ position: "absolute", bottom: 12, left: 0, right: 0, display: "flex", justifyContent: "center", gap: 6 }}>
              {photos.map((_, i) => (
                <button key={i} onClick={() => setPhoto(i)} aria-label={`Photo ${i + 1}`} style={{ width: i === photo ? 22 : 8, height: 8, borderRadius: 100, border: "none", background: i === photo ? "#fff" : "rgba(255,255,255,0.5)", cursor: "pointer", transition: "width 0.2s" }} />
              ))}
            </div>
          )}
        </div>

        <div className="lst-cols" style={{ display: "flex", gap: 28, marginTop: 24, alignItems: "flex-start" }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {l.verified && <Badge color={SUCCESS}>✓ Verified</Badge>}
              <Badge>{l.poster_type === "landlord" ? "Landlord" : "Intern sublet"}</Badge>
              {l.lease_type === "month_to_month" && <Badge>Month-to-month</Badge>}
              {tour && <Badge color={ACCENT}>▶ Video tour</Badge>}
            </div>
            <h1 style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontSize: "clamp(32px, 4vw, 46px)", fontWeight: 400, marginTop: 12, lineHeight: 1.1 }}>{l.title}</h1>
            <div style={{ color: "rgba(255,255,255,0.6)", marginTop: 6 }}>
              {l.type} · {l.neighborhood ? `${l.neighborhood}, ` : ""}{city} · {fmt(l.start_date)} – {fmt(l.end_date)}
            </div>

            {commute && office && (
              <div style={{ ...card, marginTop: 18, padding: 16, display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
                <Icon name="building" size={22} color="rgba(255,255,255,0.7)" />
                <div style={{ flex: 1 }}>
                  <b>{formatMiles(commute.miles)} to {office.label}</b>
                  <div style={{ fontSize: 13, color: "rgba(255,255,255,0.6)" }}>{bestCommuteLabel(commute)} (estimate)</div>
                </div>
                <a href={directionsUrl({ lat: l.lat!, lng: l.lng! }, office)} target="_blank" rel="noopener noreferrer" style={{ color: ACCENT, fontWeight: 600, textDecoration: "none" }}>Transit directions ↗</a>
              </div>
            )}

            {l.description && (
              <section style={{ marginTop: 26 }}>
                <h2 style={h2}>About this place</h2>
                <p style={{ color: "rgba(255,255,255,0.8)", lineHeight: 1.7, whiteSpace: "pre-wrap", marginTop: 8 }}>{l.description}</p>
              </section>
            )}
            {(l.amenities ?? []).length > 0 && (
              <section style={{ marginTop: 26 }}>
                <h2 style={h2}>Amenities</h2>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 10 }}>
                  {(l.amenities ?? []).map((a) => <Badge key={a}>{a}</Badge>)}
                </div>
              </section>
            )}
            {tour && (
              <section style={{ marginTop: 26 }}>
                <h2 style={h2}>Video tour</h2>
                <video src={tour} poster={tourUrl(l.tour_thumbnail) ?? undefined} controls playsInline preload="metadata" style={{ width: "100%", borderRadius: 18, marginTop: 10, background: "#000" }} />
              </section>
            )}
            {l.lat != null && l.lng != null && (
              <section style={{ marginTop: 26 }}>
                <h2 style={h2}>Where it is</h2>
                <p style={{ fontSize: 13, color: "rgba(255,255,255,0.5)", marginTop: 4 }}>The map shows the general area. The poster shares the exact address when you&apos;re in touch.</p>
                <div style={{ marginTop: 10 }}>
                  <ApartmentMap
                    listings={[{ ...l, commute }]} cityColor={ACCENT} darkMode cityId={l.city_id}
                    office={office} radiusMiles={commute ? Math.max(1, Math.ceil(commute.miles)) : 5}
                    cityCenter={[l.lat, l.lng]} transitStops={[]}
                  />
                </div>
              </section>
            )}
          </div>

          <aside className="lst-side" style={{ width: 340, flexShrink: 0, position: "sticky", top: 20 }}>
            <div style={{ ...card }}>
              <div><span style={{ fontSize: 34, fontWeight: 800 }}>${l.price.toLocaleString()}</span><span style={{ color: "rgba(255,255,255,0.5)" }}> / month</span></div>
              {composing ? (
                <>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 14 }}>
                    {QUICK_QUESTIONS.map((q) => (
                      <button key={q} type="button" onClick={() => setMsg((m) => (m.includes(q) ? m : `${m.trim()}\n${q}`.trim()))}
                        style={{ padding: "5px 10px", borderRadius: 100, border: "1px solid rgba(255,255,255,0.15)", background: "transparent", color: "rgba(255,255,255,0.8)", fontSize: 12, cursor: "pointer" }}>
                        + {q}
                      </button>
                    ))}
                  </div>
                  <textarea value={msg} onChange={(e) => setMsg(e.target.value)} maxLength={2000} style={{ ...input, minHeight: 110, marginTop: 10, resize: "vertical" }} />
                  <button onClick={send} disabled={!msg.trim()} style={{ ...button, width: "100%", marginTop: 10 }}>Send message</button>
                </>
              ) : (
                <button onClick={() => setComposing(true)} disabled={!l.is_available} style={{ ...button, width: "100%", marginTop: 14, opacity: l.is_available ? 1 : 0.5 }}>Ask the {l.poster_type === "landlord" ? "landlord" : "poster"} a question</button>
              )}
              <button onClick={toggleSave} style={{ ...ghostButton, width: "100%", marginTop: 10 }}>{saved ? "♥ Saved" : "♡ Save"}</button>
              {note && <p style={{ fontSize: 13, color: note.startsWith("Thanks") ? SUCCESS : DANGER, marginTop: 10 }}>{note}</p>}
            </div>
            <div style={{ ...card, marginTop: 14, fontSize: 13, color: "rgba(255,255,255,0.7)", lineHeight: 1.7 }}>
              <b style={{ color: "#fff" }}>Stay safe</b>
              <div>• See the place (or a live video call) before paying anything</div>
              <div>• Never pay by Zelle, wire, gift card or crypto</div>
              <div>• Get a written sublease, and check the landlord allows it</div>
              {!reporting ? (
                <button onClick={() => setReporting(true)} style={{ background: "none", border: "none", color: "rgba(255,255,255,0.5)", textDecoration: "underline", cursor: "pointer", padding: 0, marginTop: 8, fontSize: 13 }}>Report this listing</button>
              ) : (
                <div style={{ marginTop: 10 }}>
                  <label htmlFor="report-reason" style={{ display: "block", fontSize: 13, color: "#fff", marginBottom: 6 }}>What&apos;s wrong with this listing?</label>
                  <textarea id="report-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={1000} autoFocus
                    placeholder="e.g. fake photos, asked for money upfront"
                    style={{ width: "100%", boxSizing: "border-box", minHeight: 70, padding: 10, borderRadius: 10, border: "1px solid rgba(255,255,255,0.15)", background: "rgba(255,255,255,0.04)", color: "#fff", fontSize: 13, fontFamily: "inherit" }} />
                  <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                    <button onClick={flag} disabled={!reason.trim()} style={{ ...button, padding: "8px 16px", fontSize: 13, opacity: reason.trim() ? 1 : 0.5 }}>Send report</button>
                    <button onClick={() => { setReporting(false); setReason(""); }} style={{ ...ghostButton, padding: "8px 16px", fontSize: 13 }}>Cancel</button>
                  </div>
                </div>
              )}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}

const h2: React.CSSProperties = { fontSize: 13, fontWeight: 700, color: ACCENT, textTransform: "uppercase", letterSpacing: "0.08em" };
function Badge({ children, color }: { children: React.ReactNode; color?: string }) {
  return <span style={{ padding: "4px 11px", borderRadius: 100, fontSize: 12, fontWeight: 600, background: color ? `${color}22` : "rgba(255,255,255,0.07)", color: color ?? "rgba(255,255,255,0.75)" }}>{children}</span>;
}
