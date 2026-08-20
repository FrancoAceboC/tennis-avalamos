import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase-admin';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const supabase = getSupabaseAdmin();
    const [{ data: members, error: memberError }, { data: settings }] = await Promise.all([
      supabase.from('members').select('id,name').eq('active', true).order('name'),
      supabase.from('app_settings').select('group_name,ranking_snapshot').eq('id', 1).maybeSingle(),
    ]);

    if (memberError) throw memberError;

    return NextResponse.json({
      members: members ?? [],
      setupRequired: (members?.length ?? 0) === 0,
      groupName: settings?.group_name ?? 'Tennis Avalamos',
      rankingSnapshot: settings?.ranking_snapshot ?? null,
    });
  } catch (error) {
    return NextResponse.json({ error: 'No se pudo leer el grupo.' }, { status: 500 });
  }
}
