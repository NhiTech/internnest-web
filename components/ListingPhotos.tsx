"use client";

import { useState } from "react";
import { MAX_PHOTOS, photoUrl, removeListingPhoto, reorderListingPhotos, uploadListingPhotos } from "@/lib/listings";
import { ACCENT, DANGER, WARNING, ghostButton } from "@/lib/brand";
import { canPickNativePhotos, discardNativePhotos, pickNativePhotos } from "@/lib/nativePhotos";

/**
 * Add, remove and reorder a listing's photos after it's posted. The first photo is the cover on the listing card.
 * `onChanged` reloads the listing so the parent shows the new photos.
 */
export default function ListingPhotos({ listingId, photos, onChanged }: { listingId: string; photos: string[]; onChanged: () => Promise<void> | void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notes, setNotes] = useState<string[]>([]);
  const full = photos.length >= MAX_PHOTOS;

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    setNotes([]);
    try {
      await fn();
      await onChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  const add = (list: FileList | null) => {
    if (!list || list.length === 0) return;
    const files = Array.from(list);
    run(async () => {
      const { failed } = await uploadListingPhotos(listingId, files);
      setNotes(failed);
    });
  };

  // In the iPhone app: the native picker prepares photos on the phone (HEIC → JPEG, resized, location removed).
  const addNative = () =>
    run(async () => {
      const picked = await pickNativePhotos(MAX_PHOTOS - photos.length);
      try {
        const { failed } = picked.files.length
          ? await uploadListingPhotos(listingId, picked.files, { alreadyPrepared: true })
          : { failed: [] as string[] };
        setNotes([...picked.notes, ...failed]);
      } finally {
        await discardNativePhotos(picked.paths);
      }
    });

  const makeCover = (path: string) =>
    run(() => reorderListingPhotos(listingId, [path, ...photos.filter((p) => p !== path)]));

  const remove = (path: string) => {
    if (!window.confirm("Remove this photo?")) return;
    run(() => removeListingPhoto(listingId, photos, path));
  };

  return (
    <div style={{ marginTop: 14 }}>
      <div style={{ fontSize: 13, color: "rgba(255,255,255,0.6)", marginBottom: 10 }}>
        Photos ({photos.length}/{MAX_PHOTOS}). The first one is the cover interns see first.
      </div>
      {photos.length > 0 && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(110px, 1fr))", gap: 10 }}>
          {photos.map((path, i) => (
            <figure key={path} style={{ margin: 0, borderRadius: 12, overflow: "hidden", border: i === 0 ? `2px solid ${ACCENT}` : "1px solid rgba(255,255,255,0.1)" }}>
              {/* eslint-disable-next-line @next/next/no-img-element -- static export, no image optimizer */}
              <img src={photoUrl(path)} alt={i === 0 ? "Cover photo" : `Photo ${i + 1}`} style={{ width: "100%", aspectRatio: "4 / 3", objectFit: "cover", display: "block" }} />
              <figcaption style={{ display: "flex", justifyContent: "space-between", padding: "6px 8px", fontSize: 12, background: "rgba(0,0,0,0.35)" }}>
                {i === 0
                  ? <span style={{ color: ACCENT, fontWeight: 700 }}>Cover</span>
                  : <button type="button" disabled={busy} onClick={() => makeCover(path)} style={linkButton}>Make cover</button>}
                <button type="button" disabled={busy} onClick={() => remove(path)} style={{ ...linkButton, color: DANGER }} aria-label={`Remove photo ${i + 1}`}>Remove</button>
              </figcaption>
            </figure>
          ))}
        </div>
      )}
      {canPickNativePhotos() ? (
        <button type="button" onClick={addNative} disabled={busy || full}
          style={{ ...ghostButton, display: "inline-block", marginTop: 12, padding: "8px 16px", fontSize: 13, cursor: busy || full ? "not-allowed" : "pointer", opacity: busy || full ? 0.5 : 1 }}>
          {busy ? "Working…" : full ? "Photo limit reached" : "+ Add photos"}
        </button>
      ) : (
        <label style={{ ...ghostButton, display: "inline-block", marginTop: 12, padding: "8px 16px", fontSize: 13, cursor: busy || full ? "not-allowed" : "pointer", opacity: busy || full ? 0.5 : 1 }}>
          {busy ? "Working…" : full ? "Photo limit reached" : "+ Add photos"}
          <input type="file" accept="image/*" multiple disabled={busy || full} onChange={(e) => { add(e.target.files); e.target.value = ""; }} style={{ display: "none" }} />
        </label>
      )}
      {error && <p role="alert" style={{ color: DANGER, fontSize: 13, marginTop: 8 }}>{error}</p>}
      {notes.map((n) => <p key={n} style={{ color: WARNING, fontSize: 13, marginTop: 6 }}>{n}</p>)}
    </div>
  );
}

const linkButton: React.CSSProperties = { background: "none", border: "none", padding: 0, color: "rgba(255,255,255,0.75)", fontSize: 12, cursor: "pointer" };
