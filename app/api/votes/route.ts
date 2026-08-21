import { NextResponse } from 'next/server';
import { getSessionMemberId } from '@/lib/session';
import { getSupabaseAdmin } from '@/lib/supabase-admin';

export async function POST(request: Request) {
  try {
    const memberId = await getSessionMemberId();
    if (!memberId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await request.json();
    const playerId = Number(body.playerId);
    const vote = body.vote;
    if (!Number.isInteger(playerId) || (vote !== 'avalo' && vote !== 'no_avalo')) {
      return NextResponse.json({ error: 'Voto inválido.' }, { status: 400 });
    }

    const supabase = getSupabaseAdmin();
    let { data, error } = await supabase.rpc('cast_vote', {
      p_member_id: memberId,
      p_player_id: playerId,
      p_vote: vote === 'avalo',
    });

    // Compatibilidad con boletas antiguas que conservaron finalized_at después
    // de cambiar o reiniciar el padrón de jugadores.
    if (error?.message?.includes('BALLOT_FINALIZED')) {
      const [memberVotes, totalPlayers] = await Promise.all([
        supabase.from('votes').select('player_id', { count: 'exact', head: true }).eq('member_id', memberId),
        supabase.from('players').select('id', { count: 'exact', head: true }),
      ]);

      if (
        !memberVotes.error &&
        !totalPlayers.error &&
        memberVotes.count !== totalPlayers.count
      ) {
        const reopened = await supabase
          .from('members')
          .update({ finalized_at: null })
          .eq('id', memberId);

        if (!reopened.error) {
          const retry = await supabase.rpc('cast_vote', {
            p_member_id: memberId,
            p_player_id: playerId,
            p_vote: vote === 'avalo',
          });
          data = retry.data;
          error = retry.error;
        }
      }
    }

    if (error) {
      const finalized = error.message?.includes('BALLOT_FINALIZED');
      return NextResponse.json(
        { error: finalized ? 'Ya finalizaste tu votación y no podés modificarla.' : 'No se pudo guardar el voto.' },
        { status: finalized ? 409 : 500 },
      );
    }

    return NextResponse.json({ ok: true, state: data?.[0] ?? null });
  } catch {
    return NextResponse.json({ error: 'No se pudo guardar el voto.' }, { status: 500 });
  }
}
