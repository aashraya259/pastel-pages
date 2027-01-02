-- Pastel Pages: paste into Supabase SQL Editor and run once.
-- Safe to run on an existing Pastel Pages project; existing memories are kept.
create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;

create table if not exists private.codes(
  user_id uuid primary key references auth.users on delete cascade,
  hash text not null,
  fails int not null default 0,
  locked_until timestamptz
);
alter table private.codes add column if not exists code_prefix text;
create index if not exists codes_prefix on private.codes(code_prefix);
create table if not exists private.verified(
  session_id text primary key,
  user_id uuid not null references auth.users on delete cascade
);
alter table private.verified
  add column if not exists auth_user_id uuid references auth.users on delete cascade;
update private.verified set auth_user_id=user_id where auth_user_id is null;
alter table private.verified alter column auth_user_id set not null;

create table if not exists private.code_attempts(
  auth_user_id uuid primary key references auth.users on delete cascade,
  fails int not null default 0,
  locked_until timestamptz
);

create table if not exists public.profiles(
  user_id uuid primary key references auth.users on delete cascade,
  created_at timestamptz default now()
);
create table if not exists public.memories(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  path text not null,
  thumb text not null,
  caption text not null default '' check(length(caption)<=4000),
  taken_on date not null,
  taken_at timestamptz not null default now(),
  uploaded_at timestamptz not null default now(),
  unique(id,user_id)
);
alter table public.memories add column if not exists taken_at timestamptz;
update public.memories set taken_at=uploaded_at where taken_at is null;
alter table public.memories alter column taken_at set default now();
alter table public.memories alter column taken_at set not null;
create table if not exists public.tags(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check(length(trim(name)) between 1 and 40),
  color text not null default '#c9a7d8',
  unique(user_id,name),
  unique(id,user_id)
);
create table if not exists public.memory_tags(
  memory_id uuid,
  tag_id uuid,
  user_id uuid not null default auth.uid(),
  primary key(memory_id,tag_id),
  foreign key(memory_id,user_id) references public.memories(id,user_id) on delete cascade,
  foreign key(tag_id,user_id) references public.tags(id,user_id) on delete cascade
);
create table if not exists public.user_settings(
  user_id uuid primary key default auth.uid() references auth.users on delete cascade,
  theme text not null default 'strawberry',
  font text not null default 'nunito',
  gallery_layout text not null default 'masonry',
  theme_color text not null default '#bd6483',
  theme_mode text not null default 'light'
);
alter table public.usenr_settings add column if not exists font text not null default 'nunito';
alter table public.user_settings add column if not exists gallery_layout text not null default 'masonry';
alter table public.user_settings add column if not exists theme_color text;
update public.user_settings set theme_color=case theme
  when 'lavender' then '#826bc2'
  when 'garden' then '#648c65'
  when 'midnight' then '#e2a8c6'
  when 'peach' then '#de8e70'
  when 'ocean' then '#5798b5'
  when 'lemon' then '#c49c37'
  when 'rose' then '#c95d79'
  else '#bd6483'
end where theme_color is null;
alter table public.user_settings alter column theme_color set default '#bd6483';
alter table public.user_settings alter column theme_color set not null;
alter table public.user_settings add column if not exists theme_mode text;
update public.user_settings set theme_mode=case when theme='midnight' then 'dark' else 'light' end where theme_mode is null;
alter table public.user_settings alter column theme_mode set default 'light';
alter table public.user_settings alter column theme_mode set not null;
create table if not exists public.year_settings(
  user_id uuid default auth.uid() references auth.users on delete cascade,
  year int,
  intro text not null default '',
  primary key(user_id,year)
);

create index if not exists memories_user_date on public.memories(user_id,taken_on desc);
create index if not exists memory_tags_tag on public.memory_tags(tag_id);

drop trigger if exists pastel_new_user on auth.users;

create or replace function public.account_id() returns uuid
language sql stable security definer set search_path='' as
$$
  select v.user_id
  from private.verified v
  where v.session_id=auth.jwt()->>'session_id'
    and v.auth_user_id=auth.uid()
$$;

create or replace function public.can_access(p_user_id uuid) returns boolean
language sql stable security definer set search_path='' as
$$
  select p_user_id is not null and exists(
    select 1 from private.verified v
    where v.session_id=auth.jwt()->>'session_id'
      and v.auth_user_id=auth.uid()
      and v.user_id=p_user_id
  )
