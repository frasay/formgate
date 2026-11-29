/**
 * Supabase client for the FormGate Admin Dashboard.
 *
 * Uses ONLY your public Supabase URL and Publishable (anon) key.
 * Actual access to your data is protected by Supabase Auth + Row Level Security
 * (PostgreSQL only returns rows belonging to the currently logged-in user).
 */

import { createClient } from "@supabase/supabase-js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

if (!supabaseUrl || !supabasePublishableKey) {
  throw new Error(
    "Missing VITE_SUPABASE_URL or VITE_SUPABASE_PUBLISHABLE_KEY. " +
      "Copy dashboard/.env.example to dashboard/.env.local and fill in your values."
  );
}

export const supabase = createClient(supabaseUrl, supabasePublishableKey);
