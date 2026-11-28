"use client";

import { useState } from "react";
import { DOC_TYPES, DOCS_FOR, DocType, fileProblem, submitVerificationDoc } from "@/lib/verification";

import { ACCENT } from "@/lib/brand";

type Props = { listingId: string; posterType: "intern" | "landlord" };

// Shown after a listing is posted: the poster uploads proof so the listing can earn a Verified badge.
export default function VerifyListing({ listingId, posterType }: Props) {
  const [sent, setSent] = useState<Partial<Record<DocType, boolean>>>({});
  const [busy, setBusy] = useState<DocType | null>(null);
  const [error, setError] = useState("");

  const upload = async (docType: DocType, file: File | undefined) => {
    if (!file) return;
    setError("");
    const problem = fileProblem(file);
    if (problem) { setError(problem); return; }
    setBusy(docType);
    try {
      await submitVerificationDoc(listingId, docType, file);
      setSent((s) => ({ ...s, [docType]: true }));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Upload failed. Please try again.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div style={{ marginTop: 24, textAlign: "left", padding: 20, borderRadius: 16, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)" }}>
      <h2 style={{ fontSize: 18, fontWeight: 600 }}>Get a ✓ Verified badge</h2>
      <p style={{ color: "rgba(255,255,255,0.55)", fontSize: 13, marginTop: 6, lineHeight: 1.6 }}>
        Verified listings get far more trust from interns. Upload proof below. Only you and the InternNest review team can
        see these files, and we delete them 30 days after review.
      </p>
      <p style={{ color: "#f0b34a", fontSize: 12, marginTop: 8, lineHeight: 1.6 }}>
        Before uploading, cover or black out rent amounts, account numbers and signatures. We only need your name, the
        address and the dates.
      </p>

      <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 16 }}>
        {DOCS_FOR[posterType].map((docType, i) => (
          <label key={docType} style={{ display: "block", padding: 14, borderRadius: 12, border: `1px solid ${sent[docType] ? "#3ecf8e66" : "rgba(255,255,255,0.1)"}`, cursor: sent[docType] ? "default" : "pointer" }}>
            <div style={{ fontSize: 14, fontWeight: 600 }}>
              {sent[docType] ? "✅ " : ""}{DOC_TYPES[docType].label}{i === 0 ? "" : " (recommended)"}
            </div>
            <div style={{ fontSize: 12, color: "rgba(255,255,255,0.5)", marginTop: 4 }}>{DOC_TYPES[docType].hint}</div>
            {!sent[docType] && (
              <input
                type="file"
                accept="application/pdf,image/jpeg,image/png,image/heic"
                disabled={busy !== null}
                onChange={(e) => upload(docType, e.target.files?.[0])}
                style={{ marginTop: 10, fontSize: 12, color: "rgba(255,255,255,0.7)" }}
              />
            )}
            {busy === docType && <div style={{ fontSize: 12, color: ACCENT, marginTop: 6 }}>Uploading…</div>}
          </label>
        ))}
      </div>

      {error && <p style={{ color: "#ff6b6b", fontSize: 13, marginTop: 12 }}>{error}</p>}
      {Object.keys(sent).length > 0 && (
        <p style={{ color: "rgba(255,255,255,0.6)", fontSize: 13, marginTop: 12 }}>
          Thanks! We&apos;ll review your documents, usually within 2 days.
        </p>
      )}
    </div>
  );
}
