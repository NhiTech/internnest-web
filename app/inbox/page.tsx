"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import SiteNav from "@/components/SiteNav";
import { supabase, isSupabaseConfigured } from "@/lib/supabase";
import {
  ConversationSummary, Message, getMessages, markConversationRead, myConversations, sendMessage,
} from "@/lib/conversations";
import { ACCENT, DANGER, FONTS, button, card, input, page } from "@/lib/brand";

const REFRESH_MS = 8000; // how often an open conversation checks for new messages
const KIND_LABEL = { roommate: "🏠 Roommate chat", listing: "🔑 About a listing", direct: "👋 Chat" };

export default function InboxPage() {
  const [state, setState] = useState<"loading" | "signed_out" | "ready">("loading");
  const [me, setMe] = useState<string | null>(null);
  const [list, setList] = useState<ConversationSummary[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);

  const loadList = useCallback(async () => {
    try { setList(await myConversations()); } catch (e) { setError(e instanceof Error ? e.message : "Couldn't load conversations."); }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) { setState("signed_out"); return; }
    supabase.auth.getUser().then(async ({ data }) => {
      if (!data.user) { setState("signed_out"); return; }
      setMe(data.user.id);
      await loadList();
      setOpenId(new URLSearchParams(window.location.search).get("c"));
      setState("ready");
    }).catch(() => {
      // Offline or the service is unreachable: show the inbox with an error instead of "Loading…" forever.
      setError("Couldn't reach InternNest. Check your connection and refresh.");
      setState("ready");
    });
  }, [loadList]);

  // Load the open conversation, then keep it fresh.
  useEffect(() => {
    if (!openId) return;
    let stopped = false;
    const refresh = async () => {
      try {
        const msgs = await getMessages(openId);
        if (stopped) return;
        setMessages((prev) => (prev.length === msgs.length && prev.at(-1)?.id === msgs.at(-1)?.id ? prev : msgs));
        await markConversationRead(openId);
        setList((l) => l.map((c) => (c.id === openId ? { ...c, unread: false } : c)));
      } catch (e) { if (!stopped) setError(e instanceof Error ? e.message : "Couldn't load messages."); }
    };
    refresh();
    const timer = setInterval(refresh, REFRESH_MS);
    return () => { stopped = true; clearInterval(timer); };
  }, [openId]);

  useEffect(() => { bottom.current?.scrollIntoView({ block: "end" }); }, [messages.length]);

  const open = (id: string) => {
    setOpenId(id); setMessages([]); setError("");
    window.history.replaceState(null, "", `/inbox?c=${id}`);
  };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!openId || !draft.trim()) return;
    setSending(true); setError("");
    try {
      await sendMessage(openId, draft);
      setDraft("");
      setMessages(await getMessages(openId));
      loadList();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't send.");
    } finally {
      setSending(false);
    }
  };

  const current = list.find((c) => c.id === openId);

  return (
    <div style={page}>
      <style>{FONTS + `
        @media (max-width: 760px) { .inbox-cols { flex-direction: column; } .inbox-list { width: 100% !important; } .inbox-list.hide-mobile { display: none; } }`}</style>
      <div style={{ maxWidth: 1100, margin: "0 auto", padding: "0 20px 40px" }}>
        <SiteNav active="Inbox" />
        <h1 style={{ fontFamily: "'Instrument Serif', Georgia, serif", fontSize: 36, fontWeight: 400, marginBottom: 18 }}>Inbox</h1>

        {state === "loading" && <p style={{ color: "rgba(255,255,255,0.5)" }}>Loading…</p>}
        {state === "signed_out" && (
          <div style={{ ...card, textAlign: "center" }}>
            <p style={{ color: "rgba(255,255,255,0.7)" }}>Log in to see your messages.</p>
            <a href="/login" style={{ ...button, display: "inline-block", marginTop: 14, textDecoration: "none" }}>Log in</a>
          </div>
        )}

        {state === "ready" && (
          <div className="inbox-cols" style={{ display: "flex", gap: 16, alignItems: "stretch", minHeight: 520 }}>
            <div className={`inbox-list ${openId ? "hide-mobile" : ""}`} style={{ width: 320, flexShrink: 0, display: "flex", flexDirection: "column", gap: 8 }}>
              {list.length === 0 && (
                <div style={{ ...card, color: "rgba(255,255,255,0.6)", fontSize: 14, lineHeight: 1.6 }}>
                  No conversations yet. Say hi to someone on <a href="/connect" style={{ color: ACCENT }}>Roommates</a>, or contact a listing.
                </div>
              )}
              {list.map((c) => (
                <button key={c.id} onClick={() => open(c.id)} style={{
                  ...card, padding: 14, textAlign: "left", cursor: "pointer", color: "#fff",
                  borderColor: c.id === openId ? ACCENT : c.unread ? `${ACCENT}55` : "rgba(255,255,255,0.08)",
                  background: c.id === openId ? `${ACCENT}14` : "rgba(255,255,255,0.03)",
                }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                    <b style={{ fontSize: 15 }}>{c.other_name}</b>
                    {c.unread && <span style={{ width: 9, height: 9, borderRadius: "50%", background: ACCENT, marginTop: 6 }} />}
                  </div>
                  <div style={{ fontSize: 12, color: "rgba(255,255,255,0.45)", marginTop: 2 }}>
                    {c.listing_title ? `🔑 ${c.listing_title}` : KIND_LABEL[c.kind]}
                  </div>
                  <div style={{ fontSize: 13, color: "rgba(255,255,255,0.65)", marginTop: 6, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.last_message}</div>
                </button>
              ))}
            </div>

            <div style={{ ...card, flex: 1, display: openId ? "flex" : "none", flexDirection: "column", padding: 0, minWidth: 0 }}>
              <div style={{ padding: "14px 18px", borderBottom: "1px solid rgba(255,255,255,0.08)", display: "flex", alignItems: "center", gap: 10 }}>
                <button onClick={() => setOpenId(null)} style={{ background: "none", border: "none", color: "rgba(255,255,255,0.6)", cursor: "pointer", fontSize: 18 }} aria-label="Back to conversations">←</button>
                <div>
                  <b>{current?.other_name ?? "Conversation"}</b>
                  <div style={{ fontSize: 12, color: "rgba(255,255,255,0.45)" }}>{current?.listing_title ? `About “${current.listing_title}”` : current ? KIND_LABEL[current.kind] : ""}</div>
                </div>
              </div>
              <div style={{ flex: 1, overflowY: "auto", padding: 18, display: "flex", flexDirection: "column", gap: 8, maxHeight: 480 }}>
                {messages.map((m) => {
                  const mine = m.sender_id === me;
                  return (
                    <div key={m.id} style={{ alignSelf: mine ? "flex-end" : "flex-start", maxWidth: "78%" }}>
                      <div style={{ padding: "10px 14px", borderRadius: 16, background: mine ? ACCENT : "rgba(255,255,255,0.07)", fontSize: 14, lineHeight: 1.5, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{m.body}</div>
                      <div style={{ fontSize: 11, color: "rgba(255,255,255,0.35)", marginTop: 3, textAlign: mine ? "right" : "left" }}>
                        {new Date(m.created_at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                      </div>
                    </div>
                  );
                })}
                <div ref={bottom} />
              </div>
              {error && <p style={{ color: DANGER, fontSize: 13, padding: "0 18px" }}>{error}</p>}
              <form onSubmit={send} style={{ display: "flex", gap: 8, padding: 14, borderTop: "1px solid rgba(255,255,255,0.08)" }}>
                <input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={2000} placeholder="Write a message…" style={input} />
                <button type="submit" disabled={sending || !draft.trim()} style={{ ...button, padding: "10px 20px", opacity: sending || !draft.trim() ? 0.6 : 1 }}>Send</button>
              </form>
              <p style={{ fontSize: 11, color: "rgba(255,255,255,0.35)", padding: "0 14px 12px" }}>⚠️ Never send money (Zelle, Venmo, wire) before seeing a place in person and signing a lease.</p>
            </div>
            {!openId && list.length > 0 && (
              <div style={{ ...card, flex: 1, display: "flex", alignItems: "center", justifyContent: "center", color: "rgba(255,255,255,0.45)" }} className="hide-on-mobile">
                Pick a conversation
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
