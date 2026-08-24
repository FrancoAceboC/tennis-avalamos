'use client';

import type { GroupMemberProgress, PlayerView, Tour } from '@/lib/types';
import { localPlayerImage } from '@/lib/player-images.generated';

const ROWS_PER_PAGE = 20;

function memberCode(name: string) {
  const firstName = name.trim().split(/\s+/)[0] ?? '';
  return firstName.slice(0, 3).toUpperCase();
}

function imageFor(player: PlayerView) {
  return localPlayerImage(player.tour, player.rank);
}

function chunks<T>(items: T[], size: number) {
  const result: T[][] = [];
  for (let index = 0; index < items.length; index += size) result.push(items.slice(index, index + size));
  return result;
}

export default function ResultsExportSheet({
  tour,
  players,
  members,
  snapshot,
}: {
  tour: Tour;
  players: PlayerView[];
  members: GroupMemberProgress[];
  snapshot: string | null;
}) {
  const ordered = players.filter((player) => player.tour === tour).sort((a, b) => a.rank - b.rank);
  const pages = chunks(ordered, ROWS_PER_PAGE);
  const totalVotes = ordered.reduce((sum, player) => sum + (player.avaloCount ?? 0) + (player.noAvaloCount ?? 0), 0);
  const mostApproved = [...ordered].sort((a, b) => (b.avaloCount ?? 0) - (a.avaloCount ?? 0) || a.rank - b.rank)[0];
  const mostRejected = [...ordered].sort((a, b) => (b.noAvaloCount ?? 0) - (a.noAvaloCount ?? 0) || a.rank - b.rank)[0];
  const mostDivided = [...ordered].sort((a, b) => Math.abs((a.avaloCount ?? 0) - (a.noAvaloCount ?? 0)) - Math.abs((b.avaloCount ?? 0) - (b.noAvaloCount ?? 0)) || a.rank - b.rank)[0];

  return (
    <div className="results-export-root" aria-hidden="true">
      {pages.map((pagePlayers, pageIndex) => (
        <section className="export-report-page" data-export-page key={`${tour}-${pageIndex}`}>
          <header className="export-report-header">
            <div>
              <div className="export-brand"><span>🎾</span><strong>AVALAMOS</strong><small>TENNIS</small></div>
              <div className="export-title"><strong>RESULTADOS {tour}</strong><span>TOP 100 · VOTACIÓN FINAL</span></div>
            </div>
            <div className="export-meta"><strong>9 / 9</strong><span>integrantes finalizaron</span><small>{snapshot ? `Ranking ${snapshot}` : 'Ranking del grupo'}</small></div>
          </header>

          <div className="export-summary">
            <div><span>VOTOS REGISTRADOS</span><strong>{totalVotes}</strong></div>
            <div><span>MÁS AVALADO</span><strong>{mostApproved?.name ?? '—'}</strong><small>{mostApproved?.avaloCount ?? 0}/9</small></div>
            <div><span>MÁS DIVIDIDO</span><strong>{mostDivided?.name ?? '—'}</strong><small>{mostDivided?.avaloCount ?? 0}-{mostDivided?.noAvaloCount ?? 0}</small></div>
            <div><span>MÁS RECHAZADO</span><strong>{mostRejected?.name ?? '—'}</strong><small>{mostRejected?.noAvaloCount ?? 0}/9 no</small></div>
          </div>

          <div className="export-table">
            <div className="export-table-head">
              <span>#</span><span>JUGADOR</span>
              {members.map((member) => <span title={member.name} key={member.id}>{memberCode(member.name)}</span>)}
              <span>TOTAL</span><span>VEREDICTO</span>
            </div>
            {pagePlayers.map((player) => {
              const votes = new Map((player.results ?? []).map((result) => [result.memberId, result.vote]));
              const yes = player.avaloCount ?? 0;
              const no = player.noAvaloCount ?? 0;
              return (
                <div className="export-table-row" key={player.id}>
                  <span className="export-rank">{player.rank}</span>
                  <span className="export-player-cell"><img src={imageFor(player)} alt="" /><b>{player.flag}</b><span><strong>{player.name}</strong><small>{player.countryCode}</small></span></span>
                  {members.map((member) => {
                    const avalo = votes.get(member.id) === 'avalo';
                    return <span className={avalo ? 'export-vote yes' : 'export-vote no'} key={member.id}>{avalo ? 'SI' : 'NO'}</span>;
                  })}
                  <span className="export-total"><b>{yes} SI</b><small>{no} NO</small></span>
                  <span className={yes > no ? 'export-verdict approved' : 'export-verdict rejected'}>{yes > no ? 'AVALADO' : 'NO AVALADO'}</span>
                </div>
              );
            })}
          </div>

          <footer className="export-footer">
            <div className="export-member-legend">{members.map((member) => <span key={member.id}><b>{memberCode(member.name)}</b>{member.name}</span>)}</div>
            <div>Página {pageIndex + 1} de {pages.length} · Avalamos Tennis</div>
          </footer>
        </section>
      ))}
    </div>
  );
}
