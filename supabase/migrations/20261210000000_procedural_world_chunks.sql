create table public.world_chunks (
  world_id uuid not null references public.worlds (id) on delete cascade,
  chunk_id text not null check (char_length(chunk_id) between 1 and 128),
  chunk_x bigint not null,
  chunk_y bigint not null,
  last_simulated_world_tick bigint not null default 0 check (last_simulated_world_tick >= 0),
  summary jsonb not null default '{}'::jsonb,
  state jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (world_id, chunk_id),
  check (
    (chunk_id = 'legacy' and chunk_x = 0 and chunk_y = 0)
    or chunk_id = 'chunk:' || chunk_x::text || ':' || chunk_y::text
  )
);

create unique index world_chunks_coordinates_idx
  on public.world_chunks (world_id, chunk_x, chunk_y);

alter table public.characters
  add column active_chunk_id text,
  add column last_active_at timestamptz;

create index characters_active_chunk_presence_idx
  on public.characters (world_id, status, last_active_at, active_chunk_id);

alter table public.world_chunks enable row level security;

create or replace function public.create_world_bundle_v2(
  p_world_id uuid,
  p_owner_id uuid,
  p_name text,
  p_join_code text,
  p_seed text,
  p_world_state jsonb,
  p_character_id uuid,
  p_character_name text,
  p_profession text,
  p_character_state jsonb,
  p_chunks jsonb,
  p_character_status text default 'alive',
  p_died_at timestamptz default null,
  p_real_seconds_per_game_hour integer default 300
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  chunk_state jsonb;
begin
  if jsonb_typeof(p_chunks) is distinct from 'array' then
    raise exception 'invalid_chunk_bundle' using errcode = '22023';
  end if;
  if p_character_status is null or p_character_status not in ('alive', 'dead') then
    raise exception 'invalid_initial_character_status' using errcode = '22023';
  end if;
  if (p_character_status = 'dead') <> (p_died_at is not null) then
    raise exception 'character_death_timestamp_mismatch' using errcode = '22023';
  end if;

  insert into public.worlds (
    id, owner_id, name, join_code, seed, state, real_seconds_per_game_hour
  ) values (
    p_world_id, p_owner_id, p_name, upper(p_join_code), p_seed, p_world_state, p_real_seconds_per_game_hour
  );
  insert into public.world_members (world_id, user_id, role)
  values (p_world_id, p_owner_id, 'owner');
  insert into public.characters (
    id, world_id, owner_id, name, profession, state, status, died_at, active_chunk_id
  ) values (
    p_character_id, p_world_id, p_owner_id, p_character_name, p_profession, p_character_state, p_character_status, p_died_at,
    p_character_state ->> 'currentChunkId'
  );

  for chunk_state in select value from jsonb_array_elements(p_chunks)
  loop
    if jsonb_typeof(chunk_state) <> 'object'
      or jsonb_typeof(chunk_state -> 'locations') <> 'array'
      or jsonb_typeof(chunk_state -> 'creatures') <> 'array'
      or jsonb_typeof(chunk_state -> 'npcs') <> 'array'
      or jsonb_typeof(chunk_state -> 'settlements') <> 'array'
      or jsonb_typeof(chunk_state -> 'scars') <> 'array' then
      raise exception 'invalid_chunk_state' using errcode = '22023';
    end if;
    insert into public.world_chunks (
      world_id, chunk_id, chunk_x, chunk_y, last_simulated_world_tick, summary, state
    ) values (
      p_world_id,
      chunk_state ->> 'id',
      (chunk_state ->> 'x')::bigint,
      (chunk_state ->> 'y')::bigint,
      (chunk_state ->> 'lastSimulatedWorldTick')::bigint,
      coalesce(chunk_state -> 'summary', '{}'::jsonb),
      chunk_state
    );
  end loop;
  return p_world_id;
end;
$$;

create or replace function public.commit_character_action_v2(
  p_world_id uuid,
  p_character_id uuid,
  p_owner_id uuid,
  p_expected_version bigint,
  p_world_state jsonb,
  p_character_state jsonb,
  p_chunks jsonb
)
returns bigint
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  committed_version bigint;
  new_status text;
  chunk_state jsonb;
begin
  if not exists (
    select 1 from public.world_members
    where world_id = p_world_id and user_id = p_owner_id
  ) then
    raise exception 'world_membership_required' using errcode = '42501';
  end if;
  if not exists (
    select 1 from public.characters
    where id = p_character_id and world_id = p_world_id and owner_id = p_owner_id
  ) then
    raise exception 'character_not_owned' using errcode = '42501';
  end if;
  if jsonb_typeof(p_chunks) is distinct from 'array' then
    raise exception 'invalid_chunk_bundle' using errcode = '22023';
  end if;

  new_status := case
    when coalesce((p_character_state #>> '{player,health}')::numeric, 1) <= 0 then 'dead'
    else 'alive'
  end;
  update public.worlds
  set state = p_world_state,
      version = version + 1
  where id = p_world_id and version = p_expected_version
  returning version into committed_version;
  if committed_version is null then
    return null;
  end if;

  update public.characters
  set state = p_character_state,
      status = new_status,
      died_at = case when new_status = 'dead' then coalesce(died_at, now()) else null end,
      active_chunk_id = p_character_state ->> 'currentChunkId',
      last_active_at = now(),
      updated_at = now()
  where id = p_character_id and world_id = p_world_id and owner_id = p_owner_id;

  for chunk_state in select value from jsonb_array_elements(p_chunks)
  loop
    insert into public.world_chunks (
      world_id, chunk_id, chunk_x, chunk_y, last_simulated_world_tick, summary, state
    ) values (
      p_world_id,
      chunk_state ->> 'id',
      (chunk_state ->> 'x')::bigint,
      (chunk_state ->> 'y')::bigint,
      (chunk_state ->> 'lastSimulatedWorldTick')::bigint,
      coalesce(chunk_state -> 'summary', '{}'::jsonb),
      chunk_state
    )
    on conflict (world_id, chunk_id) do update set
      chunk_x = excluded.chunk_x,
      chunk_y = excluded.chunk_y,
      last_simulated_world_tick = excluded.last_simulated_world_tick,
      summary = excluded.summary,
      state = excluded.state,
      updated_at = now();
  end loop;
  return committed_version;
end;
$$;

create or replace function public.commit_world_chunks_v2(
  p_world_id uuid,
  p_expected_version bigint,
  p_chunks jsonb
)
returns bigint
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  committed_version bigint;
  chunk_state jsonb;
begin
  if jsonb_typeof(p_chunks) is distinct from 'array' then
    raise exception 'invalid_chunk_bundle' using errcode = '22023';
  end if;
  update public.worlds
  set version = version + 1
  where id = p_world_id and version = p_expected_version
  returning version into committed_version;
  if committed_version is null then
    return null;
  end if;

  for chunk_state in select value from jsonb_array_elements(p_chunks)
  loop
    insert into public.world_chunks (
      world_id, chunk_id, chunk_x, chunk_y, last_simulated_world_tick, summary, state
    ) values (
      p_world_id,
      chunk_state ->> 'id',
      (chunk_state ->> 'x')::bigint,
      (chunk_state ->> 'y')::bigint,
      (chunk_state ->> 'lastSimulatedWorldTick')::bigint,
      coalesce(chunk_state -> 'summary', '{}'::jsonb),
      chunk_state
    )
    on conflict (world_id, chunk_id) do update set
      chunk_x = excluded.chunk_x,
      chunk_y = excluded.chunk_y,
      last_simulated_world_tick = excluded.last_simulated_world_tick,
      summary = excluded.summary,
      state = excluded.state,
      updated_at = now();
  end loop;
  return committed_version;
end;
$$;

create or replace function public.commit_world_clock_v2(
  p_world_id uuid,
  p_expected_version bigint,
  p_world_state jsonb,
  p_last_simulated_at timestamptz,
  p_chunks jsonb
)
returns bigint
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  committed_version bigint;
  chunk_state jsonb;
begin
  if jsonb_typeof(p_chunks) is distinct from 'array' then
    raise exception 'invalid_chunk_bundle' using errcode = '22023';
  end if;
  update public.worlds
  set state = p_world_state,
      last_simulated_at = p_last_simulated_at,
      version = version + 1
  where id = p_world_id and version = p_expected_version
  returning version into committed_version;
  if committed_version is null then
    return null;
  end if;
  for chunk_state in select value from jsonb_array_elements(p_chunks)
  loop
    insert into public.world_chunks (
      world_id, chunk_id, chunk_x, chunk_y, last_simulated_world_tick, summary, state
    ) values (
      p_world_id,
      chunk_state ->> 'id',
      (chunk_state ->> 'x')::bigint,
      (chunk_state ->> 'y')::bigint,
      (chunk_state ->> 'lastSimulatedWorldTick')::bigint,
      coalesce(chunk_state -> 'summary', '{}'::jsonb),
      chunk_state
    )
    on conflict (world_id, chunk_id) do update set
      chunk_x = excluded.chunk_x,
      chunk_y = excluded.chunk_y,
      last_simulated_world_tick = excluded.last_simulated_world_tick,
      summary = excluded.summary,
      state = excluded.state,
      updated_at = now();
  end loop;
  return committed_version;
end;
$$;

revoke all on function public.create_world_bundle_v2(uuid, uuid, text, text, text, jsonb, uuid, text, text, jsonb, jsonb, text, timestamptz, integer) from public, anon, authenticated;
revoke all on function public.commit_character_action_v2(uuid, uuid, uuid, bigint, jsonb, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.commit_world_chunks_v2(uuid, bigint, jsonb) from public, anon, authenticated;
revoke all on function public.commit_world_clock_v2(uuid, bigint, jsonb, timestamptz, jsonb) from public, anon, authenticated;
grant execute on function public.create_world_bundle_v2(uuid, uuid, text, text, text, jsonb, uuid, text, text, jsonb, jsonb, text, timestamptz, integer) to service_role;
grant execute on function public.commit_character_action_v2(uuid, uuid, uuid, bigint, jsonb, jsonb, jsonb) to service_role;
grant execute on function public.commit_world_chunks_v2(uuid, bigint, jsonb) to service_role;
grant execute on function public.commit_world_clock_v2(uuid, bigint, jsonb, timestamptz, jsonb) to service_role;
