import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();

let client: SupabaseClient | undefined;

export function getSupabaseClient(): SupabaseClient {
  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error('El modo multijugador no está configurado. Define VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY.');
  }
  client ??= createClient(supabaseUrl, supabaseAnonKey, {
    auth: { autoRefreshToken: true, detectSessionInUrl: true, persistSession: true },
    realtime: { params: { eventsPerSecond: 5 } },
  });
  return client;
}

export function getSupabaseUrl(): string {
  if (!supabaseUrl) throw new Error('Falta VITE_SUPABASE_URL.');
  return supabaseUrl;
}
