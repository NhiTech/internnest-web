"use client";

import { useState } from "react";
import { ACCENT, DANGER, SUCCESS, WARNING } from "@/lib/brand";
import { PickResult, canAddTour, pickTourVideo, uploadTour } from "@/lib/videoTour";

// "Add a video tour" on a just-posted listing. In the iOS app it picks, checks, compresses and uploads the video;
// on the web it points people to the app.
export default function AddTour({ listingId }: { listingId: string }) {
  const [picked, setPicked] = useState<Extract<PickResult, { path: string }> | null>(null);
  const [step, setStep] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  if (!canAddTour()) {
    return (
      <div style={box}>
        <b>🎥 Add a video tour</b>
        <p style={{ fontSize: 13, color: "rgba(255,255,255,0.6)", marginTop: 6, lineHeight: 1.5 }}>
          Listings with a tour get far more trust. Open this listing in the InternNest iPhone app to record or pick a short walkthrough.
        </p>
      </div>
    );
  }

  const pick = async () => {
    setError("");
    try {
      const r = await pickTourVideo();
      if (!r.cancelled) setPicked(r);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't open that video.");
    }
  };

  const upload = async () => {
    if (!picked) return;
    setError("");
    try {
      await uploadTour(listingId, picked.path, setStep);
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setStep("");
    }
  };

  return (
    <div style={box}>
      <b>🎥 Add a video tour</b>
      <p style={{ fontSize: 13, color: "rgba(255,255,255,0.6)", marginTop: 6 }}>10 seconds to 2 minutes, at least 720p. Landscape works best.</p>

      {done ? (
        <p style={{ color: SUCCESS, marginTop: 10 }}>✅ Tour uploaded! It shows on your listing once it&apos;s published.</p>
      ) : !picked ? (
        <button onClick={pick} style={btn}>Choose a video</button>
      ) : (
        <>
          <div style={{ fontSize: 13, marginTop: 10, color: "rgba(255,255,255,0.75)" }}>
            {picked.report.width}×{picked.report.height} · {picked.report.codec} · {Math.round(picked.report.durationSeconds)}s
          </div>
          {picked.checks.map((c, i) => (
            <div key={i} style={{ fontSize: 13, marginTop: 6, color: c.severity === "blocker" ? DANGER : WARNING }}>
              {c.severity === "blocker" ? "❌" : "💡"} {c.message}
            </div>
          ))}
          <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
            {picked.uploadable && <button onClick={upload} disabled={!!step} style={btn}>{step || "Upload tour"}</button>}
            <button onClick={pick} disabled={!!step} style={{ ...btn, background: "transparent", border: "1px solid rgba(255,255,255,0.2)" }}>Choose another</button>
          </div>
        </>
      )}
      {error && <p style={{ color: DANGER, fontSize: 13, marginTop: 8 }}>{error}</p>}
    </div>
  );
}

const box: React.CSSProperties = {
  marginTop: 16, textAlign: "left", padding: 18, borderRadius: 16,
  background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)",
};
const btn: React.CSSProperties = {
  marginTop: 12, padding: "10px 18px", borderRadius: 100, border: "none", background: ACCENT, color: "#fff",
  fontWeight: 700, fontSize: 14, cursor: "pointer", fontFamily: "'DM Sans', sans-serif",
};
