"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { useRouter } from "next/navigation";
import type {
  GroupMemberProgress,
  PlayerView,
  Tour,
  VoteValue,
} from "@/lib/types";
import { localPlayerImage } from "@/lib/player-images.generated";
import ResultsExportSheet from "@/components/ResultsExportSheet";
import { downloadResultsCsv, exportResultsVisual } from "@/lib/results-export";

type Payload = {
  me: { id: string; name: string; finalized: boolean };
  groupName: string;
  rankingSnapshot: string | null;
  players: PlayerView[];
  groupMembers: GroupMemberProgress[];
  totalPlayers: number;
  finalizedCount: number;
  requiredMembers: number;
  revealUnlocked: boolean;
};

type Tab = "inicio" | "votar" | "grupo" | "resultados";
type VoteFilter = "todos" | "pendientes" | "votados";
type ResultsOrder = "ranking" | "avalos";

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

function playerArt(player: PlayerView) {
  return localPlayerImage(player.tour, player.rank);
}

function formatSnapshot(value: string | null) {
  if (!value) return "";
  const [y, m, d] = value.split("-").map(Number);
  return new Intl.DateTimeFormat("es-AR", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(y, m - 1, d));
}

export default function RankingsClient() {
  const router = useRouter();
  const [data, setData] = useState<Payload | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>("inicio");
  const [tour, setTour] = useState<Tour>("ATP");
  const [filter, setFilter] = useState<VoteFilter>("todos");
  const [resultsTour, setResultsTour] = useState<Tour>("ATP");
  const [resultsOrder, setResultsOrder] = useState<ResultsOrder>("ranking");
  const [exporting, setExporting] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<number | null>(null);
  const [finalizing, setFinalizing] = useState(false);
  const [toast, setToast] = useState("");
  const [error, setError] = useState("");
  const loadSequenceRef = useRef(0);
  const mutationVersionRef = useRef(0);
  const voteInFlightRef = useRef(false);
  const confirmedVotesRef = useRef(new Map<number, VoteValue>());

  const load = useCallback(
    async (quiet = false) => {
      if (quiet && voteInFlightRef.current) return;

      const requestId = ++loadSequenceRef.current;
      const mutationVersion = mutationVersionRef.current;
      const isCurrentRequest = () =>
        requestId === loadSequenceRef.current &&
        mutationVersion === mutationVersionRef.current;

      if (!quiet) setLoading(true);
      try {
        const response = await fetch("/api/players", { cache: "no-store" });
        if (response.status === 401) {
          router.push("/login");
          return;
        }
        const payload = await response.json();
        if (!response.ok)
          throw new Error(payload.error ?? "No se pudo cargar.");
        if (!isCurrentRequest()) return;

        const confirmedVotes = confirmedVotesRef.current;
        const players = (payload.players as PlayerView[]).map((player) => {
          const confirmedVote = confirmedVotes.get(player.id);
          if (!confirmedVote) return player;
          if (player.myVote === confirmedVote) {
            confirmedVotes.delete(player.id);
            return player;
          }
          return { ...player, myVote: confirmedVote };
        });
        const myVoteCount = players.filter((player) => player.myVote).length;

        setData({
          ...payload,
          players,
          groupMembers: (payload.groupMembers as GroupMemberProgress[]).map(
            (member) =>
              member.id === payload.me.id
                ? { ...member, voted: myVoteCount }
                : member,
          ),
        });
        setError("");
      } catch (e) {
        if (!isCurrentRequest()) return;
        setError(e instanceof Error ? e.message : "No se pudo cargar.");
      } finally {
        if (!quiet && requestId === loadSequenceRef.current) setLoading(false);
      }
    },
    [router],
  );

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (activeTab === "votar") return;
    const timer = window.setInterval(() => load(true), 15000);
    return () => window.clearInterval(timer);
  }, [activeTab, load]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 1800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const metrics = useMemo(() => {
    if (!data) return { total: 0, atp: 0, wta: 0, pct: 0 };
    const voted = data.players.filter((p) => p.myVote);
    const atp = voted.filter((p) => p.tour === "ATP").length;
    const wta = voted.filter((p) => p.tour === "WTA").length;
    return {
      total: voted.length,
      atp,
      wta,
      pct: data.totalPlayers
        ? Math.round((voted.length / data.totalPlayers) * 100)
        : 0,
    };
  }, [data]);

  const pendingPlayers = useMemo(
    () => data?.players.filter((p) => !p.myVote) ?? [],
    [data],
  );
  const currentPlayer = pendingPlayers[0] ?? data?.players[0] ?? null;

  useEffect(() => {
    pendingPlayers.slice(0, 3).forEach((player) => {
      const image = new window.Image();
      image.src = playerArt(player);
    });
  }, [pendingPlayers]);

  const visiblePlayers = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLocaleLowerCase("es");
    return data.players.filter((player) => {
      if (player.tour !== tour) return false;
      if (
        q &&
        !player.name.toLocaleLowerCase("es").includes(q) &&
        !String(player.rank).includes(q)
      )
        return false;
      if (filter === "pendientes" && player.myVote) return false;
      if (filter === "votados" && !player.myVote) return false;
      return true;
    });
  }, [data, tour, filter, search]);

  const rankedResults = useMemo(() => {
    if (!data?.revealUnlocked) return [];
    return data.players
      .filter((player) => player.tour === resultsTour)
      .sort((a, b) =>
        resultsOrder === "ranking"
          ? a.rank - b.rank
          : (b.avaloCount ?? 0) - (a.avaloCount ?? 0) || a.rank - b.rank,
      );
  }, [data, resultsOrder, resultsTour]);

  async function exportResults(
    tourToExport: Tour,
    format: "pdf" | "png" | "csv",
  ) {
    if (!data?.revealUnlocked || exporting) return;
    const key = `${tourToExport}-${format}`;
    setExporting(key);
    setError("");
    try {
      if (format === "csv") {
        downloadResultsCsv({
          tour: tourToExport,
          players: data.players,
          members: data.groupMembers,
          snapshot: data.rankingSnapshot,
        });
      } else {
        const root = document.getElementById(
          `results-export-${tourToExport.toLowerCase()}`,
        );
        if (!root) throw new Error("No se encontró el reporte para exportar.");
        await exportResultsVisual({
          format,
          tour: tourToExport,
          root,
          snapshot: data.rankingSnapshot,
        });
      }
      setToast(`⬇️ ${tourToExport} exportado en ${format.toUpperCase()}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo exportar.");
    } finally {
      setExporting(null);
    }
  }

  async function vote(playerId: number, value: VoteValue) {
    if (!data || data.me.finalized || voteInFlightRef.current) return;

    voteInFlightRef.current = true;
    mutationVersionRef.current += 1;
    setSavingId(playerId);
    setError("");

    const previous = data;
    const hadConfirmedVote = confirmedVotesRef.current.has(playerId);
    const previousConfirmedVote = confirmedVotesRef.current.get(playerId);
    confirmedVotesRef.current.set(playerId, value);
    const wasPending = !data.players.find((p) => p.id === playerId)?.myVote;
    setData({
      ...data,
      players: data.players.map((p) =>
        p.id === playerId ? { ...p, myVote: value } : p,
      ),
      groupMembers: data.groupMembers.map((member) =>
        member.id === data.me.id && wasPending
          ? { ...member, voted: Math.min(member.total, member.voted + 1) }
          : member,
      ),
    });

    try {
      const response = await fetch("/api/votes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerId, vote: value }),
      });
      const payload = await response.json();
      if (!response.ok)
        throw new Error(payload.error ?? "No se pudo guardar el voto.");
      setToast(
        value === "avalo" ? "✅ Avalo guardado" : "❌ No avalo guardado",
      );

      const savedCount = Number(payload.state?.member_vote_count);
      if (Number.isInteger(savedCount)) {
        setData((current) =>
          current
            ? {
                ...current,
                groupMembers: current.groupMembers.map((member) =>
                  member.id === current.me.id
                    ? { ...member, voted: savedCount }
                    : member,
                ),
              }
            : current,
        );
      }
    } catch (e) {
      if (hadConfirmedVote && previousConfirmedVote) {
        confirmedVotesRef.current.set(playerId, previousConfirmedVote);
      } else {
        confirmedVotesRef.current.delete(playerId);
      }
      setData(previous);
      setError(e instanceof Error ? e.message : "No se pudo guardar el voto.");
    } finally {
      mutationVersionRef.current += 1;
      voteInFlightRef.current = false;
      setSavingId(null);
    }
  }

  async function finalizeBallot() {
    if (
      !data ||
      metrics.total !== data.totalPlayers ||
      data.me.finalized ||
      voteInFlightRef.current ||
      savingId !== null
    )
      return;
    setFinalizing(true);
    setError("");
    try {
      const response = await fetch("/api/finalize", { method: "POST" });
      const payload = await response.json();
      if (!response.ok)
        throw new Error(payload.error ?? "No se pudo finalizar.");
      setToast("🏁 Votación finalizada");
      await load(true);
      setActiveTab("inicio");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo finalizar.");
    } finally {
      setFinalizing(false);
    }
  }

  function goVote() {
    setActiveTab("votar");
    window.setTimeout(
      () =>
        document
          .getElementById("quick-vote")
          ?.scrollIntoView({ behavior: "smooth", block: "start" }),
      50,
    );
  }

  if (loading && !data) {
    return (
      <main className="premium-shell loading-shell">
        <div className="premium-logo">
          <span>🎾</span>
          <strong>AVALAMOS</strong>
          <small>TENNIS</small>
        </div>
        <div className="premium-loader">
          <span className="spinner" /> Preparando la cancha…
        </div>
      </main>
    );
  }

  if (!data) {
    return (
      <main className="premium-shell loading-shell">
        <div className="error">
          {error || "No se pudieron cargar los datos."}
        </div>
        <button className="lime-btn" onClick={() => load()}>
          Reintentar
        </button>
      </main>
    );
  }

  const groupPct = Math.round(
    (data.finalizedCount / Math.max(1, data.requiredMembers)) * 100,
  );
  const remainingVotes = Math.max(0, data.totalPlayers - metrics.total);
  const savingLastVote =
    savingId !== null && metrics.total === data.totalPlayers;
  const canFinalize =
    metrics.total === data.totalPlayers &&
    !data.me.finalized &&
    !savingLastVote;

  return (
    <div className="premium-app-wrap">
      <main className="premium-shell">
        <header className="mobile-header clean-header">
          <button
            className="premium-logo logo-button"
            onClick={() => setActiveTab("inicio")}
            aria-label="Ir al inicio"
          >
            <span>🎾</span>
            <strong>AVALAMOS</strong>
            <small>TENNIS</small>
          </button>
        </header>

        {toast && <div className="toast">{toast}</div>}
        {error && <div className="error premium-error">{error}</div>}

        {activeTab === "inicio" && (
          <div className="screen-enter">
            <section className="hero-premium">
              <img
                src="/assets/hero-players.jpg"
                alt="Collage estilizado de tenistas"
              />
              <div className="hero-fade" />
              <div className="hero-copy">
                <span className="season-pill">● TEMPORADA 2026</span>
                <h1>
                  Votamos. Jugamos.
                  <br />
                  <em>Definimos nuestro ranking.</em>
                </h1>
                <p>9 amigos · 200 jugadores · 1 resultado final.</p>
              </div>
            </section>

            <section className="glass-card locked-card">
              <div className="lock-medallion">🔒</div>
              <div className="grow">
                <span className="eyebrow">
                  RESULTADOS {data.revealUnlocked ? "DESBLOQUEADOS" : "OCULTOS"}
                </span>
                <p>
                  {data.revealUnlocked
                    ? "Los 9 integrantes finalizaron. Ya podés ver todo."
                    : "Se revelarán cuando los 9 integrantes finalicen su votación."}
                </p>
              </div>
              <div className="group-total">
                <strong>
                  {data.finalizedCount} / {data.requiredMembers}
                </strong>
                <span>finalizaron</span>
              </div>
              <div className="full-progress">
                <i style={{ width: `${groupPct}%` }} />
              </div>
            </section>

            <section className="glass-card progress-card">
              <div className="section-title-row">
                <span className="eyebrow">TU VOTACIÓN</span>
                {data.me.finalized && (
                  <span className="done-pill">✓ FINALIZADA</span>
                )}
              </div>
              <div className="progress-grid">
                <div
                  className="ring-wrap"
                  style={
                    { "--pct": `${metrics.pct * 3.6}deg` } as CSSProperties
                  }
                >
                  <div className="ring">
                    <div>
                      <strong>{metrics.total}</strong>
                      <span>de {data.totalPlayers}</span>
                    </div>
                  </div>
                  <div className="percent">
                    <strong>{metrics.pct}%</strong>
                    <span>completado</span>
                  </div>
                </div>
                <div className="tour-progress">
                  <div>
                    <div className="tour-row">
                      <strong className="atp">ATP</strong>
                      <span>{metrics.atp} / 100</span>
                    </div>
                    <div className="mini-track">
                      <i
                        className="atp-bar"
                        style={{ width: `${metrics.atp}%` }}
                      />
                    </div>
                  </div>
                  <div>
                    <div className="tour-row">
                      <strong className="wta">WTA</strong>
                      <span>{metrics.wta} / 100</span>
                    </div>
                    <div className="mini-track">
                      <i
                        className="wta-bar"
                        style={{ width: `${metrics.wta}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>
              {!data.me.finalized && (
                <button className="lime-btn big-action" onClick={goVote}>
                  {metrics.total === data.totalPlayers
                    ? "Revisar y finalizar"
                    : "Continuar votando"}{" "}
                  <span>→</span>
                </button>
              )}
              {canFinalize && (
                <button
                  className="finalize-btn"
                  disabled={finalizing}
                  onClick={finalizeBallot}
                >
                  {finalizing ? "Finalizando…" : "🏁 Finalizar mis 200 votos"}
                </button>
              )}
            </section>

            {currentPlayer && !data.me.finalized && (
              <QuickVote
                player={currentPlayer}
                index={metrics.total + 1}
                total={data.totalPlayers}
                saving={savingId !== null}
                onVote={vote}
              />
            )}

            <GroupStrip
              members={data.groupMembers}
              onOpen={() => setActiveTab("grupo")}
            />

            <RevealCard data={data} onOpen={() => setActiveTab("resultados")} />
          </div>
        )}

        {activeTab === "votar" && (
          <div className="screen-enter vote-screen">
            <section className="screen-heading">
              <span className="eyebrow">MI VOTACIÓN</span>
              <h1>
                {data.me.finalized
                  ? "Votación finalizada"
                  : "Elegí sin mirar a los demás."}
              </h1>
              <p>
                {data.me.finalized
                  ? `${metrics.total}/${data.totalPlayers} votos confirmados.`
                  : remainingVotes > 0
                    ? `${metrics.total}/${data.totalPlayers} completados · faltan ${remainingVotes} para poder finalizar.`
                    : savingLastVote
                      ? `${metrics.total}/${data.totalPlayers} completados · guardando el último voto…`
                      : `${metrics.total}/${data.totalPlayers} completados · ya podés revisar y finalizar.`}
              </p>
            </section>

            {!data.me.finalized && currentPlayer && (
              <QuickVote
                player={currentPlayer}
                index={metrics.total + 1}
                total={data.totalPlayers}
                saving={savingId !== null}
                onVote={vote}
              />
            )}

            {!data.me.finalized && (
              <section className="finish-dock glass-card">
                <strong>
                  {savingLastVote
                    ? "Guardando el último voto…"
                    : canFinalize
                    ? `${data.totalPlayers}/${data.totalPlayers} ✓`
                    : `${metrics.total}/${data.totalPlayers} · Faltan ${remainingVotes}`}
                </strong>
                <p>
                  {savingLastVote
                    ? "Esperá un instante antes de finalizar la votación."
                    : canFinalize
                    ? "Revisá lo que quieras. Cuando finalices, tu boleta queda bloqueada."
                    : "Completá todos los jugadores para habilitar la finalización. Podés modificar cualquier voto mientras tanto."}
                </p>
                <button
                  className="lime-btn"
                  disabled={!canFinalize || finalizing || savingId !== null}
                  onClick={finalizeBallot}
                >
                  {finalizing
                    ? "Finalizando…"
                    : savingLastVote
                      ? "Guardando último voto…"
                    : canFinalize
                      ? "Finalizar votación"
                      : `Faltan ${remainingVotes} votos para finalizar`}
                </button>
              </section>
            )}

            <section className="glass-card list-controls">
              <div className="tour-tabs">
                {(["ATP", "WTA"] as Tour[]).map((item) => (
                  <button
                    key={item}
                    className={tour === item ? "active" : ""}
                    onClick={() => setTour(item)}
                  >
                    {item}
                  </button>
                ))}
              </div>
              <input
                className="premium-input"
                value={search}
                onChange={(e: { target: { value: string } }) =>
                  setSearch(e.target.value)
                }
                placeholder="Buscar jugador o ranking…"
              />
              <div className="filter-chips">
                {(["todos", "pendientes", "votados"] as VoteFilter[]).map(
                  (item) => (
                    <button
                      key={item}
                      className={filter === item ? "active" : ""}
                      onClick={() => setFilter(item)}
                    >
                      {item === "todos"
                        ? "Todos"
                        : item === "pendientes"
                          ? "Pendientes"
                          : "Votados"}
                    </button>
                  ),
                )}
              </div>
            </section>

            <section className="premium-player-list">
              {visiblePlayers.map((player) => (
                <article className="compact-player" key={player.id}>
                  <div className="compact-left">
                    <span className="rank-box">{player.rank}</span>
                    <img
                      className="compact-photo"
                      src={playerArt(player)}
                      alt={`Foto de ${player.name}`}
                      loading="lazy"
                    />
                    <span className="flag-big">{player.flag}</span>
                    <div>
                      <strong>{player.name}</strong>
                      <small>
                        {player.tour} · #{player.rank}
                      </small>
                    </div>
                  </div>
                  <div className="compact-votes">
                    <button
                      disabled={data.me.finalized || savingId !== null}
                      className={
                        player.myVote === "avalo" ? "yes selected" : "yes"
                      }
                      onClick={() => vote(player.id, "avalo")}
                      aria-label={`Avalo a ${player.name}`}
                    >
                      ✓
                    </button>
                    <button
                      disabled={data.me.finalized || savingId !== null}
                      className={
                        player.myVote === "no_avalo" ? "no selected" : "no"
                      }
                      onClick={() => vote(player.id, "no_avalo")}
                      aria-label={`No avalo a ${player.name}`}
                    >
                      ×
                    </button>
                  </div>
                </article>
              ))}
            </section>
          </div>
        )}

        {activeTab === "grupo" && (
          <div className="screen-enter">
            <section className="screen-heading">
              <span className="eyebrow">ESTADO DEL GRUPO</span>
              <h1>La revelación espera a los 9.</h1>
              <p>
                Solo mostramos progreso. Ningún voto individual se filtra antes
                del final.
              </p>
            </section>
            <section className="member-detail-grid">
              {data.groupMembers.map((member) => {
                const pct = Math.round(
                  (member.voted / Math.max(1, member.total)) * 100,
                );
                const hasCompleted =
                  member.finalized && member.voted === member.total;
                return (
                  <article className="glass-card member-detail" key={member.id}>
                    <div
                      className="member-ring"
                      style={
                        { "--member-pct": `${pct * 3.6}deg` } as CSSProperties
                      }
                    >
                      <span>{initials(member.name)}</span>
                    </div>
                    <div className="grow">
                      <strong>
                        {member.name}
                        {member.id === data.me.id ? " · Vos" : ""}
                      </strong>
                      <div className="member-track">
                        <i style={{ width: `${pct}%` }} />
                      </div>
                      <small>
                        {hasCompleted
                          ? `✓ Finalizó · ${member.voted}/${member.total}`
                          : `${member.voted}/${member.total} · ${pct}%`}
                      </small>
                    </div>
                  </article>
                );
              })}
            </section>
          </div>
        )}

        {activeTab === "resultados" && (
          <div className="screen-enter">
            <section className="screen-heading">
              <span className="eyebrow">RESULTADOS</span>
              <h1>
                {data.revealUnlocked
                  ? "La gran revelación."
                  : "Todavía bajo llave."}
              </h1>
              <p>
                {data.revealUnlocked
                  ? "Los 1.800 votos ya están disponibles."
                  : `Faltan ${data.requiredMembers - data.finalizedCount} integrantes para desbloquear todo.`}
              </p>
            </section>
            {!data.revealUnlocked ? (
              <RevealCard data={data} />
            ) : (
              <>
                <section className="glass-card results-toolbar">
                  <div className="results-tour-tabs">
                    {(["ATP", "WTA"] as Tour[]).map((item) => (
                      <button
                        key={item}
                        className={resultsTour === item ? "active" : ""}
                        onClick={() => setResultsTour(item)}
                      >
                        {item}
                      </button>
                    ))}
                  </div>
                  <div className="results-order-tabs" aria-label="Ordenar resultados">
                    <button
                      className={resultsOrder === "ranking" ? "active" : ""}
                      aria-pressed={resultsOrder === "ranking"}
                      onClick={() => setResultsOrder("ranking")}
                    >
                      Ranking
                    </button>
                    <button
                      className={resultsOrder === "avalos" ? "active" : ""}
                      aria-pressed={resultsOrder === "avalos"}
                      onClick={() => setResultsOrder("avalos")}
                    >
                      Más avalados
                    </button>
                  </div>
                  <div className="export-heading">
                    <div>
                      <span className="eyebrow">EXPORTAR {resultsTour}</span>
                      <p>100 jugadores · los 9 votos de cada uno</p>
                    </div>
                    <span className="export-count">900 votos</span>
                  </div>
                  <div className="export-actions">
                    <button
                      disabled={Boolean(exporting)}
                      onClick={() => exportResults(resultsTour, "pdf")}
                    >
                      {exporting === `${resultsTour}-pdf`
                        ? "Generando…"
                        : "📄 PDF"}
                    </button>
                    <button
                      disabled={Boolean(exporting)}
                      onClick={() => exportResults(resultsTour, "png")}
                    >
                      {exporting === `${resultsTour}-png`
                        ? "Generando…"
                        : "🖼️ PNG"}
                    </button>
                    <button
                      disabled={Boolean(exporting)}
                      onClick={() => exportResults(resultsTour, "csv")}
                    >
                      {exporting === `${resultsTour}-csv`
                        ? "Generando…"
                        : "▦ CSV"}
                    </button>
                  </div>
                </section>
                <section className="result-ranking">
                  {rankedResults.map((player, index) => {
                    const pct = Math.round(
                      ((player.avaloCount ?? 0) / data.requiredMembers) * 100,
                    );
                    return (
                      <details
                        className="result-player glass-card"
                        key={player.id}
                      >
                        <summary>
                          <span className="result-pos">{index + 1}</span>
                          <img
                            className="result-photo"
                            src={playerArt(player)}
                            alt={`Foto de ${player.name}`}
                            loading="lazy"
                          />
                          <span className="flag-big">{player.flag}</span>
                          <div className="grow">
                            <strong>{player.name}</strong>
                            <small>
                              {player.tour} #{player.rank}
                            </small>
                          </div>
                          <div className="result-score">
                            <strong>{player.avaloCount}/9</strong>
                            <span>{pct}%</span>
                          </div>
                        </summary>
                        <div className="result-voters">
                          {player.results?.map((result) => (
                            <div key={result.memberId}>
                              <span>{result.name}</span>
                              <strong>
                                {result.vote === "avalo"
                                  ? "✅ Avalo"
                                  : "❌ No avalo"}
                              </strong>
                            </div>
                          ))}
                        </div>
                      </details>
                    );
                  })}
                </section>
                <div id="results-export-atp">
                  <ResultsExportSheet
                    tour="ATP"
                    players={data.players}
                    members={data.groupMembers}
                    snapshot={data.rankingSnapshot}
                  />
                </div>
                <div id="results-export-wta">
                  <ResultsExportSheet
                    tour="WTA"
                    players={data.players}
                    members={data.groupMembers}
                    snapshot={data.rankingSnapshot}
                  />
                </div>
              </>
            )}
          </div>
        )}

        <nav className="bottom-nav" aria-label="Navegación principal">
          <NavButton
            active={activeTab === "inicio"}
            icon="⌂"
            label="Inicio"
            onClick={() => setActiveTab("inicio")}
          />
          <NavButton
            active={activeTab === "votar"}
            icon="✓"
            label="Votar"
            onClick={() => setActiveTab("votar")}
          />
          <NavButton
            active={activeTab === "grupo"}
            icon="♙"
            label="Grupo"
            onClick={() => setActiveTab("grupo")}
          />
          <NavButton
            active={activeTab === "resultados"}
            icon={data.revealUnlocked ? "🏆" : "♜"}
            label="Resultados"
            onClick={() => setActiveTab("resultados")}
          />
        </nav>
      </main>
    </div>
  );
}

