-- Out-of-depth moments: allow mentees to record moments where they felt out of their depth
-- (what happened and why), and allow mentors to add structured advice and comments (with two-way replies).

create type public.moment_comment_kind as enum ('comment', 'advice');

create or replace function public.is_partnership_mentor(p_id uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.partnerships
    where id = p_id
      and mentor_id = (select auth.uid())
  )
$$;

revoke all on function public.is_partnership_mentor(uuid) from public, anon;
grant execute on function public.is_partnership_mentor(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 1. Out-of-depth moments
-- ---------------------------------------------------------------------------
create table public.out_of_depth_moments (
  id               uuid primary key default gen_random_uuid(),
  partnership_id   uuid not null default public.default_partnership_id() references public.partnerships (id) on delete restrict,
  title            text not null check (char_length(btrim(title)) between 1 and 200),
  occurred_on      date not null default (now() at time zone 'Europe/London')::date,
  what_happened    text not null check (char_length(btrim(what_happened)) between 1 and 10000),
  why_out_of_depth text not null check (char_length(btrim(why_out_of_depth)) between 1 and 10000),
  how_handled      text check (char_length(how_handled) <= 5000),
  objective_id     uuid references public.objectives (id) on delete restrict,
  session_id       uuid references public.sessions (id)   on delete restrict,
  discuss_next     boolean not null default false,
  created_at timestamptz not null default now(), created_by uuid references public.profiles (id),
  updated_at timestamptz not null default now(), updated_by uuid references public.profiles (id),
  version    integer     not null default 1,
  archived_at timestamptz, archived_by uuid references public.profiles (id)
);

create index on public.out_of_depth_moments (partnership_id, occurred_on desc);
create index on public.out_of_depth_moments (objective_id);
create index on public.out_of_depth_moments (session_id);

create or replace function public.out_of_depth_moments_check_fn() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_pid uuid;
begin
  if tg_op = 'UPDATE' then
    new.partnership_id := old.partnership_id;
  end if;

  if new.objective_id is not null then
    select partnership_id into v_pid from public.objectives where id = new.objective_id;
    if v_pid is null or v_pid <> new.partnership_id then
      raise exception 'Linked objective must belong to the same partnership';
    end if;
  end if;

  if new.session_id is not null then
    select partnership_id into v_pid from public.sessions where id = new.session_id;
    if v_pid is null or v_pid <> new.partnership_id then
      raise exception 'Linked session must belong to the same partnership';
    end if;
  end if;

  return new;
end $$;

create or replace function public.out_of_depth_moments_stamp_fn() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
     and current_setting('app.bypass_moment_stamp', true) = 'on'
     and new.title is not distinct from old.title
     and new.occurred_on is not distinct from old.occurred_on
     and new.what_happened is not distinct from old.what_happened
     and new.why_out_of_depth is not distinct from old.why_out_of_depth
     and new.how_handled is not distinct from old.how_handled
     and new.objective_id is not distinct from old.objective_id
     and new.session_id is not distinct from old.session_id
     and new.archived_at is not distinct from old.archived_at then
    new.id             := old.id;
    new.partnership_id := old.partnership_id;
    new.created_at     := old.created_at;
    new.created_by     := old.created_by;
    new.updated_at     := old.updated_at;
    new.updated_by     := old.updated_by;
    new.version        := old.version;
    new.archived_at    := old.archived_at;
    new.archived_by    := old.archived_by;
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.created_at  := now();
    new.created_by  := coalesce(auth.uid(), new.created_by);
    new.updated_at  := now();
    new.updated_by  := coalesce(auth.uid(), new.updated_by, new.created_by);
    new.version     := 1;
    new.archived_at := null;
    new.archived_by := null;
  else
    new.id             := old.id;
    new.partnership_id := old.partnership_id;
    new.created_at     := old.created_at;
    new.created_by     := old.created_by;
    new.updated_at     := now();
    new.updated_by     := coalesce(auth.uid(), new.updated_by);
    new.version        := old.version + 1;
    if new.archived_at is distinct from old.archived_at then
      new.archived_at := case when new.archived_at is null then null else now() end;
      new.archived_by := case when new.archived_at is null then null else coalesce(auth.uid(), new.archived_by) end;
    else
      new.archived_by := old.archived_by;
    end if;
  end if;
  return new;
end $$;

create trigger out_of_depth_moments_check before insert or update on public.out_of_depth_moments
  for each row execute function public.out_of_depth_moments_check_fn();

create trigger out_of_depth_moments_stamp before insert or update on public.out_of_depth_moments
  for each row execute function public.out_of_depth_moments_stamp_fn();

-- ---------------------------------------------------------------------------
-- 2. Comments & Mentor Advice on Out-of-depth moments
-- ---------------------------------------------------------------------------
create table public.out_of_depth_comments (
  id             uuid primary key default gen_random_uuid(),
  partnership_id uuid not null default public.default_partnership_id() references public.partnerships (id) on delete restrict,
  moment_id      uuid not null references public.out_of_depth_moments (id) on delete cascade,
  kind           public.moment_comment_kind not null default 'comment',
  content        text not null check (char_length(btrim(content)) between 1 and 10000),
  created_at timestamptz not null default now(), created_by uuid references public.profiles (id),
  updated_at timestamptz not null default now(), updated_by uuid references public.profiles (id),
  version    integer     not null default 1,
  archived_at timestamptz, archived_by uuid references public.profiles (id)
);

create index on public.out_of_depth_comments (partnership_id);
create index on public.out_of_depth_comments (moment_id, created_at asc);

create or replace function public.out_of_depth_comments_link_fn() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_moment_pid uuid;
begin
  if tg_op = 'UPDATE' then
    new.moment_id := old.moment_id;
  end if;

  select partnership_id into v_moment_pid from public.out_of_depth_moments where id = new.moment_id;
  if v_moment_pid is null then
    raise exception 'Parent out-of-depth moment not found';
  end if;
  new.partnership_id := v_moment_pid;
  return new;
end $$;

create or replace function public.out_of_depth_comments_stamp_fn() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_at  := now();
    new.created_by  := coalesce(auth.uid(), new.created_by);
    new.updated_at  := now();
    new.updated_by  := coalesce(auth.uid(), new.updated_by, new.created_by);
    new.version     := 1;
    new.archived_at := null;
    new.archived_by := null;
  else
    new.id             := old.id;
    new.partnership_id := old.partnership_id;
    new.created_at     := old.created_at;
    new.created_by     := old.created_by;
    new.updated_at     := now();
    new.updated_by     := coalesce(auth.uid(), new.updated_by);
    new.version        := old.version + 1;
    if new.archived_at is distinct from old.archived_at then
      new.archived_at := case when new.archived_at is null then null else now() end;
      new.archived_by := case when new.archived_at is null then null else coalesce(auth.uid(), new.archived_by) end;
    else
      new.archived_by := old.archived_by;
    end if;
  end if;
  return new;
end $$;

create trigger out_of_depth_comments_link before insert or update on public.out_of_depth_comments
  for each row execute function public.out_of_depth_comments_link_fn();

create trigger out_of_depth_comments_stamp before insert or update on public.out_of_depth_comments
  for each row execute function public.out_of_depth_comments_stamp_fn();

-- ---------------------------------------------------------------------------
-- 3. Allow either partnership participant to toggle discuss_next on a moment
-- ---------------------------------------------------------------------------
create or replace function public.toggle_moment_discuss_next(p_moment_id uuid, p_discuss_next boolean)
returns public.out_of_depth_moments
language plpgsql security definer set search_path = ''
as $$
declare
  v_row public.out_of_depth_moments;
begin
  select * into v_row from public.out_of_depth_moments where id = p_moment_id;
  if v_row.id is null or not public.is_partnership_member(v_row.partnership_id) then
    raise exception 'Not authorised to modify this moment' using errcode = '42501';
  end if;

  perform set_config('app.bypass_moment_stamp', 'on', true);
  update public.out_of_depth_moments
     set discuss_next = p_discuss_next
   where id = p_moment_id
   returning * into v_row;
  perform set_config('app.bypass_moment_stamp', 'off', true);
  return v_row;
exception when others then
  perform set_config('app.bypass_moment_stamp', 'off', true);
  raise;
end $$;

revoke all on function public.toggle_moment_discuss_next(uuid, boolean) from public, anon;
grant execute on function public.toggle_moment_discuss_next(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Row-Level Security: Per-Partnership Tenant Isolation (archive-only, no DELETE)
-- ---------------------------------------------------------------------------
alter table public.out_of_depth_moments  enable row level security;
alter table public.out_of_depth_moments  force row level security;
alter table public.out_of_depth_comments enable row level security;
alter table public.out_of_depth_comments force row level security;

revoke all on public.out_of_depth_moments, public.out_of_depth_comments from anon, authenticated;
grant select, insert, update on public.out_of_depth_moments, public.out_of_depth_comments to authenticated;

create policy out_of_depth_moments_read on public.out_of_depth_moments for select to authenticated
  using (public.is_partnership_member(partnership_id));
create policy out_of_depth_moments_insert on public.out_of_depth_moments for insert to authenticated
  with check (public.is_partnership_member(partnership_id));
create policy out_of_depth_moments_update on public.out_of_depth_moments for update to authenticated
  using (public.is_partnership_member(partnership_id) and created_by = (select auth.uid()))
  with check (public.is_partnership_member(partnership_id) and created_by = (select auth.uid()));

create policy out_of_depth_comments_read on public.out_of_depth_comments for select to authenticated
  using (public.is_partnership_member(partnership_id));
create policy out_of_depth_comments_insert on public.out_of_depth_comments for insert to authenticated
  with check (
    public.is_partnership_member(partnership_id)
    and (kind = 'comment' or public.is_partnership_mentor(partnership_id))
  );
create policy out_of_depth_comments_update on public.out_of_depth_comments for update to authenticated
  using (public.is_partnership_member(partnership_id) and created_by = (select auth.uid()))
  with check (
    public.is_partnership_member(partnership_id)
    and created_by = (select auth.uid())
    and (kind = 'comment' or public.is_partnership_mentor(partnership_id))
  );
