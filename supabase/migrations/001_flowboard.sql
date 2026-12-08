-- Apply once to a new Supabase project, as the database administrator.
begin;
create schema if not exists flowboard_private;
revoke all on schema flowboard_private from public, anon;
grant usage on schema flowboard_private to authenticated;

create type public.workspace_role as enum ('owner','member','viewer');
create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 80),
  workers text[] not null default '{}'
);
create table public.workspace_members (
  workspace_id uuid not null references public.workspaces on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  role public.workspace_role not null,
  primary key (workspace_id,user_id)
);
create index workspace_members_user_idx on public.workspace_members(user_id);
create table public.boards (
  workspace_id uuid not null references public.workspaces on delete cascade,
  id uuid not null, position integer not null check(position >= 0),
  data jsonb not null check (jsonb_typeof(data)='object' and data ?& array['name','description']
    and jsonb_typeof(data->'name')='string' and length(trim(data->>'name')) between 1 and 80
    and jsonb_typeof(data->'description')='string'),
  primary key (workspace_id,id)
);
create table public.lists (
  workspace_id uuid not null, board_id uuid not null, id uuid not null,
  position integer not null check(position >= 0),
  data jsonb not null check (jsonb_typeof(data)='object' and data ?& array['name','status']
    and jsonb_typeof(data->'name')='string' and length(trim(data->>'name')) between 1 and 80
    and jsonb_typeof(data->'status')='string' and data->>'status' in ('todo','active','done')),
  primary key(workspace_id,id), unique(workspace_id,board_id,id),
  foreign key(workspace_id,board_id) references public.boards on delete cascade
);
create table public.cards (
  workspace_id uuid not null, board_id uuid not null, list_id uuid, id uuid not null,
  position integer not null check(position >= 0),
  data jsonb not null check (jsonb_typeof(data)='object' and data ?& array['title','description','priority','due']
    and jsonb_typeof(data->'title')='string' and length(trim(data->>'title')) between 1 and 120
    and jsonb_typeof(data->'description')='string' and length(data->>'description')<=3000
    and jsonb_typeof(data->'priority')='string' and data->>'priority' in ('High','Medium','Low')
    and jsonb_typeof(data->'due')='string'),
  primary key(workspace_id,id),
  foreign key(workspace_id,board_id) references public.boards on delete cascade,
  foreign key(workspace_id,board_id,list_id) references public.lists(workspace_id,board_id,id) on delete cascade deferrable initially deferred
);
create index cards_location_idx on public.cards(workspace_id,board_id,list_id,position);

-- Looks up only the calling user's role, without recursive membership policies.
create function flowboard_private.my_role(w uuid) returns public.workspace_role
language sql stable security definer set search_path='' as $$
 select role from public.workspace_members where workspace_id=w and user_id=(select auth.uid())
$$;
revoke all on function flowboard_private.my_role(uuid) from public,anon;
grant execute on function flowboard_private.my_role(uuid) to authenticated;

do $$
declare t text; writers text;
begin
 foreach t in array array['workspaces','workspace_members','boards','lists','cards'] loop
   execute format('alter table public.%I enable row level security',t);
   execute format('revoke all on public.%I from public, anon, authenticated',t);
   execute format('grant select, delete on public.%I to authenticated',t);
   execute format('create policy read_members on public.%I for select to authenticated using (flowboard_private.my_role(%I) is not null)',t,case when t='workspaces' then 'id' else 'workspace_id' end);
   execute format('create policy delete_owner on public.%I for delete to authenticated using (flowboard_private.my_role(%I) = ''owner'')',t,case when t='workspaces' then 'id' else 'workspace_id' end);
   if t <> 'workspaces' then
     writers := case when t in ('cards','lists') then '(''owner'',''member'')' else '(''owner'')' end;
     execute format('grant insert on public.%I to authenticated',t);
     execute format('create policy insert_writers on public.%I for insert to authenticated with check (flowboard_private.my_role(workspace_id) in %s)',t,writers);
     execute format('create policy update_writers on public.%I for update to authenticated using (flowboard_private.my_role(workspace_id) in %s) with check (flowboard_private.my_role(workspace_id) in %s)',t,writers,writers);
   end if;
 end loop;
end $$;
create policy settings_owner on public.workspaces for update to authenticated
 using (flowboard_private.my_role(id)='owner') with check (flowboard_private.my_role(id)='owner');
-- Immutable workspace IDs prevent cross-workspace transfers, even for dual members.
grant update(name,workers) on public.workspaces to authenticated;
grant update(role) on public.workspace_members to authenticated;
grant update(data,position) on public.boards,public.lists to authenticated;
grant update(board_id) on public.lists to authenticated;
create function flowboard_private.move_list() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if new.board_id<>old.board_id and flowboard_private.my_role(old.workspace_id)<>'owner' then
   raise exception 'Only owners may move a list between boards' using errcode='42501';
 end if;
 return new;
