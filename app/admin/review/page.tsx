"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import { DOC_TYPES, DocType } from "@/lib/verification";

// Admin-only queue for listing proof documents. This page is only a view: Supabase decides who is an admin, who can
// read the files, and who can approve (see supabase/migrations/20261123_listing_verification.sql).

import { ACCENT } from "@/lib/brand";

type Doc = {
  id: string;
  listing_id: string;
  doc_type: DocType;
  storage_path: string;
  created_at: string;
  listings: {
    title: string; neighborhood: string | null; city_id: string; price: number | null;
    start_date: string | null; end_date: string | null; poster_type: string | null;
  } | null;
};

// The level a document earns when it's approved.
const LEVEL_FOR: Record<DocType, number> = {
  lease_page: 2, proof_of_address: 2, sublease_permission: 3, landlord_ownership: 3,
};

// What to confirm before approving. Every box must be ticked.
const CHECKS: Record<DocType, string[]> = {
  lease_page: [
    "The tenant name matches the poster's account name",
    "The address matches the listing (city and neighborhood)",
    "The lease dates cover the sublease dates",
    "No signs of editing: fonts, spacing and alignment are consistent; nothing looks pasted in",
  ],
  sublease_permission: [
    "The lease clause allows subletting, or the landlord's message clearly agrees to it",
    "The landlord or property manager is real: I found their contact independently (website, Google), not from the document",
    "It covers this address and these dates",
  ],
  proof_of_address: [
    "The name matches the poster's account name",
    "The address matches the listing",
    "It's recent (last 3 months)",
  ],
  landlord_ownership: [
    "The owner or manager name matches the poster",
    "The county property records (or the company's public website) match this owner and address",
    "No signs of editing",
  ],
};

const always = [
  "The price is reasonable for the area (scams are often far below market)",
  "The listing photos aren't copied from elsewhere (reverse image search)",
];

export default function ReviewPage() {
  const [state, setState] = useState<"loading" | "denied" | "ready">("loading");
  const [docs, setDocs] = useState<Doc[]>([]);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    if (!isSupabaseConfigured || !supabase) { setState("denied"); return; }
    const { data: isAdmin } = await supabase.rpc("is_admin");
    if (!isAdmin) { setState("denied"); return; }
    const { data, error } = await supabase
      .from("verification_docs")
      .select("id, listing_id, doc_type, storage_path, created_at, listings(title, neighborhood, city_id, price, start_date, end_date, poster_type)")
      .eq("status", "submitted")
      .order("created_at", { ascending: true });
    if (error) { setMessage(error.message); return; }
    setDocs((data ?? []) as unknown as Doc[]);
    setState("ready");
  }, []);

  useEffect(() => { load(); }, [load]);

  // Deletes files whose 30 days after review are up, keeping the review record.
  const purgeExpired = async () => {
    if (!supabase) return;
    const { data } = await supabase
      .from("verification_docs")
      .select("id, storage_path")
      .lt("delete_after", new Date().toISOString())
      .is("file_deleted_at", null);
    const expired = data ?? [];
    if (expired.length === 0) { setMessage("No files are due for deletion."); return; }
    const { error } = await supabase.storage.from("verification-docs").remove(expired.map((d) => d.storage_path));
    if (error) { setMessage(error.message); return; }
    await supabase.from("verification_docs")
      .update({ file_deleted_at: new Date().toISOString() })
      .in("id", expired.map((d) => d.id));
    setMessage(`Deleted ${expired.length} expired file(s).`);
  };

  if (state === "loading") return <div style={pageStyle}>Loading…</div>;
  if (state === "denied") return <div style={pageStyle}>This page is for the InternNest review team.</div>;

  return (
    <div style={pageStyle}>
      <div style={{ maxWidth: 760, margin: "0 auto" }}>
        <h1 style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontSize: 32, fontWeight: 400 }}>Verification queue</h1>
        <div style={{ display: "flex", gap: 12, alignItems: "center", marginTop: 8 }}>
          <span style={{ color: "rgba(255,255,255,0.55)", fontSize: 14 }}>{docs.length} waiting</span>
          <button onClick={purgeExpired} style={smallButton}>Delete expired files</button>
        </div>
        {message && <p style={{ color: "#f0b34a", fontSize: 13, marginTop: 10 }}>{message}</p>}
        <div style={{ display: "flex", flexDirection: "column", gap: 16, marginTop: 20 }}>
          {docs.map((doc) => <ReviewCard key={doc.id} doc={doc} onDone={load} />)}
        </div>
      </div>
    </div>
  );
}

