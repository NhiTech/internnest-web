"use client";

import { useEffect, useState } from "react";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import { myConversations } from "@/lib/conversations";
import { ACCENT } from "@/lib/brand";

const LINKS = [
  { href: "/", label: "Housing" },
  { href: "/connect", label: "Roommates" },
  { href: "/inbox", label: "Inbox" },
  { href: "/profile", label: "Profile" },
  { href: "/pricing", label: "For landlords" },
];

/** The top bar on every page: logo, main sections, unread messages, and sign in or out. */
export default function SiteNav({ active }: { active?: string }) {
  const [signedIn, setSignedIn] = useState(false);
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) return;
      setSignedIn(true);
      try { setUnread((await myConversations()).filter((c) => c.unread).length); } catch {}
    });
  }, []);

  const signOut = async () => {
    try { localStorage.removeItem("internnest_user"); } catch {}
    if (supabase) await supabase.auth.signOut();
    window.location.href = "/";
  };

  return (
    <nav style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, flexWrap: "wrap", padding: "20px 0 28px" }}>
      <a href="/" style={{ display: "flex", alignItems: "center", gap: 10, textDecoration: "none", color: "#fff" }}>
        <span style={{ width: 36, height: 36, borderRadius: 11, background: `linear-gradient(135deg, ${ACCENT}, ${ACCENT}80)`, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 18 }}>⌂</span>
        <span style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontSize: 22 }}>InternNest</span>
      </a>
      <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
        {LINKS.map((l) => (
          <a key={l.href} href={l.href} style={{
            padding: "8px 14px", borderRadius: 100, textDecoration: "none", fontSize: 14, fontWeight: 600,
            color: active === l.label ? "#fff" : "rgba(255,255,255,0.6)",
            background: active === l.label ? "rgba(255,255,255,0.08)" : "transparent",
            display: "flex", alignItems: "center", gap: 6,
          }}>
            {l.label}
            {l.label === "Inbox" && unread > 0 && (
              <span style={{ minWidth: 18, height: 18, borderRadius: 100, background: ACCENT, color: "#fff", fontSize: 11, display: "inline-flex", alignItems: "center", justifyContent: "center", padding: "0 5px" }}>{unread}</span>
            )}
          </a>
        ))}
        {signedIn ? (
          <button onClick={signOut} style={{ marginLeft: 6, padding: "8px 14px", borderRadius: 100, border: "1px solid rgba(255,255,255,0.15)", background: "transparent", color: "rgba(255,255,255,0.7)", fontSize: 13, cursor: "pointer", fontFamily: "'DM Sans', sans-serif" }}>Log out</button>
        ) : (
          <>
            <a href="/login" style={{ marginLeft: 6, padding: "8px 14px", borderRadius: 100, border: "1px solid rgba(255,255,255,0.15)", color: "#fff", fontSize: 13, textDecoration: "none" }}>Log in</a>
            <a href="/signup" style={{ padding: "8px 16px", borderRadius: 100, background: ACCENT, color: "#fff", fontSize: 13, fontWeight: 700, textDecoration: "none" }}>Sign up</a>
          </>
        )}
      </div>
    </nav>
  );
}
