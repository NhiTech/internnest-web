"use client";

import Icon from "@/components/Icon";

import { useEffect, useState } from "react";
import { supabase, isSupabaseConfigured, checkSession } from "@/lib/supabase";
import VerifyListing from "@/components/VerifyListing";
import AddTour from "@/components/AddTour";
import { MAX_PHOTOS, photoProblem, preparePhoto, uploadListingPhotos } from "@/lib/listings";
import { approximate, geocode } from "@/lib/geo";

import { ACCENT } from "@/lib/brand";
const CITIES = [
  { id: "sf", name: "San Francisco" }, { id: "ny", name: "New York" },
  { id: "bos", name: "Boston" }, { id: "chi", name: "Chicago" },
  { id: "atl", name: "Atlanta" }, { id: "sea", name: "Seattle" },
  { id: "la", name: "Los Angeles" }, { id: "dc", name: "Washington, DC" },
];
const SIZES = ["Studio", "1 Bedroom", "2 Bedroom", "Shared Room"];

const page: React.CSSProperties = {
  minHeight: "100vh", background: "#0A0A0F", color: "#fff",
  fontFamily: "'DM Sans', sans-serif", display: "flex",
  alignItems: "flex-start", justifyContent: "center", padding: "48px 20px",
  position: "relative", overflow: "hidden",
};
const card: React.CSSProperties = {
  position: "relative", zIndex: 1, width: "100%", maxWidth: 560,
  background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)",
  borderRadius: 24, padding: 36,
};
const label: React.CSSProperties = {
  fontSize: 13, fontWeight: 600, color: "rgba(255,255,255,0.6)",
  marginBottom: 7, display: "block",
};
const input: React.CSSProperties = {
  width: "100%", minWidth: 0, boxSizing: "border-box", padding: "13px 16px", borderRadius: 12,
  border: "1px solid rgba(255,255,255,0.1)", background: "rgba(255,255,255,0.04)",
  color: "#fff", fontSize: 15, fontFamily: "'DM Sans', sans-serif", outline: "none",
};

