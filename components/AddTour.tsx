"use client";

import { useState } from "react";
import { ACCENT, DANGER, SUCCESS, WARNING } from "@/lib/brand";
import {
  PickResult, PreparedTour, canAddTour, discardLocalFiles, pickTourVideo, platform, prepareTourVideo, uploadPreparedTour,
} from "@/lib/videoTour";

type Picked = Extract<PickResult, { path: string }>;

// "Add a video tour" (or "Replace the tour") on a listing. In the iOS app it picks, checks, compresses and uploads the
// video. Compressing happens once: if only the upload fails, "Try again" re-sends the same files. On the web and in the
// Android app it explains where tours can be added.
export default function AddTour({ listingId, replacing = false, onDone }: { listingId: string; replacing?: boolean; onDone?: () => void }) {
  const [picked, setPicked] = useState<Picked | null>(null);
  const [prepared, setPrepared] = useState<PreparedTour | null>(null);
  const [step, setStep] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const title = replacing ? "Replace the video tour" : "Add a video tour";

  if (!canAddTour()) {
    return (
      <div style={box}>
        <b>{title}</b>
        <p style={{ fontSize: 13, color: "rgba(255,255,255,0.6)", marginTop: 6, lineHeight: 1.5 }}>
          {platform() === "android"
            ? "Video tours can be added from the InternNest iPhone app for now. Android support is coming."
            : "Listings with a tour get far more trust. Open this listing in the InternNest iPhone app to pick a short walkthrough."}
        </p>
      </div>
    );
  }

  const pick = async () => {
    setError("");
    try {
      const r = await pickTourVideo();
      if (r.cancelled) return;
      // A new pick replaces the old one, so its local files are no longer needed.
      await discardLocalFiles([picked?.path, prepared?.videoPath]);
      setPrepared(null);
      setPicked(r);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't open that video.");
    }
  };

  const upload = async () => {
    if (!picked) return;
    setError("");
    try {
      let ready = prepared;
      if (!ready) {
        setStep("Compressing…");
        ready = await prepareTourVideo(picked.path);
        setPrepared(ready);
      }
      await uploadPreparedTour(listingId, ready, setStep);
      await discardLocalFiles([picked.path, ready.videoPath]);
      setPicked(null);
      setPrepared(null);
      setDone(true);
      onDone?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setStep("");
    }
  };

  return (
    <div style={box}>
      <b>{title}</b>
      <p style={{ fontSize: 13, color: "rgba(255,255,255,0.6)", marginTop: 6 }}>10 seconds to 2 minutes, at least 720p. Landscape works best.</p>

      {done ? (
        <p style={{ color: SUCCESS, marginTop: 10 }}>Tour uploaded! It shows on your listing once it&apos;s reviewed.</p>
      ) : !picked ? (
        <button onClick={pick} style={btn}>Choose a video</button>
      ) : (
        <>
          <div style={{ fontSize: 13, marginTop: 10, color: "rgba(255,255,255,0.75)" }}>
            {picked.report.width}×{picked.report.height} · {picked.report.codec} · {Math.round(picked.report.durationSeconds)}s
          </div>
          {picked.checks.map((c, i) => (
            <div key={i} style={{ fontSize: 13, marginTop: 6, color: c.severity === "blocker" ? DANGER : WARNING }}>
              <b>{c.severity === "blocker" ? "Fix:" : "Tip:"}</b> {c.message}
            </div>
          ))}
          <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
            {picked.uploadable && (
              <button onClick={upload} disabled={!!step} style={btn}>
                {step || (error && prepared ? "Try again" : "Upload tour")}
              </button>
            )}
            <button onClick={pick} disabled={!!step} style={{ ...btn, background: "transparent", border: "1px solid rgba(255,255,255,0.2)" }}>Choose another</button>
          </div>
        </>
      )}
      {error && <p role="alert" style={{ color: DANGER, fontSize: 13, marginTop: 8 }}>{error}</p>}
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
