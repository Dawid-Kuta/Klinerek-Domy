import { ApiSqliteBackendAdapter } from './apiAdapter';
import { SupabaseBackendAdapter } from './supabaseAdapter';
import type { BackendClient } from './types';

export * from './types';

let singletonClient: BackendClient | null = null;

export function getBackendClient(): BackendClient {
  if (singletonClient) {
    return singletonClient;
  }

  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
  const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();

  if (supabaseUrl && supabaseAnonKey) {
    singletonClient = new SupabaseBackendAdapter(supabaseUrl, supabaseAnonKey);
  } else {
    singletonClient = new ApiSqliteBackendAdapter();
  }

  return singletonClient;
}