end $$;
create trigger move_list before update of board_id on public.lists for each row execute function flowboard_private.move_list();
grant update(data,position,board_id,list_id) on public.cards to authenticated;

create function flowboard_private.keep_owner() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if old.role <> 'owner' or (tg_op='UPDATE' and new.role='owner') then return coalesce(new,old); end if;
 perform 1 from public.workspaces where id=old.workspace_id for update;
 if found and not exists(select 1 from public.workspace_members where workspace_id=old.workspace_id and role='owner' and user_id<>old.user_id) then
   raise exception 'A workspace must keep at least one owner.';
 end if;
 return coalesce(new,old);
end $$;
revoke all on function flowboard_private.keep_owner() from public,anon,authenticated;
create trigger keep_owner before update or delete on public.workspace_members
 for each row execute function flowboard_private.keep_owner();

-- The only privileged creation path assigns ownership of a NEW workspace to the caller.
create function public.create_flow_workspace(workspace_name text) returns uuid
language plpgsql security definer set search_path='' as $$
declare w uuid;
begin
 if auth.uid() is null then raise exception 'Sign in first' using errcode='42501'; end if;
 insert into public.workspaces(name) values(trim(workspace_name)) returning id into w;
 insert into public.workspace_members values(w,auth.uid(),'owner');
 return w;
end $$;

create function public.read_flow_workspace(w uuid) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare snapshot jsonb; access_role public.workspace_role;
begin
 access_role:=flowboard_private.my_role(w);
 if access_role is null then raise exception 'Workspace access denied' using errcode='42501'; end if;
 select jsonb_build_object('workspace',to_jsonb(ws),'boards',
   coalesce((select jsonb_agg(to_jsonb(b) order by b.position,b.id) from public.boards b where b.workspace_id=w),'[]'),
   'lists',coalesce((select jsonb_agg(to_jsonb(l) order by l.position,l.id) from public.lists l where l.workspace_id=w),'[]'),
   'cards',coalesce((select jsonb_agg(to_jsonb(c) order by c.position,c.id) from public.cards c where c.workspace_id=w),'[]'))
 into strict snapshot from public.workspaces ws where ws.id=w;
 return snapshot || jsonb_build_object('role',access_role,'version',md5(snapshot::text));
end $$;

-- One invoker transaction per UI gesture, including every affected position.
create function public.save_flow_changes(w uuid, expected text, changes jsonb) returns text
language plpgsql security invoker set search_path='' as $$
declare op jsonb; t text; row_data jsonb; assignments text; affected integer;
begin
 if flowboard_private.my_role(w) is null or flowboard_private.my_role(w)='viewer' then
   raise exception 'Workspace is read-only' using errcode='42501';
 end if;
 perform pg_advisory_xact_lock(hashtextextended(w::text,0));
 if expected is distinct from (public.read_flow_workspace(w)->>'version') then
   raise exception 'Workspace changed. Reload and retry.' using errcode='40001';
 end if;
 for op in select value from jsonb_array_elements(changes) loop
   t:=op->>'table'; row_data:=op->'row';
   if t='workers' then
     update public.workspaces set workers=array(select jsonb_array_elements_text(row_data)) where id=w;
     get diagnostics affected=row_count;
   else
     if t is null or t not in ('boards','lists','cards') then raise exception 'Unknown table'; end if;
     row_data:=row_data || jsonb_build_object('workspace_id',w);
     case op->>'action'
       when 'insert' then execute format('insert into public.%1$I select * from jsonb_populate_record(null::public.%1$I,$1)',t) using row_data;
       when 'delete' then execute format('delete from public.%I where workspace_id=$1 and id=$2',t) using w,(row_data->>'id')::uuid;
       when 'update' then
         assignments:='data=r.data,position=r.position';
         if t in ('lists','cards') then assignments:=assignments||',board_id=r.board_id'; end if;
         if t='cards' then assignments:=assignments||',list_id=r.list_id'; end if;
         execute format('update public.%1$I a set %2$s from jsonb_populate_record(null::public.%1$I,$1) r where a.workspace_id=r.workspace_id and a.id=r.id',t,assignments) using row_data;
       else raise exception 'Unknown action';
     end case;
     get diagnostics affected=row_count;
   end if;
   if affected<>1 then raise exception 'Save denied or record missing' using errcode='42501'; end if;
 end loop;
 return public.read_flow_workspace(w)->>'version';
end $$;
revoke all on function public.create_flow_workspace(text),public.read_flow_workspace(uuid),public.save_flow_changes(uuid,text,jsonb) from public,anon;
grant execute on function public.create_flow_workspace(text),public.read_flow_workspace(uuid),public.save_flow_changes(uuid,text,jsonb) to authenticated;
commit;
