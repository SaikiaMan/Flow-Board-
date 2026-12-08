begin;

create table public.task_comments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null,
  card_id uuid not null,
  author_id uuid not null default auth.uid(),
  author_email text not null default (auth.jwt() ->> 'email'),
  created_at timestamptz not null default now(),
  body text not null check (length(body) <= 2000 and body ~ '[^[:space:]]'),
  foreign key (workspace_id, card_id) references public.cards (workspace_id, id) on delete cascade
);
create index task_comments_thread_idx on public.task_comments (workspace_id, card_id, created_at desc, id desc);

alter table public.task_comments enable row level security;
revoke all on public.task_comments from public, anon, authenticated;
grant select on public.task_comments to authenticated;
grant insert (workspace_id, card_id, body) on public.task_comments to authenticated;
create policy read_workspace_comments on public.task_comments for select to authenticated
  using (flowboard_private.my_role(workspace_id) is not null);
create policy post_workspace_comments on public.task_comments for insert to authenticated
  with check (flowboard_private.my_role(workspace_id) in ('owner','member') and author_id = (select auth.uid()));

commit;