export default function ListPage() {
  const [signedIn, setSignedIn] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [posterType, setPosterType] = useState<"intern" | "landlord">("intern");
  const [status, setStatus] = useState<"form" | "done">("form");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [listingId, setListingId] = useState<string | null>(null);
  // Set when the listing was saved but a later step (private details, photos) failed: it must not be posted again.
  const [saveWarning, setSaveWarning] = useState("");

  const [f, setF] = useState({
    title: "", city: CITIES[0].id, neighborhood: "", size: SIZES[0],
    price: "", startDate: "", endDate: "", leaseType: "sublease", amenities: "",
    landlordName: "", landlordContact: "", address: "", description: "",
  });
  const [photos, setPhotos] = useState<File[]>([]);
  // Photos are resized and stripped of location data as they're picked, so problems show up before posting.
  const addPhotos = async (list: FileList | null) => {
    if (!list) return;
    const picked = await Promise.all(Array.from(list).map(preparePhoto));
    const bad = picked.map(photoProblem).filter(Boolean);
    if (bad.length) setError(bad[0] as string);
    setPhotos((prev) => [...prev, ...picked.filter((f) => !photoProblem(f))].slice(0, MAX_PHOTOS));
  };
  const [attest1, setAttest1] = useState(false);
  const [attest2, setAttest2] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) =>
    setF({ ...f, [k]: e.target.value });

  // Signed in means a real Supabase session. The browser-only profile counts only in the local demo (no database),
  // because an old copy of it would otherwise let a signed-out poster fill the whole form and then fail.
  useEffect(() => {
    if (isSupabaseConfigured && supabase) {
      // checkSession keeps an offline, signed-in poster signed in (the post itself will say if it can't be sent).
      checkSession().then(({ user }) => {
        if (user) { setUserId(user.id); setSignedIn(true); }
      });
    } else {
      try { if (localStorage.getItem("internnest_user")) setSignedIn(true); } catch {}
    }
  }, []);

  // The form is saved as a draft on this device, so signing up partway (or closing the tab) doesn't lose it.
  // Not saved: photos (files can't go in localStorage), and the private street address and landlord contact, which
  // shouldn't sit on a possibly shared device. The draft is cleared after posting and on log out.
  const DRAFT_KEY = "internnest_listing_draft";
  useEffect(() => {
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
      if (d && typeof d === "object" && d.f) {
        setF((prev) => ({ ...prev, ...d.f }));
        if (d.posterType === "landlord" || d.posterType === "intern") setPosterType(d.posterType);
      }
    } catch {}
  }, []);
  useEffect(() => {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { address, landlordContact, ...safe } = f;
    try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ f: safe, posterType })); } catch {}
  }, [f, posterType]);

  const attestOk = posterType === "landlord" ? attest1 : attest1 && attest2;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!signedIn) {
      setError("needs_sign_in");
      return;
    }
    if (!attestOk) { setError("Please confirm the attestation(s) before posting."); return; }
    if (!f.startDate || !f.endDate) { setError("Available-from and until dates are required."); return; }
    if (f.endDate <= f.startDate) { setError("The \"until\" date must be after the \"from\" date."); return; }
    // InternNest is for internship stays of a month or longer (see /guide).
    const days = (Date.parse(f.endDate) - Date.parse(f.startDate)) / 86_400_000;
    if (days < 30) { setError("Stays on InternNest are at least 30 days. Please choose dates a month or more apart."); return; }
    if (!(parseInt(f.price) > 0)) { setError("Please enter a monthly price above $0."); return; }
    if (posterType === "landlord" && (!f.landlordName || !f.landlordContact)) {
      setError("Landlords: please add your name and a contact email/phone.");
      return;
    }
    setSending(true);

    const cityName = CITIES.find((c) => c.id === f.city)?.name;
    const found = f.address.trim() ? await geocode(f.address, cityName) : null;
    if (f.address.trim() && !found) {
      setSending(false);
      setError("We couldn't find that address. Check the street and number, or add the zip code.");
      return;
    }
    const area = found ? approximate(found) : null;

    // Without a database (local demo), keep a copy in this browser so it shows in the Housing tab. With the database,
    // the listing appears publicly only after review, so no local copy is shown.
    if (!isSupabaseConfigured) try {
      const user = JSON.parse(localStorage.getItem("internnest_user") || "null");
      const local = JSON.parse(localStorage.getItem("internnest_local_listings") || "[]");
      local.push({
        id: Date.now(), cityId: f.city, title: f.title,
        price: parseInt(f.price) || 0, type: f.size,
        dates: `${f.startDate} – ${f.endDate}`,
        amenities: f.amenities.split(",").map((a) => a.trim()).filter(Boolean),
        poster: posterType === "landlord" ? f.landlordName : (user?.name || "You"),
        posterCompany: posterType === "landlord" ? "Landlord" : (user?.company || ""),
        posterType, verified: false,
        img: posterType === "landlord" ? "" : "",
        neighborhood: f.neighborhood || undefined,
      });
      localStorage.setItem("internnest_local_listings", JSON.stringify(local));
    } catch {}

    if (isSupabaseConfigured && supabase) {
      const { data: inserted, error: e3 } = await supabase.from("listings").insert({
        owner_id: userId, city_id: f.city, title: f.title, neighborhood: f.neighborhood,
        type: f.size, price: parseInt(f.price) || 0, start_date: f.startDate, end_date: f.endDate,
        lease_type: f.leaseType, amenities: f.amenities.split(",").map((a) => a.trim()).filter(Boolean),
        poster_type: posterType,
        landlord_name: posterType === "landlord" ? f.landlordName : null,
        lat: area?.lat ?? null, lng: area?.lng ?? null,
        description: f.description.trim() || null,
        status: "pending",
      }).select("id").single();
      if (e3 || !inserted) {
        setSending(false);
        setError(e3?.message ?? "We couldn't save your listing. Please try again.");
        return;
      }
      // From here the listing exists, so a failure below must not send the poster back to the form (posting again would
      // make a duplicate). They finish the rest from the success screen or their profile.
      setListingId(String(inserted.id));
      try {
        // The exact address and a landlord's contact are private: only the poster and the review team see them.
        const { error: e4 } = await supabase.from("listing_private").insert({
          listing_id: inserted.id,
          address: f.address.trim() || null,
          contact: posterType === "landlord" ? f.landlordContact : null,
        });
        if (e4) throw e4;
        if (photos.length) {
          const { failed } = await uploadListingPhotos(String(inserted.id), photos);
          if (failed.length) throw new Error(failed[0]);
        }
      } catch {
        setSaveWarning("Your listing was saved, but not everything uploaded. Please don't post it again. You can add photos from your profile, under My listings → Photos.");
      }
      setSending(false);
    } else {
      setSending(false);
    }
    try { localStorage.removeItem(DRAFT_KEY); } catch {}
    setStatus("done");
  };

  const Toggle = ({ v, labelText, emoji }: { v: "intern" | "landlord"; labelText: string; emoji: string }) => (
    <button type="button" onClick={() => setPosterType(v)} style={{
      flex: 1, padding: "14px", borderRadius: 14, cursor: "pointer",
      background: posterType === v ? `${ACCENT}22` : "rgba(255,255,255,0.04)",
      border: posterType === v ? `1.5px solid ${ACCENT}` : "1px solid rgba(255,255,255,0.1)",
      color: posterType === v ? "#fff" : "rgba(255,255,255,0.6)",
      fontSize: 14, fontWeight: 600, fontFamily: "'DM Sans', sans-serif",
    }}>{emoji} {labelText}</button>
  );

  return (
    <div style={page}>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Instrument+Serif:ital@0;1&display=swap');
        input:focus,select:focus{border-color:${ACCENT}!important;box-shadow:0 0 0 3px ${ACCENT}22}
        select option{background:#1a1a2e;color:#fff}`}</style>

      <div style={card}>
        <a href="/" style={{ color: "rgba(255,255,255,0.5)", fontSize: 13, textDecoration: "none" }}>← Back to InternNest</a>

        {status === "done" ? (
          <div style={{ textAlign: "center", paddingTop: 24 }}>
            <div style={{ display: "flex", justifyContent: "center" }}><Icon name="checkCircle" size={40} color="#3ecf8e" /></div>
            <h1 style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontSize: 30, fontWeight: 400, marginTop: 10 }}>Listing submitted!</h1>
            <p style={{ color: "rgba(255,255,255,0.55)", fontSize: 15, marginTop: 10, lineHeight: 1.6 }}>
              {posterType === "landlord"
                ? "Thanks! Landlord listings are reviewed before they go public."
                : "Thanks for helping fellow interns. We'll review and publish it shortly."}
            </p>
            {saveWarning && <p role="alert" style={{ color: "#f0b34a", fontSize: 14, marginTop: 12 }}>{saveWarning}</p>}
            {listingId && <VerifyListing listingId={listingId} posterType={posterType} />}
            {listingId && <AddTour listingId={listingId} />}
            <a href="/" style={{ display: "inline-block", marginTop: 22, padding: "13px 30px", borderRadius: 100, background: ACCENT, color: "#fff", fontWeight: 600, textDecoration: "none" }}>Back to listings →</a>
          </div>
        ) : (
          <>
            <h1 style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontSize: 34, fontWeight: 400, marginTop: 18 }}>List your place</h1>
            <p style={{ color: "rgba(255,255,255,0.5)", fontSize: 14, marginTop: 6, marginBottom: 20 }}>
              Short-term &amp; month-to-month housing for interns.
            </p>

            <div style={{ display: "flex", gap: 10, marginBottom: 20 }}>
              <Toggle v="intern" emoji="" labelText="I'm an intern subletting" />
              <Toggle v="landlord" emoji="" labelText="I'm a landlord / property" />
            </div>

            {!signedIn && (
              <div style={{ marginBottom: 16, padding: 14, borderRadius: 12, background: `${ACCENT}15`, border: `1px solid ${ACCENT}40`, fontSize: 13, color: "rgba(255,255,255,0.8)" }}>
                {posterType === "intern"
                  ? <>Posting a sublet needs a student account with your school (<b>.edu</b>) email. <a href="/signup" style={{ color: "#fff" }}>Sign up →</a></>
                  : <>Landlords need an account too, so renters know who they&apos;re dealing with. <a href="/signup?role=landlord" style={{ color: "#fff" }}>Create a landlord account →</a></>}
              </div>
            )}

            <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {posterType === "landlord" && (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 14 }}>
                  <div><label style={label} htmlFor="list-field-1">Your name / company</label>
                    <input id="list-field-1" required style={input} placeholder="e.g. Bay Property Mgmt" value={f.landlordName} onChange={set("landlordName")} /></div>
                  <div><label style={label} htmlFor="list-field-2">Contact (email or phone)</label>
                    <input id="list-field-2" required style={input} placeholder="you@company.com" value={f.landlordContact} onChange={set("landlordContact")} />
                    <p style={{ fontSize: 12, color: "rgba(255,255,255,0.45)", marginTop: 6 }}>Only our review team sees this. Interns message you through InternNest.</p></div>
                </div>
              )}

              <div><label style={label} htmlFor="list-field-3">Title</label>
                <input id="list-field-3" required style={input} placeholder="1BR near Meta, June–Aug" value={f.title} onChange={set("title")} /></div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 14 }}>
                <div><label style={label} htmlFor="list-field-4">Lease type</label>
                  <select id="list-field-4" style={{ ...input, appearance: "none", cursor: "pointer" }} value={f.leaseType} onChange={set("leaseType")}>
                    <option value="sublease">Sublease</option>
                    <option value="month_to_month">Month-to-month</option>
                  </select></div>
                <div><label style={label} htmlFor="list-field-5">Size</label>
                  <select id="list-field-5" style={{ ...input, appearance: "none", cursor: "pointer" }} value={f.size} onChange={set("size")}>
                    {SIZES.map((s) => <option key={s}>{s}</option>)}
                  </select></div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 14 }}>
                <div><label style={label} htmlFor="list-field-6">City</label>
                  <select id="list-field-6" style={{ ...input, appearance: "none", cursor: "pointer" }} value={f.city} onChange={set("city")}>
                    {CITIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select></div>
                <div><label style={label} htmlFor="list-field-7">Neighborhood</label>
                  <input id="list-field-7" style={input} placeholder="e.g. Midtown" value={f.neighborhood} onChange={set("neighborhood")} /></div>
              </div>

              <div><label style={label} htmlFor="list-field-8">Street address</label>
                <input id="list-field-8" required style={input} placeholder="e.g. 1200 Main St, Apt 4B" value={f.address} onChange={set("address")} />
                <p style={{ fontSize: 12, color: "rgba(255,255,255,0.45)", marginTop: 6 }}>
                  Private. Interns only see the general area on the map; you choose when to share the exact address.
                </p></div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 14 }}>
                <div><label style={label} htmlFor="list-field-9">Price / month ($)</label>
                  <input id="list-field-9" required type="number" min="1" step="1" inputMode="numeric" style={input} placeholder="2000" value={f.price} onChange={set("price")} /></div>
                <div><label style={label} htmlFor="list-field-10">Amenities (comma-separated)</label>
                  <input id="list-field-10" style={input} placeholder="WiFi, Furnished, Parking" value={f.amenities} onChange={set("amenities")} /></div>
              </div>

              <div><label style={label} htmlFor="list-field-11">Description</label>
                <textarea id="list-field-11" style={{ ...input, minHeight: 110, resize: "vertical" }} maxLength={2000} value={f.description}
                  onChange={(e) => setF({ ...f, description: e.target.value })}
                  placeholder="What's the place like? Who are the roommates? What's nearby? Anything interns should know (utilities, parking, quiet hours)?" />
              </div>

              <div><label style={label} htmlFor="list-field-12">Photos (up to {MAX_PHOTOS})</label>
                <input id="list-field-12" type="file" accept="image/*" multiple onChange={(e) => addPhotos(e.target.files)}
                  style={{ fontSize: 13, color: "rgba(255,255,255,0.7)" }} />
                {photos.length > 0 && (
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
                    {photos.map((file, i) => (
                      <div key={i} style={{ position: "relative" }}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={URL.createObjectURL(file)} alt="" style={{ width: 84, height: 64, objectFit: "cover", borderRadius: 10 }} />
                        <button type="button" onClick={() => setPhotos((all) => all.filter((_, j) => j !== i))} aria-label="Remove photo"
                          style={{ position: "absolute", top: -6, right: -6, width: 22, height: 22, borderRadius: "50%", border: "none", background: "#000", color: "#fff", cursor: "pointer" }}>×</button>
                      </div>
                    ))}
                  </div>
                )}
                <p style={{ fontSize: 12, color: "rgba(255,255,255,0.45)", marginTop: 6 }}>Use your own photos of the place. Listings with real photos get far more messages.</p>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 14 }}>
                <div><label style={label} htmlFor="list-field-13">Available from *</label>
                  <input id="list-field-13" required type="date" style={input} value={f.startDate} onChange={set("startDate")} /></div>
                <div><label style={label} htmlFor="list-field-14">Available until *</label>
                  <input id="list-field-14" required type="date" style={input} value={f.endDate} onChange={set("endDate")} /></div>
              </div>


              {posterType === "intern" ? (
                <>
                  <label style={{ display: "flex", gap: 10, alignItems: "flex-start", fontSize: 13, color: "rgba(255,255,255,0.7)" }}>
                    <input type="checkbox" checked={attest1} onChange={(e) => setAttest1(e.target.checked)} style={{ marginTop: 3 }} />
                    I confirm I have the right to sublease this place.
                  </label>
                  <label style={{ display: "flex", gap: 10, alignItems: "flex-start", fontSize: 13, color: "rgba(255,255,255,0.7)" }}>
                    <input type="checkbox" checked={attest2} onChange={(e) => setAttest2(e.target.checked)} style={{ marginTop: 3 }} />
                    My lease allows subletting / I have landlord permission.
                  </label>
                </>
              ) : (
                <label style={{ display: "flex", gap: 10, alignItems: "flex-start", fontSize: 13, color: "rgba(255,255,255,0.7)" }}>
                  <input type="checkbox" checked={attest1} onChange={(e) => setAttest1(e.target.checked)} style={{ marginTop: 3 }} />
                  I&apos;m authorized to list this property for lease/sublease.
                </label>
              )}

              {error === "needs_sign_in" ? (
                <p role="alert" style={{ color: "#fff", fontSize: 14, lineHeight: 1.6, padding: "12px 14px", borderRadius: 12, background: `${ACCENT}1a`, border: `1px solid ${ACCENT}55` }}>
                  Please sign up or log in to post. Your draft is saved on this device, so you can come right back and finish.{" "}
                  <a href={posterType === "landlord" ? "/signup?role=landlord" : "/signup"} style={{ color: ACCENT, fontWeight: 700 }}>Sign up</a>{" · "}
                  <a href="/login" style={{ color: ACCENT, fontWeight: 700 }}>Log in</a>
                </p>
              ) : error ? <p role="alert" style={{ color: "#ff6b6b", fontSize: 13 }}>{error}</p> : null}

              <button type="submit" disabled={sending} style={{ marginTop: 6, padding: "14px", borderRadius: 100, border: "none", background: ACCENT, color: "#fff", fontSize: 15, fontWeight: 700, cursor: sending ? "not-allowed" : "pointer", opacity: sending ? 0.6 : 1, boxShadow: `0 4px 24px ${ACCENT}40` }}>
                {sending ? "Submitting…" : "Submit listing"}
              </button>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