$$;

create or replace function public.can_access(p_user_id text) returns boolean
language sql stable security definer set search_path='' as
$$
  select p_user_id is not null and exists(
    select 1 from private.verified v
    where v.session_id=auth.jwt()->>'session_id'
      and v.auth_user_id=auth.uid()
      and v.user_id::text=p_user_id
  )
$$;

create or replace function public.ok() returns boolean
language sql stable security definer set search_path='' as
$$ select public.account_id() is not null $$;

create or replace function public.issue_code() returns text
language plpgsql security definer set search_path='' as $$
declare
  c text;
  owner_id uuid;
begin
  if auth.uid() is null then raise exception 'Not allowed'; end if;
  owner_id := coalesce(public.account_id(),auth.uid());
  c := upper(encode(extensions.gen_random_bytes(16),'hex'));
  insert into private.codes(user_id,hash,code_prefix)
    values(owner_id,extensions.crypt(c,extensions.gen_salt('bf',10)),left(c,8))
    on conflict(user_id) do update
      set hash=excluded.hash,code_prefix=excluded.code_prefix,fails=0,locked_until=null;
  insert into private.verified(session_id,auth_user_id,user_id)
    values(auth.jwt()->>'session_id',auth.uid(),owner_id)
    on conflict(session_id) do update
      set auth_user_id=excluded.auth_user_id,user_id=excluded.user_id;
  return c;
end $$;

create or replace function public.claim_code(input_code text) returns boolean
language plpgsql security definer set search_path='' as $$
declare
  r private.codes;
  a private.code_attempts;
  normalized text;
  matched boolean := false;
begin
  if auth.uid() is null then raise exception 'Not allowed'; end if;
  insert into private.code_attempts(auth_user_id) values(auth.uid()) on conflict do nothing;
  select * into a from private.code_attempts where auth_user_id=auth.uid() for update;
  if a.locked_until>now() then raise exception 'Too many attempts. Try again in 15 minutes.'; end if;

  normalized := upper(regexp_replace(coalesce(input_code,''),'[^0-9A-Fa-f]','','g'));
  if length(normalized)=32 then
    select * into r from private.codes
      where (code_prefix=left(normalized,8) or code_prefix is null)
        and hash=extensions.crypt(normalized,hash)
      limit 1 for update;
    matched := found;
  end if;
  if not matched then
    update private.code_attempts
      set fails=case when fails>=4 then 0 else fails+1 end,
          locked_until=case when fails>=4 then now()+interval '15 minutes' end
      where auth_user_id=auth.uid();
    return false;
  end if;

  update private.codes set code_prefix=left(normalized,8)
    where user_id=r.user_id and code_prefix is null;
  update private.code_attempts set fails=0,locked_until=null where auth_user_id=auth.uid();
  insert into private.verified(session_id,auth_user_id,user_id)
    values(auth.jwt()->>'session_id',auth.uid(),r.user_id)
    on conflict(session_id) do update
      set auth_user_id=excluded.auth_user_id,user_id=excluded.user_id;
  return true;
end $$;

drop function if exists public.has_code();
drop function if exists public.verify_code(text);

do $$ declare t text; begin
  foreach t in array array['profiles','memories','tags','memory_tags','user_settings','year_settings'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('drop policy if exists own on public.%I',t);
    execute format(
      'create policy own on public.%I for all to authenticated using(public.can_access(user_id)) with check(public.can_access(user_id))',
      t
    );
    execute format('grant select,insert,update,delete on public.%I to authenticated',t);
  end loop;
end $$;

revoke all on schema private from public,anon,authenticated;
revoke all on all tables in schema private from public,anon,authenticated;
revoke execute on function public.ok(),public.account_id(),public.can_access(uuid),public.can_access(text),
  public.issue_code(),public.claim_code(text) from public,anon;
grant execute on function public.ok(),public.account_id(),public.can_access(uuid),public.can_access(text),
  public.issue_code(),public.claim_code(text) to authenticated;

insert into storage.buckets(id,name,public) values('photos','photos',false)
  on conflict(id) do update set name=excluded.name,public=false;
drop policy if exists pastel_photos on storage.objects;
create policy pastel_photos on storage.objects for all to authenticated
  using(
    bucket_id='photos'
    and public.can_access((storage.foldername(name))[1])
  )
  with check(
    bucket_id='photos'
    and public.can_access((storage.foldername(name))[1])
  );
