-- Many-to-many links between mentoring sessions and out-of-depth moments,
-- allowing either participant (mentor or mentee) to link moments to one or more sessions.

create table public.session_out_of_depth_moments (
  session_id uuid not null references public.sessions (id) on delete restrict,
  moment_id  uuid not null references public.out_of_depth_moments (id) on delete restrict,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid() references public.profiles (id),
  primary key (session_id, moment_id)
);

create index on public.session_out_of_depth_moments (moment_id);

create or replace function public.session_out_of_depth_moments_before_insert() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_sess_pid   uuid;
  v_moment_pid uuid;
begin
  new.created_at := now();
  new.created_by := coalesce(auth.uid(), new.created_by);
  select partnership_id into v_sess_pid   from public.sessions where id = new.session_id;
  select partnership_id into v_moment_pid from public.out_of_depth_moments where id = new.moment_id;
  if v_sess_pid is null or v_moment_pid is null or v_sess_pid <> v_moment_pid then
    raise exception 'Session and out-of-depth moment must belong to the same partnership';
  end if;
  return new;
end $$;

create trigger session_out_of_depth_moments_stamp before insert on public.session_out_of_depth_moments
  for each row execute function public.session_out_of_depth_moments_before_insert();

-- Backfill any existing 1-to-1 session_id links into the join table
insert into public.session_out_of_depth_moments (session_id, moment_id, created_at, created_by)
select session_id, id, created_at, created_by
  from public.out_of_depth_moments
 where session_id is not null
on conflict (session_id, moment_id) do nothing;

-- ---------------------------------------------------------------------------
-- Atomic sync RPCs (usable by either mentor or mentee in the partnership)
-- ---------------------------------------------------------------------------
create or replace function public.sync_session_moments(p_session_id uuid, p_moment_ids uuid[])
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_pid uuid;
  v_mid uuid;
begin
  select partnership_id into v_pid from public.sessions where id = p_session_id;
  if v_pid is null or not public.is_partnership_member(v_pid) then
    raise exception 'Not authorised to modify session moments' using errcode = '42501';
  end if;

  delete from public.session_out_of_depth_moments
   where session_id = p_session_id
     and not (moment_id = any(coalesce(p_moment_ids, array[]::uuid[])));

  foreach v_mid in array coalesce(p_moment_ids, array[]::uuid[]) loop
    insert into public.session_out_of_depth_moments (session_id, moment_id, created_by)
    values (p_session_id, v_mid, auth.uid())
    on conflict (session_id, moment_id) do nothing;
  end loop;
end $$;

create or replace function public.sync_moment_sessions(p_moment_id uuid, p_session_ids uuid[])
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_pid uuid;
  v_sid uuid;
begin
  select partnership_id into v_pid from public.out_of_depth_moments where id = p_moment_id;
  if v_pid is null or not public.is_partnership_member(v_pid) then
    raise exception 'Not authorised to modify moment sessions' using errcode = '42501';
  end if;

  delete from public.session_out_of_depth_moments
   where moment_id = p_moment_id
     and not (session_id = any(coalesce(p_session_ids, array[]::uuid[])));

  foreach v_sid in array coalesce(p_session_ids, array[]::uuid[]) loop
    insert into public.session_out_of_depth_moments (session_id, moment_id, created_by)
    values (v_sid, p_moment_id, auth.uid())
    on conflict (session_id, moment_id) do nothing;
  end loop;
end $$;

revoke all on function public.sync_session_moments(uuid, uuid[]) from public, anon;
revoke all on function public.sync_moment_sessions(uuid, uuid[]) from public, anon;
grant execute on function public.sync_session_moments(uuid, uuid[]) to authenticated;
grant execute on function public.sync_moment_sessions(uuid, uuid[]) to authenticated;

-- ---------------------------------------------------------------------------
-- Row-Level Security
-- ---------------------------------------------------------------------------
alter table public.session_out_of_depth_moments enable row level security;
alter table public.session_out_of_depth_moments force row level security;

revoke all on public.session_out_of_depth_moments from anon, authenticated;
grant select, insert, delete on public.session_out_of_depth_moments to authenticated;

create policy session_out_of_depth_moments_read on public.session_out_of_depth_moments
  for select to authenticated
  using (exists (select 1 from public.sessions s where s.id = session_id and public.is_partnership_member(s.partnership_id)));

create policy session_out_of_depth_moments_insert on public.session_out_of_depth_moments
  for insert to authenticated
  with check (exists (select 1 from public.sessions s where s.id = session_id and public.is_partnership_member(s.partnership_id)));

create policy session_out_of_depth_moments_delete on public.session_out_of_depth_moments
  for delete to authenticated
  using (exists (select 1 from public.sessions s where s.id = session_id and public.is_partnership_member(s.partnership_id)));