function QuickVote({
  player,
  index,
  total,
  saving,
  onVote,
}: {
  player: PlayerView;
  index: number;
  total: number;
  saving: boolean;
  onVote: (id: number, vote: VoteValue) => void;
}) {
  return (
    <section id="quick-vote" className="feature-player glass-card">
      <div className="player-visual" key={player.id}>
        <img
          src={playerArt(player)}
          alt={`Foto real de ${player.name}`}
          loading="eager"
          fetchPriority="high"
        />
        <div className="player-visual-fade" />
        <span className="rank-box floating">{player.rank}</span>
      </div>
      <div className="feature-body">
        <div className="feature-meta">
          <span className="flag-xl">{player.flag}</span>
          <div>
            <h2>{player.name}</h2>
            <span className="tour-pill">{player.tour}</span>{" "}
            <small>
              Ranking {player.tour}: #{player.rank}
            </small>
          </div>
        </div>
        <div
          className={saving ? "vote-pair is-saving" : "vote-pair"}
          aria-busy={saving}
        >
          <button
            disabled={saving}
            aria-label={`Avalo a ${player.name}`}
            title="Avalo"
            className={
              player.myVote === "avalo" ? "vote-yes active" : "vote-yes"
            }
            onClick={() => onVote(player.id, "avalo")}
          >
            <span className="vote-icon" aria-hidden="true">
              ✓
            </span>
          </button>
          <button
            disabled={saving}
            aria-label={`No avalo a ${player.name}`}
            title="No avalo"
            className={
              player.myVote === "no_avalo" ? "vote-no active" : "vote-no"
            }
            onClick={() => onVote(player.id, "no_avalo")}
          >
            <span className="vote-icon" aria-hidden="true">
              ×
            </span>
          </button>
          {saving && (
            <div
              className="vote-saving"
              role="status"
              aria-live="polite"
              data-testid="vote-saving-div"
            >
              <span className="vote-saving-spinner" aria-hidden="true" />
              <span>Guardando voto…</span>
            </div>
          )}
        </div>
        <div className="feature-footer">
          <span>ⓘ Podés cambiar cualquier voto hasta finalizar.</span>
          <strong>
            {Math.min(index, total)} / {total}
          </strong>
        </div>
      </div>
    </section>
  );
}

