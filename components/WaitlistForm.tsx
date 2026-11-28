"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";

/** "Notify me when this city opens": the email goes to a list only admins can read. */
export default function WaitlistForm({ cityId, cityName, color }: { cityId: string; cityName: string; color: string }) {
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"form" | "busy" | "done" | "error">("form");

  const join = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) return;
    setState("busy");
    const { error } = await supabase.from("city_waitlist").insert({ city_id: cityId, email: email.trim().toLowerCase() });
    // Already on the list counts as done.
    setState(!error || error.code === "23505" ? "done" : "error");
  };

  if (!supabase) return null;
  if (state === "done") {
    return <div style={{ marginTop: 14, fontSize: 14, color }}>✓ You&apos;re on the list. We&apos;ll email you when {cityName} opens.</div>;
  }
  return (
    <form onSubmit={join} style={{ display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap", marginTop: 16 }}>
      <input
        type="email" required value={email} onChange={(e) => setEmail(e.target.value)}
        placeholder="you@university.edu" aria-label="Email for the waitlist"
        style={{ padding: "10px 16px", borderRadius: 100, border: "1px solid var(--input-border)", background: "var(--input-bg)", color: "var(--text)", fontSize: 14, fontFamily: "'DM Sans', sans-serif", minWidth: 220 }}
      />
      <button type="submit" disabled={state === "busy"} style={{ padding: "10px 20px", borderRadius: 100, border: "none", background: color, color: "#fff", fontWeight: 700, fontSize: 14, cursor: "pointer", fontFamily: "'DM Sans', sans-serif" }}>
        {state === "busy" ? "Joining…" : `Notify me about ${cityName}`}
      </button>
      {state === "error" && <div style={{ width: "100%", fontSize: 13, color: "#ff6b6b" }}>Couldn&apos;t join the waitlist. Please try again.</div>}
    </form>
  );
}
