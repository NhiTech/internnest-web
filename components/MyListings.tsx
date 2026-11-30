"use client";

import { useEffect, useState } from "react";
import VerifyListing from "@/components/VerifyListing";
import AddTour from "@/components/AddTour";
import ListingPhotos from "@/components/ListingPhotos";
import { ListingRow, myListings, removeListing, setAvailable } from "@/lib/listings";
import { removeTour } from "@/lib/videoTour";
import { ACCENT, DANGER, SUCCESS, WARNING, card, ghostButton } from "@/lib/brand";

type Row = ListingRow & { saves: number; conversations: number };

const STATUS: Record<string, { text: string; color: string }> = {
  pending: { text: "In review", color: WARNING },
  published: { text: "Live", color: SUCCESS },
  removed: { text: "Removed", color: "rgba(255,255,255,0.45)" },
};
const LEVEL = ["Not checked", "Poster verified", "Address verified", "Sublease approved", "ID verified"];

/** The signed-in user's listings, with what renters see and what's left to do. Renders nothing if they have none. */
export default function MyListings() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [photosOpen, setPhotosOpen] = useState<string | null>(null);
  const [error, setError] = useState("");

  const load = () => myListings().then(setRows).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);
  if (!rows || rows.length === 0) return null;

  const act = async (fn: () => Promise<void>) => {
    setError("");
    try { await fn(); await load(); } catch (e) { setError(e instanceof Error ? e.message : "Something went wrong."); }
  };

  return (
    <section style={{ ...card, marginTop: 20, display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h2 style={{ fontSize: 13, fontWeight: 700, color: ACCENT, textTransform: "uppercase", letterSpacing: "0.08em" }}>My listings</h2>
        <a href="/list" style={{ fontSize: 13, color: ACCENT, textDecoration: "none", fontWeight: 600 }}>+ New listing</a>
      </div>
      {error && <p style={{ color: DANGER, fontSize: 13 }}>{error}</p>}
      {rows.map((r) => {
        const st = STATUS[r.status] ?? { text: r.status, color: "rgba(255,255,255,0.6)" };
        return (
          <div key={r.id} style={{ padding: 16, borderRadius: 14, border: "1px solid rgba(255,255,255,0.08)", background: "rgba(255,255,255,0.02)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
              <div style={{ minWidth: 0 }}>
                <a href={`/listing?id=${r.id}`} style={{ fontSize: 16, fontWeight: 700, color: "#fff", textDecoration: "none" }}>{r.title}</a>
                <div style={{ fontSize: 12, color: "rgba(255,255,255,0.5)", marginTop: 3 }}>
                  ${r.price}/mo · {r.start_date} – {r.end_date}
                </div>
              </div>
              <div style={{ textAlign: "right", fontSize: 12 }}>
                <div style={{ color: st.color, fontWeight: 700 }}>● {st.text}{r.status !== "removed" && !r.is_available ? " · Taken" : ""}</div>
                <div style={{ color: r.verification_level >= 2 ? SUCCESS : "rgba(255,255,255,0.5)", marginTop: 3 }}>{LEVEL[r.verification_level] ?? ""}</div>
              </div>
            </div>
            <div style={{ fontSize: 13, color: "rgba(255,255,255,0.65)", marginTop: 10 }}>
              ♥ {r.saves} saved · 💬 {r.conversations} conversation{r.conversations === 1 ? "" : "s"}
              {r.photos.length === 0 && <span style={{ color: WARNING }}> · No photos yet</span>}
              {!r.tour_video && <span style={{ color: "rgba(255,255,255,0.45)" }}> · No tour</span>}
            </div>
            {r.status !== "removed" && (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
                <button onClick={() => act(() => setAvailable(r.id, !r.is_available))} style={small}>{r.is_available ? "Mark as taken" : "Reopen"}</button>
                <button onClick={() => setPhotosOpen(photosOpen === r.id ? null : r.id)} style={small}>{photosOpen === r.id ? "Done with photos" : "Photos"}</button>
                <button onClick={() => setOpen(open === r.id ? null : r.id)} style={small}>{open === r.id ? "Close" : r.tour_video ? "Verify & tour" : "Verify & add tour"}</button>
                <button onClick={() => { if (window.confirm("Remove this listing? Interns won't see it anymore.")) act(() => removeListing(r.id)); }} style={{ ...small, color: DANGER, borderColor: `${DANGER}55` }}>Remove</button>
              </div>
            )}
            {photosOpen === r.id && <ListingPhotos listingId={r.id} photos={r.photos} onChanged={load} />}
            {open === r.id && (
              <>
                {r.verification_level < 2 && <VerifyListing listingId={r.id} posterType={r.poster_type === "landlord" ? "landlord" : "intern"} />}
                <AddTour listingId={r.id} replacing={!!r.tour_video} onDone={load} />
                {r.tour_video && (
                  <button onClick={() => { if (window.confirm("Remove the video tour from this listing?")) act(() => removeTour(r.id)); }}
                    style={{ ...small, marginTop: 10, color: DANGER, borderColor: `${DANGER}55` }}>Remove tour</button>
                )}
              </>
            )}
          </div>
        );
      })}
    </section>
  );
}

const small: React.CSSProperties = { ...ghostButton, padding: "7px 14px", fontSize: 13 };
