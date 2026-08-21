create extension if not exists pgcrypto;

create table if not exists public.app_settings (
  id integer primary key check (id = 1),
  group_name text not null default 'Avalamos Tennis',
  expected_members integer not null default 9 check (expected_members > 0),
  ranking_snapshot date
);

create table if not exists public.members (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  pin_hash text not null,
  active boolean not null default true,
  finalized_at timestamptz,
  created_at timestamptz not null default now()
);

alter table public.members add column if not exists finalized_at timestamptz;

create table if not exists public.players (
  id bigint generated always as identity primary key,
  tour text not null check (tour in ('ATP', 'WTA')),
  rank integer not null check (rank between 1 and 100),
  name text not null,
  country_code varchar(3) not null,
  created_at timestamptz not null default now(),
  unique (tour, rank),
  unique (tour, name)
);

create table if not exists public.votes (
  member_id uuid not null references public.members(id) on delete cascade,
  player_id bigint not null references public.players(id) on delete cascade,
  vote boolean not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (member_id, player_id)
);

create index if not exists votes_player_id_idx on public.votes(player_id);
create index if not exists votes_member_id_idx on public.votes(member_id);

alter table public.app_settings enable row level security;
alter table public.members enable row level security;
alter table public.players enable row level security;
alter table public.votes enable row level security;

revoke all on public.app_settings from anon, authenticated;
revoke all on public.members from anon, authenticated;
revoke all on public.players from anon, authenticated;
revoke all on public.votes from anon, authenticated;

drop function if exists public.cast_vote(uuid, bigint, boolean);

create or replace function public.cast_vote(
  p_member_id uuid,
  p_player_id bigint,
  p_vote boolean
)
returns table(member_vote_count integer, total_players integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_finalized_at timestamptz;
  v_count integer;
  v_total integer;
begin
  select finalized_at into v_finalized_at
  from public.members
  where id = p_member_id and active = true
  for update;

  if not found then raise exception 'INVALID_MEMBER'; end if;

  if v_finalized_at is not null then
    select count(*)::integer into v_count from public.votes where member_id = p_member_id;
    select count(*)::integer into v_total from public.players;

    if v_count = v_total then
      raise exception 'BALLOT_FINALIZED';
    end if;

    -- Si cambió el padrón de jugadores o se reiniciaron los votos, la marca
    -- anterior ya no representa una boleta completa y debe reabrirse.
    update public.members set finalized_at = null where id = p_member_id;
  end if;

  perform 1 from public.players where id = p_player_id;
  if not found then raise exception 'INVALID_PLAYER'; end if;

  insert into public.votes(member_id, player_id, vote)
  values (p_member_id, p_player_id, p_vote)
  on conflict (member_id, player_id)
  do update set vote = excluded.vote, updated_at = now();

  select count(*)::integer into v_count from public.votes where member_id = p_member_id;
  select count(*)::integer into v_total from public.players;
  return query select v_count, v_total;
end;
$$;

create or replace function public.finalize_ballot(p_member_id uuid)
returns table(finalized_members integer, required_members integer, reveal_unlocked boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_finalized_at timestamptz;
  v_votes integer;
  v_players integer;
  v_finalized integer;
  v_required integer;
begin
  select finalized_at into v_finalized_at
  from public.members
  where id = p_member_id and active = true
  for update;

  if not found then raise exception 'INVALID_MEMBER'; end if;
  if v_finalized_at is not null then raise exception 'ALREADY_FINALIZED'; end if;

  select count(*)::integer into v_votes from public.votes where member_id = p_member_id;
  select count(*)::integer into v_players from public.players;
  if v_players <= 0 or v_votes <> v_players then raise exception 'BALLOT_INCOMPLETE'; end if;

  update public.members set finalized_at = now() where id = p_member_id;

  select count(*)::integer into v_finalized from public.members where active = true and finalized_at is not null;
  select expected_members into v_required from public.app_settings where id = 1;
  v_required := coalesce(v_required, 9);

  return query select v_finalized, v_required, (v_finalized = v_required);
end;
$$;

revoke all on function public.cast_vote(uuid, bigint, boolean) from public, anon, authenticated;
revoke all on function public.finalize_ballot(uuid) from public, anon, authenticated;
grant execute on function public.cast_vote(uuid, bigint, boolean) to service_role;
grant execute on function public.finalize_ballot(uuid) to service_role;
