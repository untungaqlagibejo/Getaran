import { createClient } from "@supabase/supabase-js";

// Support both current Supabase publishable keys and legacy anon keys.
// Cloudflare Pages injects VITE_* values at build time, so a new deployment
// is required after changing these variables in the Pages dashboard.
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseKey =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseKey) {
  console.warn(
    "Supabase belum dikonfigurasi. Atur VITE_SUPABASE_URL dan salah satu dari VITE_SUPABASE_PUBLISHABLE_KEY atau VITE_SUPABASE_ANON_KEY di Cloudflare Pages, lalu deploy ulang."
  );
}

export const supabase =
  supabaseUrl && supabaseKey
    ? createClient(supabaseUrl, supabaseKey)
    : null;
