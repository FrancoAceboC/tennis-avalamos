import { NextResponse } from 'next/server';
import { flagFor } from '@/lib/flags';
import { getSessionMemberId } from '@/lib/session';
import { getSupabaseAdmin } from '@/lib/supabase-admin';
import type { GroupMemberProgress, PlayerView, VoteValue } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const NO_STORE_HEADERS = {
  'Cache-Control': 'private, no-store, no-cache, max-age=0, must-revalidate',
  Pragma: 'no-cache',
  Expires: '0',
};

type DbMember = { id: string; name: string; finalized_at: string | null };
type DbPlayer = { id: number; tour: 'ATP' | 'WTA'; rank: number; name: string; country_code: string };
type DbVote = { member_id: string; player_id: number; vote: boolean };

const VOTES_PAGE_SIZE = 1000;

async function loadAllVotes(supabase: ReturnType<typeof getSupabaseAdmin>): Promise<DbVote[]> {
  const votes: DbVote[] = [];

  for (let offset = 0; ; offset += VOTES_PAGE_SIZE) {
    const page = await supabase
      .from('votes')
      .select('member_id,player_id,vote')
      .order('member_id')
      .order('player_id')
      .range(offset, offset + VOTES_PAGE_SIZE - 1);

    if (page.error) throw new Error('Database query failed');

    const rows = (page.data ?? []) as DbVote[];
    votes.push(...rows);
    if (rows.length < VOTES_PAGE_SIZE) return votes;
  }
}

export async function GET() {
  try {
    const memberId = await getSessionMemberId();
    if (!memberId) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const supabase = getSupabaseAdmin();
    const [membersRes, playersRes, votes, settingsRes] = await Promise.all([
      supabase.from('members').select('id,name,finalized_at').eq('active', true).order('created_at'),
      supabase.from('players').select('id,tour,rank,name,country_code').order('tour').order('rank'),
      loadAllVotes(supabase),
      supabase.from('app_settings').select('group_name,ranking_snapshot,expected_members').eq('id', 1).maybeSingle(),
    ]);

    if (membersRes.error || playersRes.error) throw new Error('Database query failed');

    const members = (membersRes.data ?? []) as DbMember[];
    const players = (playersRes.data ?? []) as DbPlayer[];
    const totalPlayers = players.length;
    const memberName = new Map(members.map((m) => [m.id, m.name]));

    const countsByMember = new Map<string, number>();
    for (const vote of votes) countsByMember.set(vote.member_id, (countsByMember.get(vote.member_id) ?? 0) + 1);

    const hasCompleteBallot = (member: DbMember) =>
      Boolean(member.finalized_at) &&
      (countsByMember.get(member.id) ?? 0) === totalPlayers;
    const finalizedMembers = members.filter(hasCompleteBallot);
    const expectedMembers = settingsRes.data?.expected_members ?? 9;
    const revealUnlocked = members.length === expectedMembers && finalizedMembers.length === expectedMembers;

    const groupMembers: GroupMemberProgress[] = members.map((member) => ({
      id: member.id,
      name: member.name,
      voted: countsByMember.get(member.id) ?? 0,
      total: totalPlayers,
      finalized: hasCompleteBallot(member),
    }));

    const myVotes = new Map<number, DbVote>();
    const votesByPlayer = new Map<number, DbVote[]>();
    for (const vote of votes) {
      if (vote.member_id === memberId) myVotes.set(vote.player_id, vote);
      if (revealUnlocked) {
        const current = votesByPlayer.get(vote.player_id) ?? [];
        current.push(vote);
        votesByPlayer.set(vote.player_id, current);
      }
    }

    const result: PlayerView[] = players.map((player) => {
      const my = myVotes.get(player.id);
      const playerVotes = revealUnlocked ? (votesByPlayer.get(player.id) ?? []) : [];
      return {
        id: player.id,
        tour: player.tour,
        rank: player.rank,
        name: player.name,
        countryCode: player.country_code,
        flag: flagFor(player.country_code),
        myVote: my ? ((my.vote ? 'avalo' : 'no_avalo') as VoteValue) : null,
        avaloCount: revealUnlocked ? playerVotes.filter((v) => v.vote).length : null,
        noAvaloCount: revealUnlocked ? playerVotes.filter((v) => !v.vote).length : null,
        results: revealUnlocked
          ? playerVotes
              .map((v) => ({
                memberId: v.member_id,
                name: memberName.get(v.member_id) ?? 'Integrante',
                vote: (v.vote ? 'avalo' : 'no_avalo') as VoteValue,
              }))
              .sort((a, b) => a.name.localeCompare(b.name, 'es'))
          : null,
      };
    });

    const me = members.find((m) => m.id === memberId);
    if (!me) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    return NextResponse.json(
      {
        me: { id: me.id, name: me.name, finalized: hasCompleteBallot(me) },
        groupName: settingsRes.data?.group_name ?? 'Avalamos Tennis',
        rankingSnapshot: settingsRes.data?.ranking_snapshot ?? null,
        players: result,
        groupMembers,
        totalPlayers,
        finalizedCount: finalizedMembers.length,
        requiredMembers: expectedMembers,
        revealUnlocked,
      },
      { headers: NO_STORE_HEADERS },
    );
  } catch {
    return NextResponse.json({ error: 'No se pudieron cargar los rankings.' }, { status: 500 });
  }
}
