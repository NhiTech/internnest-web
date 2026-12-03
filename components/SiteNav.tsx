"use client";

import { LogoMark } from "@/components/Icon";
import { useEffect, useState } from "react";
import { supabase, isSupabaseConfigured, checkSession } from "@/lib/supabase";
import { myConversations } from "@/lib/conversations";
import { ACCENT } from "@/lib/brand";

const LINKS = [
  { href: "/", label: "Housing" },
  { href: "/connect", label: "Roommates" },
  { href: "/inbox", label: "Inbox" },
  { href: "/profile", label: "Profile" },
  { href: "/guide", label: "How it works" },
  { href: "/pricing", label: "For landlords" },
  { href: "/built", label: "How it's built" },
];

/** The top bar on every page: logo, main sections, unread messages, and sign in or out. */
export default function SiteNav({ active }: { active?: string }) {
  const [signedIn, setSignedIn] = useState(false);
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    checkSession().then(async ({ user, offline }) => {
      if (!user) return;
      setSignedIn(true); // offline but signed in on this device: still show Log out, not Log in
      if (offline) return;
      try { setUnread((await myConversations()).filter((c) => c.unread).length); } catch {}
    });
  }, []);

  const signOut = async () => {
    // A shared device shouldn't keep this person's profile copy or half-written listing.
    try { localStorage.removeItem("internnest_user"); localStorage.removeItem("internnest_listing_draft"); } catch {}
    if (supabase) await supabase.auth.signOut();
    window.location.href = "/";
  };

  return (
    // The layout follows the nav's own width (a container query), so narrow pages like Profile get the stacked layout on
    // desktop too.
    <div style={{ containerType: "inline-size" }}>
    <nav className="site-nav" style={{ padding: "20px 0 28px" }}>
      {/* Desktop: logo, page links, then Log in / Sign up on one row. Phones: logo and Log in / Sign up on top, and the
          page links on their own row below that swipes sideways, so nothing wraps or gets cut off. */}
      <style>{`
        .site-nav { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
        .site-nav-brand { order: 1; flex-shrink: 0; }
        .site-nav-links { order: 2; display: flex; align-items: center; gap: 2px; margin-left: auto; white-space: nowrap; }
        .site-nav-links a { padding: 8px 11px !important; }
        .site-nav-auth { order: 3; display: flex; align-items: center; gap: 4px; flex-shrink: 0; white-space: nowrap; }
        /* On a phone the button moves into the swipeable link row, so the top row fits. */
        .site-nav-list-link { display: none; }
        @container (max-width: 520px) {
          .site-nav-list-btn { display: none; }
          .site-nav-list-link { display: flex; color: ${ACCENT} !important; }
        }
        @container (max-width: 1000px) {
          .site-nav-auth { order: 2; margin-left: auto; }
          .site-nav-links { order: 3; width: 100%; margin-left: 0; overflow-x: auto; scrollbar-width: none; }
          .site-nav-links::-webkit-scrollbar { display: none; }
        }
      `}</style>
      <a href="/" className="site-nav-brand" style={{ display: "flex", alignItems: "center", gap: 10, textDecoration: "none", color: "#fff" }}>
        <LogoMark size={36} />
        <span style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontSize: 22 }}>InternNest</span>
      </a>
      <div className="site-nav-links">
        <a href="/list" className="site-nav-list-link" style={{ padding: "8px 14px", borderRadius: 100, textDecoration: "none", fontSize: 14, fontWeight: 700 }}>List your place</a>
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
      </div>
      <div className="site-nav-auth">
        <a href="/list" className="site-nav-list-btn" style={{ padding: "8px 14px", borderRadius: 100, border: `1px solid ${ACCENT}`, color: ACCENT, fontSize: 13, fontWeight: 700, textDecoration: "none", marginRight: 4 }}>List your place</a>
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
    </div>
  );
}
