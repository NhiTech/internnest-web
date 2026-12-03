import { createClient, isAuthRetryableFetchError, type User } from '@supabase/supabase-js';

// Public (client-safe) Supabase config. Env vars override these defaults.
const supabaseUrl =
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://zezqiuhudfbpivylmprv.supabase.co";
const supabaseAnonKey =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "sb_publishable_gZkEZdf_T2b_zTb-1-jt1Q_sJVv9hs2";

export const isSupabaseConfigured =
  typeof supabaseUrl === 'string' &&
  supabaseUrl.trim() !== '' &&
  supabaseUrl !== 'your-project-url-here' &&
  typeof supabaseAnonKey === 'string' &&
  supabaseAnonKey.trim() !== '' &&
  supabaseAnonKey !== 'your-anon-key-here';

export const supabase =
  isSupabaseConfigured && supabaseUrl && supabaseAnonKey
    ? createClient(supabaseUrl, supabaseAnonKey)
    : null;

export type SessionCheck = {
  /** The signed-in user, or null when signed out. When offline, this is the user saved on this device. */
  user: User | null;
  /** True when the auth server couldn't be reached, so `user` comes from this device and data can't load. */
  offline: boolean;
};

/**
 * Who is signed in, telling "signed out" apart from "offline". supabase.auth.getUser() doesn't throw on a network
 * failure: it resolves with no user and an error, which would make an offline, signed-in person look signed out.
 */
export async function checkSession(): Promise<SessionCheck> {
  if (!supabase) return { user: null, offline: false };
  const fromDevice = async () => {
    const { data } = await supabase!.auth.getSession().catch(() => ({ data: { session: null } }));
    return data.session?.user ?? null;
  };
  try {
    const { data, error } = await supabase.auth.getUser();
    if (data.user) return { user: data.user, offline: false };
    if (error && isAuthRetryableFetchError(error)) return { user: await fromDevice(), offline: true };
    return { user: null, offline: false };
  } catch {
    return { user: await fromDevice(), offline: true };
  }
}
