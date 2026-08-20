import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import { hashPin } from '@/lib/pins';

function setupDbError(message: string, code?: string) {
  console.error('[setup]', code ? `${code}: ${message}` : message);

  const normalized = message.toLowerCase();

  // PostgreSQL can return 42P01, while PostgREST commonly reports PGRST205
  // when a table is missing from the API schema cache.
  if (
    code === '42P01' ||
    code === 'PGRST205' ||
    normalized.includes('could not find the table') ||
    normalized.includes('schema cache')
  ) {
    return NextResponse.json(
      {
        error: 'Supabase está conectado, pero faltan las tablas. Ejecutá primero supabase/schema.sql y después supabase/seed.sql completos en Supabase → SQL Editor.',
        diagnosticCode: code ?? 'TABLE_NOT_FOUND',
      },
      { status: 503 },
    );
  }

  if (
    code === 'PGRST301' ||
    code === '42501' ||
    normalized.includes('invalid api key') ||
    normalized.includes('invalid jwt') ||
    normalized.includes('jwt')
  ) {
    return NextResponse.json(
      {
        error: 'Supabase responde, pero la key no tiene permisos de servidor. Usá la Secret key (sb_secret_...) o la service_role key del proyecto; no uses anon/publishable.',
        diagnosticCode: code ?? 'INVALID_SERVER_KEY',
      },
      { status: 503 },
    );
  }

  return NextResponse.json(
    {
      error: 'Supabase respondió con un error. Revisá la terminal donde corre npm run dev: ahí vas a ver el código exacto bajo [setup].',
      diagnosticCode: code ?? 'SUPABASE_ERROR',
    },
    { status: 503 },
  );
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const setupSecret = String(body.setupSecret ?? '');
    const groupName = String(body.groupName ?? '').trim();
    const members = Array.isArray(body.members) ? body.members : [];

    if (!process.env.SETUP_SECRET || setupSecret !== process.env.SETUP_SECRET) {
      return NextResponse.json({ error: 'Código de configuración incorrecto.' }, { status: 401 });
    }
    if (!groupName || members.length !== 9) {
      return NextResponse.json({ error: 'Ingresá el nombre del grupo y exactamente 9 integrantes.' }, { status: 400 });
    }

    const normalized = members.map((member: { name?: unknown; pin?: unknown }) => ({
      name: String(member.name ?? '').trim(),
      pin: String(member.pin ?? '').trim(),
    }));

    if (normalized.some((m: { name: string; pin: string }) => !m.name || !/^\d{4,8}$/.test(m.pin))) {
      return NextResponse.json({ error: 'Todos necesitan nombre y un PIN numérico de 4 a 8 dígitos.' }, { status: 400 });
    }

    const uniqueNames = new Set(normalized.map((m: { name: string }) => m.name.toLocaleLowerCase('es')));
    if (uniqueNames.size !== 9) {
      return NextResponse.json({ error: 'Los 9 nombres deben ser distintos.' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();

    const { count, error: countError } = await supabase
      .from('members')
      .select('id', { count: 'exact', head: true });

    if (countError) return setupDbError(countError.message, countError.code);

    if ((count ?? 0) > 0) {
      return NextResponse.json({ error: 'El grupo ya fue configurado.' }, { status: 409 });
    }

    // Save settings first. If member creation later fails, a retry is still possible
    // because the setup lock is based on the members table, not app_settings.
    const { error: settingsError } = await supabase.from('app_settings').upsert({
      id: 1,
      group_name: groupName,
      expected_members: 9,
      ranking_snapshot: '2026-08-20',
    });
    if (settingsError) return setupDbError(settingsError.message, settingsError.code);

    const rows = normalized.map((member: { name: string; pin: string }) => ({
      name: member.name,
      pin_hash: hashPin(member.pin),
      active: true,
    }));

    const { error: membersError } = await supabase.from('members').insert(rows);
    if (membersError) return setupDbError(membersError.message, membersError.code);

    return NextResponse.json({ ok: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown setup error';
    console.error('[setup]', message);

    if (message.includes('Missing Supabase env vars')) {
      return NextResponse.json(
        { error: 'Faltan variables de Supabase. Configurá SUPABASE_URL (o NEXT_PUBLIC_SUPABASE_URL) y SUPABASE_SERVICE_ROLE_KEY.' },
        { status: 503 },
      );
    }

    return NextResponse.json({ error: 'No se pudo configurar el grupo.' }, { status: 500 });
  }
}
