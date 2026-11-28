import { createClient } from "@supabase/supabase-js";

// ============================================================================
// SUPABASE CONFIGURATION
// Uses VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY when set, or the configured
// project URL and public publishable/anon key below.
// IMPORTANT: Always use the public anon/publishable key — NEVER a service_role key.
// ============================================================================
const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL || "https://nnrlgsmmdmvbjknjwgxx.supabase.co";
const SUPABASE_ANON_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY || "sb_publishable_0WGHzPdypuIjZoq5I613dw_EpFm5Lbl";

export const RECORDS_TABLE = "leaderboard";

const hasConfiguredCredentials =
  Boolean(SUPABASE_URL) &&
  Boolean(SUPABASE_ANON_KEY) &&
  SUPABASE_URL.startsWith("http") &&
  !SUPABASE_URL.includes("YOUR_SUPABASE_URL") &&
  !SUPABASE_URL.includes("your-project-ref") &&
  !SUPABASE_ANON_KEY.includes("YOUR_SUPABASE_ANON_KEY") &&
  !SUPABASE_ANON_KEY.includes("your-supabase-anon-key");

export const supabase = hasConfiguredCredentials
  ? createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;

export function isSupabaseConfigured() {
  return Boolean(supabase);
}

export async function saveGameRecord({ nickname, score }) {
  if (!supabase) {
    return { data: null, error: new Error("Supabase is not configured.") };
  }

  return supabase
    .from(RECORDS_TABLE)
    .insert([
      {
        player_name: nickname,
        score
      }
    ]);
}

export async function fetchPlayerLastRecord(nickname) {
  if (!supabase) {
    return { data: null, error: null };
  }

  const { data, error } = await supabase
    .from(RECORDS_TABLE)
    .select("player_name, score")
    .eq("player_name", nickname)
    .order("score", { ascending: false })
    .limit(1);

  return {
    data: Array.isArray(data) && data.length > 0 ? data[0] : null,
    error
  };
}

export async function fetchLeaderboard(limit = 10) {
  if (!supabase) {
    return { data: [], error: null };
  }

  const { data, error } = await supabase
    .from(RECORDS_TABLE)
    .select("player_name, score")
    .order("score", { ascending: false })
    .limit(limit);

  return { data: data || [], error };
}
