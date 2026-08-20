import { createClient } from '@supabase/supabase-js';

function getSupabaseConfig() {
  const rawUrl = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const rawKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const url = rawUrl?.trim().replace(/\/+$/, '');
  const key = rawKey?.trim();

  if (!url || !key) {
    throw new Error(
      'Missing Supabase env vars. Configure SUPABASE_URL (or NEXT_PUBLIC_SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY.',
    );
  }

  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') {
      throw new Error('Hosted Supabase URLs must use https.');
    }
  } catch {
    throw new Error('Invalid SUPABASE_URL. Copy the Project URL from Supabase → Connect.');
  }

  return { url, key };
}

export function getSupabaseAdmin() {
  const { url, key } = getSupabaseConfig();
  const isNewSecretKey = key.startsWith('sb_secret_');

  // New-format sb_secret_ keys are API keys, not JWTs. Older supabase-js
  // releases can mirror the API key into Authorization: Bearer, which causes
  // Supabase to try to parse it as a JWT. This fetch wrapper removes only that
  // synthetic Bearer header; the required `apikey` header remains untouched.
  const serverFetch: typeof fetch = async (input, init) => {
    if (!isNewSecretKey) return fetch(input, init);

    const headers = new Headers(init?.headers);
    if (headers.get('authorization') === `Bearer ${key}`) {
      headers.delete('authorization');
    }

    return fetch(input, { ...init, headers });
  };

  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: serverFetch },
  });
}

export function getSupabaseDiagnostics() {
  const { url, key } = getSupabaseConfig();
  return {
    url,
    host: new URL(url).host,
    keyType: key.startsWith('sb_secret_')
      ? 'secret'
      : key.startsWith('sb_publishable_')
        ? 'publishable'
        : key.startsWith('eyJ')
          ? 'legacy-jwt'
          : 'unknown',
  } as const;
}
