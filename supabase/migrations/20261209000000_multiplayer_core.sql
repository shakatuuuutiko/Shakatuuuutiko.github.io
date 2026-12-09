create extension if not exists pgcrypto;

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  created_at timestamptz not null default now()
);

create table public.worlds (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 64),
  join_code text not null unique check (char_length(join_code) = 8),
  seed text not null check (char_length(seed) between 1 and 256),
  state jsonb not null,
  version bigint not null default 0 check (version >= 0),
  real_seconds_per_game_hour integer not null default 300
    check (real_seconds_per_game_hour between 60 and 3600),
  last_simulated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table public.world_members (
  world_id uuid not null references public.worlds (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'player' check (role in ('owner', 'player')),
  joined_at timestamptz not null default now(),
  primary key (world_id, user_id)
);

create table public.characters (
  id uuid primary key default gen_random_uuid(),
  world_id uuid not null references public.worlds (id) on delete cascade,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 48),
  profession text not null,
  state jsonb not null,
  status text not null default 'alive' check (status in ('alive', 'dead', 'archived')),
  died_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, world_id, owner_id)
);

create index characters_world_owner_created_idx
  on public.characters (world_id, owner_id, created_at desc);
create index world_members_user_world_idx
  on public.world_members (user_id, world_id);
create index worlds_last_simulated_idx
  on public.worlds (last_simulated_at);

create or replace function public.create_world_bundle(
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
  p_character_status text default 'alive',
  p_died_at timestamptz default null,
  p_real_seconds_per_game_hour integer default 300
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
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
    id, world_id, owner_id, name, profession, state, status, died_at
  ) values (
    p_character_id, p_world_id, p_owner_id, p_character_name, p_profession, p_character_state, p_character_status, p_died_at
  );
  return p_world_id;
end;
$$;

create or replace function public.create_profile_for_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created_profile
  after insert on auth.users
  for each row execute function public.create_profile_for_new_user();

create or replace function public.limit_active_characters_per_world()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  active_count integer;
begin
  if new.status <> 'alive' then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(new.world_id::text || ':' || new.owner_id::text, 0));
  select count(*) into active_count
  from public.characters
  where world_id = new.world_id
    and owner_id = new.owner_id
    and status = 'alive'
    and id <> new.id;

  if active_count >= 3 then
    raise exception 'character_limit_reached' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger limit_active_characters
  before insert or update of status on public.characters
  for each row execute function public.limit_active_characters_per_world();

create or replace function public.commit_character_action(
  p_world_id uuid,
  p_character_id uuid,
  p_owner_id uuid,
  p_expected_version bigint,
  p_world_state jsonb,
  p_character_state jsonb
)
returns bigint
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  committed_version bigint;
  new_status text;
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
      updated_at = now()
  where id = p_character_id and world_id = p_world_id and owner_id = p_owner_id;

  return committed_version;
end;
$$;

create or replace function public.commit_world_clock(
  p_world_id uuid,
  p_expected_version bigint,
  p_world_state jsonb,
  p_last_simulated_at timestamptz
)
returns bigint
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  committed_version bigint;
begin
  update public.worlds
  set state = p_world_state,
      last_simulated_at = p_last_simulated_at,
      version = version + 1
  where id = p_world_id and version = p_expected_version
  returning version into committed_version;
  return committed_version;
end;
$$;

alter table public.profiles enable row level security;
alter table public.worlds enable row level security;
alter table public.world_members enable row level security;
alter table public.characters enable row level security;

create policy "profiles are readable by their owner"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy "profiles are editable by their owner"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy "members can read shared worlds"
  on public.worlds for select to authenticated
  using (exists (
    select 1 from public.world_members
    where world_members.world_id = worlds.id
      and world_members.user_id = (select auth.uid())
  ));

create policy "members can list their memberships"
  on public.world_members for select to authenticated
  using (user_id = (select auth.uid()));

create policy "owners can read their characters"
  on public.characters for select to authenticated
  using (owner_id = (select auth.uid()));

revoke all on function public.commit_character_action(uuid, uuid, uuid, bigint, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.commit_world_clock(uuid, bigint, jsonb, timestamptz) from public, anon, authenticated;
revoke all on function public.create_world_bundle(uuid, uuid, text, text, text, jsonb, uuid, text, text, jsonb, text, timestamptz, integer) from public, anon, authenticated;
grant execute on function public.commit_character_action(uuid, uuid, uuid, bigint, jsonb, jsonb) to service_role;
grant execute on function public.commit_world_clock(uuid, bigint, jsonb, timestamptz) to service_role;
grant execute on function public.create_world_bundle(uuid, uuid, text, text, text, jsonb, uuid, text, text, jsonb, text, timestamptz, integer) to service_role;

alter table public.worlds replica identity full;
alter table public.characters replica identity full;

do $$
begin
  alter publication supabase_realtime add table public.worlds;
exception
  when duplicate_object then null;
end;
$$;

do $$
begin
  alter publication supabase_realtime add table public.characters;
exception
  when duplicate_object then null;
end;
$$;
