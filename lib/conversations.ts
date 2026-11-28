import { supabase, isSupabaseConfigured } from "@/lib/supabase";

// Two-way conversations between interns, and between an intern and a listing's owner. Supabase checks who may start a
// conversation (verified students), who may read it (members only), and rate limits; see
// supabase/migrations/20261125_profiles_roommates_community.sql.

export type ConversationSummary = {
  id: string; kind: "roommate" | "listing" | "direct"; listing_title: string | null;
  other_user: string; other_name: string; last_message: string | null; last_message_at: string; unread: boolean;
};
export type Message = { id: string; conversation_id: string; sender_id: string; body: string; created_at: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Only listings stored in Supabase have an owner to message; sample and external listings don't. */
export function canMessageListing(listingId: unknown): boolean {
  return isSupabaseConfigured && typeof listingId === "string" && UUID.test(listingId);
}

export type StartResult = { ok: true; conversationId: string } | { ok: false; reason: "sign_in" | "error"; message?: string };

async function start(firstMessage: string, otherUser: string | null, listingId: string | null): Promise<StartResult> {
  if (!supabase) return { ok: false, reason: "error", message: "Messaging isn't available right now." };
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return { ok: false, reason: "sign_in" };
  const { data, error } = await supabase.rpc("start_conversation", {
    first_message: firstMessage, other_user: otherUser, about_listing: listingId,
  });
  if (error) return { ok: false, reason: "error", message: error.message };
  return { ok: true, conversationId: data as string };
}

export const messageListingOwner = (listingId: string, firstMessage: string) => start(firstMessage, null, listingId);
export const messagePerson = (userId: string, firstMessage: string) => start(firstMessage, userId, null);

export async function myConversations(): Promise<ConversationSummary[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc("my_conversations");
  if (error) throw new Error(error.message);
  return (data ?? []) as ConversationSummary[];
}

export async function getMessages(conversationId: string): Promise<Message[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("messages")
    .select("id, conversation_id, sender_id, body, created_at")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true })
    .limit(500);
  if (error) throw new Error(error.message);
  return (data ?? []) as Message[];
}

export async function sendMessage(conversationId: string, body: string): Promise<void> {
  if (!supabase) throw new Error("Messaging isn't available right now.");
  const { error } = await supabase.from("messages").insert({ conversation_id: conversationId, body: body.trim() });
  if (error) throw new Error(error.message);
}

export async function markConversationRead(conversationId: string): Promise<void> {
  if (!supabase) return;
  await supabase.rpc("mark_conversation_read", { conv: conversationId });
}

export async function report(reason: string, target: { userId?: string; listingId?: string }): Promise<void> {
  if (!supabase) throw new Error("Reporting isn't available right now.");
  const { error } = await supabase.from("reports").insert({
    reason: reason.trim(), reported_user: target.userId ?? null, listing_id: target.listingId ?? null,
  });
  if (error) throw new Error(error.message);
}

/** One-tap questions for a listing's owner. */
export const QUICK_QUESTIONS = [
  "Is it still available for my dates?",
  "Are utilities and Wi-Fi included?",
  "Is it furnished?",
  "Can we do a quick video call to see the place?",
  "Who are the other roommates?",
  "How far is it from transit?",
];