function ReviewCard({ doc, onDone }: { doc: Doc; onDone: () => void }) {
  const checks = [...CHECKS[doc.doc_type], ...always];
  const [ticked, setTicked] = useState<boolean[]>(checks.map(() => false));
  const [notes, setNotes] = useState("");
  const [publish, setPublish] = useState(true);
  const [error, setError] = useState("");
  const l = doc.listings;

  // Short-lived link, so a copied URL stops working after a minute.
  const view = async () => {
    if (!supabase) return;
    const { data, error } = await supabase.storage.from("verification-docs").createSignedUrl(doc.storage_path, 60);
    if (error || !data) { setError(error?.message ?? "Could not open the file."); return; }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  };

  const decide = async (approve: boolean) => {
    if (!supabase) return;
    if (approve && !ticked.every(Boolean)) { setError("Tick every check before approving."); return; }
    if (!approve && !notes.trim()) { setError("Add a note so the poster knows what to fix."); return; }
    const { error } = await supabase.rpc("review_verification_doc", {
      doc_id: doc.id, approve, notes: notes.trim() || null,
      new_level: approve ? LEVEL_FOR[doc.doc_type] : null, publish: approve && publish,
    });
    if (error) { setError(error.message); return; }
    onDone();
  };

  return (
    <div style={{ padding: 20, borderRadius: 16, background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)" }}>
      <div style={{ fontSize: 16, fontWeight: 600 }}>{l?.title ?? "Listing"} · {DOC_TYPES[doc.doc_type].label}</div>
      <div style={{ fontSize: 13, color: "rgba(255,255,255,0.55)", marginTop: 4 }}>
        {l?.neighborhood ?? "?"}, {l?.city_id ?? "?"} · {l?.start_date ?? "?"} to {l?.end_date ?? "?"} · ${l?.price ?? "?"}/mo · {l?.poster_type ?? "intern"}
      </div>
      <button onClick={view} style={{ ...smallButton, marginTop: 12 }}>Open document (1-minute link)</button>

      <div style={{ marginTop: 14, display: "flex", flexDirection: "column", gap: 8 }}>
        {checks.map((c, i) => (
          <label key={c} style={{ fontSize: 13, display: "flex", gap: 8, alignItems: "flex-start" }}>
            <input type="checkbox" checked={ticked[i]} onChange={() => setTicked((t) => t.map((v, j) => (j === i ? !v : v)))} />
            {c}
          </label>
        ))}
      </div>

      <textarea placeholder="Notes (required to reject)" value={notes} onChange={(e) => setNotes(e.target.value)}
        style={{ width: "100%", marginTop: 12, padding: 10, borderRadius: 10, background: "rgba(255,255,255,0.04)", color: "#fff", border: "1px solid rgba(255,255,255,0.1)", fontSize: 13 }} />
      <label style={{ fontSize: 13, display: "flex", gap: 8, marginTop: 8 }}>
        <input type="checkbox" checked={publish} onChange={() => setPublish((p) => !p)} /> Publish the listing when approving
      </label>

      {error && <p style={{ color: "#ff6b6b", fontSize: 13, marginTop: 8 }}>{error}</p>}
      <div style={{ display: "flex", gap: 10, marginTop: 12 }}>
        <button onClick={() => decide(true)} style={{ ...smallButton, background: ACCENT, border: "none" }}>Approve (level {LEVEL_FOR[doc.doc_type]})</button>
        <button onClick={() => decide(false)} style={smallButton}>Reject</button>
      </div>
    </div>
  );
}

const pageStyle: React.CSSProperties = {
  minHeight: "100vh", background: "#0A0A0F", color: "#fff", fontFamily: "'DM Sans', sans-serif", padding: "48px 20px",
};
const smallButton: React.CSSProperties = {
  padding: "8px 14px", borderRadius: 100, background: "rgba(255,255,255,0.06)", color: "#fff",
  border: "1px solid rgba(255,255,255,0.15)", fontSize: 13, cursor: "pointer", fontFamily: "'DM Sans', sans-serif",
};
