-- Pastel Pages: paste into Supabase SQL Editor and run once
create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;
create table private.codes(user_id uuid primary key references auth.users on delete cascade, hash text not null, fails int not null default 0, locked_until timestamptz);
create table private.verified(session_id text primary key, user_id uuid not null references auth.users on delete cascade);

create table public.profiles(user_id uuid primary key references auth.users on delete cascade, created_at timestamptz default now());
create table public.memories(id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade,
  path text not null, thumb text not null, caption text not null default '' check(length(caption)<=4000), taken_on date not null,
  uploaded_at timestamptz not null default now(), unique(id,user_id));
create table public.tags(id uuid primary key default gen_random_uuid(), user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null check(length(trim(name)) between 1 and 40), color text not null default '#c9a7d8', unique(user_id,name), unique(id,user_id));
create table public.memory_tags(memory_id uuid, tag_id uuid, user_id uuid not null default auth.uid(), primary key(memory_id,tag_id),
  foreign key(memory_id,user_id) references public.memories(id,user_id) on delete cascade,
  foreign key(tag_id,user_id) references public.tags(id,user_id) on delete cascade);
create table public.user_settings(user_id uuid primary key default auth.uid() references auth.users on delete cascade, theme text not null default 'strawberry');
create table public.year_settings(user_id uuid default auth.uid() references auth.users on delete cascade, year int, intro text not null default '', primary key(user_id,year));
create index on public.memories(user_id,taken_on desc);
create index on public.memory_tags(tag_id);

create function public.ok() returns boolean language sql stable security definer set search_path='' as
$$ select exists(select 1 from private.verified where session_id=auth.jwt()->>'session_id' and user_id=auth.uid()) $$;
create function public.has_code() returns boolean language sql stable security definer set search_path='' as
$$ select exists(select 1 from private.codes where user_id=auth.uid()) $$;

create function public.issue_code() returns text language plpgsql security definer set search_path='' as $$
declare c text;
begin
  if auth.uid() is null or (public.has_code() and not public.ok()) then raise exception 'Not allowed'; end if;
  c := upper(encode(extensions.gen_random_bytes(16),'hex'));
  insert into private.codes(user_id,hash) values(auth.uid(), extensions.crypt(c, extensions.gen_salt('bf',10)))
    on conflict(user_id) do update set hash=excluded.hash, fails=0, locked_until=null;
  insert into private.verified values(auth.jwt()->>'session_id', auth.uid()) on conflict do nothing;
  return c;
end $$;

create function public.verify_code(c text) returns boolean language plpgsql security definer set search_path='' as $$
declare r private.codes;
begin
  select * into r from private.codes where user_id=auth.uid() for update;
  if not found then return false; end if;
  if r.locked_until>now() then raise exception 'Too many attempts. Try again in 15 minutes.'; end if;
  if r.hash = extensions.crypt(upper(regexp_replace(c,'[^0-9A-Fa-f]','','g')), r.hash) then
    update private.codes set fails=0, locked_until=null where user_id=auth.uid();
    insert into private.verified values(auth.jwt()->>'session_id', auth.uid()) on conflict do nothing;
    return true;
  end if;
  update private.codes set fails=case when fails>=4 then 0 else fails+1 end,
    locked_until=case when fails>=4 then now()+interval '15 minutes' end where user_id=auth.uid();
  return false;
end $$;

create function private.new_user() returns trigger language plpgsql security definer set search_path='' as $$
begin
  insert into public.profiles(user_id) values(new.id);
  insert into public.user_settings(user_id) values(new.id);
  return new;
end $$;
create trigger pastel_new_user after insert on auth.users for each row execute function private.new_user();

do $$ declare t text; begin
 foreach t in array array['profiles','memories','tags','memory_tags','user_settings','year_settings'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('create policy own on public.%I for all to authenticated using(user_id=auth.uid() and public.ok()) with check(user_id=auth.uid() and public.ok())',t);
  execute format('grant select,insert,update,delete on public.%I to authenticated',t);
 end loop; end $$;

revoke execute on function public.ok(),public.has_code(),public.issue_code(),public.verify_code(text) from public,anon;
grant execute on function public.ok(),public.has_code(),public.issue_code(),public.verify_code(text) to authenticated;

insert into storage.buckets(id,name,public) values('photos','photos',false);
create policy pastel_photos on storage.objects for all to authenticated
 using(bucket_id='photos' and (storage.foldername(name))[1]=auth.uid()::text and public.ok())
 with check(bucket_id='photos' and (storage.foldername(name))[1]=auth.uid()::text and public.ok());
