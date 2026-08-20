import { NextResponse } from 'next/server';
import { getSessionMemberId } from '@/lib/session';
import { getSupabaseAdmin } from '@/lib/supabase-admin';

export async function POST() {
  try {
    const memberId = await getSessionMemberId();
    if (!memberId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.rpc('finalize_ballot', { p_member_id: memberId });
    if (error) {
      const incomplete = error.message?.includes('BALLOT_INCOMPLETE');
      const finalized = error.message?.includes('ALREADY_FINALIZED');
      return NextResponse.json(
        { error: incomplete ? 'Todavía te faltan jugadores por votar.' : finalized ? 'Tu votación ya estaba finalizada.' : 'No se pudo finalizar la votación.' },
        { status: incomplete ? 409 : finalized ? 409 : 500 },
      );
    }

    return NextResponse.json({ ok: true, state: data?.[0] ?? null });
  } catch {
    return NextResponse.json({ error: 'No se pudo finalizar la votación.' }, { status: 500 });
  }
}