function GroupStrip({
  members,
  onOpen,
}: {
  members: GroupMemberProgress[];
  onOpen: () => void;
}) {
  return (
    <section className="glass-card group-strip">
      <div className="section-title-row">
        <span className="eyebrow">ESTADO DEL GRUPO</span>
        <button className="text-link" onClick={onOpen}>
          Ver todos ›
        </button>
      </div>
      <div className="member-scroll">
        {members.map((member) => {
          const pct = Math.round(
            (member.voted / Math.max(1, member.total)) * 100,
          );
          const hasCompleted =
            member.finalized && member.voted === member.total;
          return (
            <div className="member-mini" key={member.id}>
              <div
                className="member-ring small-ring"
                style={{ "--member-pct": `${pct * 3.6}deg` } as CSSProperties}
              >
                <span>{initials(member.name)}</span>
                {hasCompleted && <b>✓</b>}
              </div>
              <strong>{member.name.split(" ")[0]}</strong>
              <small className={hasCompleted ? "finished" : ""}>
                {member.voted}/{member.total}
              </small>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function RevealCard({ data, onOpen }: { data: Payload; onOpen?: () => void }) {
  const missing = Math.max(0, data.requiredMembers - data.finalizedCount);
  return (
    <section
      className="reveal-card"
      onClick={onOpen}
      role={onOpen ? "button" : undefined}
    >
      <img src="/assets/neon_tennis.png" alt="Estadio de tenis iluminado" />
      <div className="reveal-overlay" />
      <div className="reveal-copy">
        <span className="trophy">🏆</span>
        <div>
          <span className="eyebrow">LA GRAN REVELACIÓN</span>
          <p>
            {data.revealUnlocked
              ? "Todo desbloqueado. Mirá el ranking del grupo."
              : "Cuando los 9 finalicen, se revelan todos los resultados."}
          </p>
        </div>
      </div>
      <span className={data.revealUnlocked ? "unlock-badge" : "lock-badge"}>
        {data.revealUnlocked
          ? "🔓 VER RESULTADOS"
          : `🔒 FALTAN ${missing} INTEGRANTES`}
      </span>
    </section>
  );
}

function NavButton({
  active,
  icon,
  label,
  onClick,
}: {
  active: boolean;
  icon: string;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      className={active ? "nav-item active" : "nav-item"}
      onClick={onClick}
    >
      <span>{icon}</span>
      <small>{label}</small>
    </button>
  );
}
