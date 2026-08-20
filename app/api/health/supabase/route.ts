import { NextResponse } from 'next/server';
import { getSupabaseAdmin, getSupabaseDiagnostics } from '@/lib/supabase-admin';

export const dynamic = 'force-dynamic';

type AnyError = {
  code?: unknown;
  message?: unknown;
  details?: unknown;
  hint?: unknown;
  status?: unknown;
  name?: unknown;
};

function safeError(error: unknown) {
  const value = (error ?? {}) as AnyError;
  return {
    name: typeof value.name === 'string' ? value.name : undefined,
    code: typeof value.code === 'string' ? value.code : undefined,
    message: typeof value.message === 'string' ? value.message : String(error ?? ''),
    details: typeof value.details === 'string' ? value.details : undefined,
    hint: typeof value.hint === 'string' ? value.hint : undefined,
    status: typeof value.status === 'number' ? value.status : undefined,
  };
}

export async function GET() {
  const hasUrl = Boolean(process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL);
  const hasKey = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);

  if (!hasUrl || !hasKey) {
    return NextResponse.json({
      ok: false,
      env: { hasUrl, hasServerKey: hasKey },
      error: 'Faltan variables de entorno de Supabase.',
    }, { status: 503 });
  }

  try {
    const diagnostic = getSupabaseDiagnostics();
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY!.trim();

    // Probe the REST gateway directly first. This separates DNS/TLS/key issues
    // from PostgREST/table issues and never returns the secret itself.
    let restProbe: Record<string, unknown>;
    try {
      const probeResponse = await fetch(`${diagnostic.url}/rest/v1/`, {
        method: 'GET',
        headers: { apikey: key },
        cache: 'no-store',
      });
      const body = await probeResponse.text();
      restProbe = {
        reachable: true,
        status: probeResponse.status,
        ok: probeResponse.ok,
        bodyPreview: body.slice(0, 180),
      };
    } catch (error) {
      const err = error as Error & { cause?: unknown };
      restProbe = {
        reachable: false,
        error: err.message || String(error),
        cause: err.cause ? String(err.cause) : undefined,
      };
    }

    const supabase = getSupabaseAdmin();
    const { count, error } = await supabase
      .from('members')
      .select('id', { count: 'exact', head: true });

    if (error) {
      return NextResponse.json({
        ok: false,
        env: { hasUrl: true, hasServerKey: true },
        connection: { host: diagnostic.host, keyType: diagnostic.keyType },
        restProbe,
        supabase: safeError(error),
      }, { status: 503 });
    }

    return NextResponse.json({
      ok: true,
      env: { hasUrl: true, hasServerKey: true },
      connection: { host: diagnostic.host, keyType: diagnostic.keyType },
      restProbe,
      supabase: { membersTable: true, memberCount: count ?? 0 },
    });
  } catch (error) {
    return NextResponse.json({
      ok: false,
      env: { hasUrl: true, hasServerKey: true },
      error: safeError(error),
    }, { status: 503 });
  }
}
