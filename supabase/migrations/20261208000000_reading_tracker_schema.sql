-- Diário de leitura: estrutura do banco (já aplicada no projeto Supabase)

-- Livros de cada leitora
create table public.books (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 300),
  author text check (author is null or char_length(author) <= 300),
  total_pages integer not null check (total_pages > 0),
  start_page integer not null default 0 check (start_page >= 0),
  cover_url text check (cover_url is null or cover_url like 'https://%'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);
comment on table public.books is 'Livros da estante. start_page = página em que a leitora já estava ao cadastrar.';

-- Páginas lidas por dia e por livro
create table public.reading_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  book_id uuid not null,
  read_on date not null default current_date,
  pages integer not null check (pages > 0 and pages <= 5000),
  created_at timestamptz not null default now(),
  foreign key (book_id, user_id) references public.books(id, user_id) on delete cascade
);
comment on table public.reading_logs is 'Páginas lidas em uma data para um livro. Vários registros no mesmo dia somam.';

-- Preferências por leitora
create table public.reading_settings (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  daily_goal integer not null default 30 check (daily_goal between 1 and 2000),
  last_book_id uuid references public.books(id) on delete set null,
  updated_at timestamptz not null default now()
);

create index books_user_idx on public.books(user_id);
create index reading_logs_user_date_idx on public.reading_logs(user_id, read_on);
create index reading_logs_book_idx on public.reading_logs(book_id, user_id);
create index reading_settings_last_book_idx on public.reading_settings(last_book_id);

create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end; $$;
create trigger books_touch before update on public.books for each row execute function public.touch_updated_at();
create trigger settings_touch before update on public.reading_settings for each row execute function public.touch_updated_at();

-- Totais por dia (respeita o RLS de quem consulta)
create view public.reading_daily_totals with (security_invoker = true) as
  select user_id, read_on, sum(pages)::int as pages
  from public.reading_logs group by user_id, read_on;

-- Row Level Security: cada leitora só vê e altera os próprios dados
alter table public.books enable row level security;
alter table public.reading_logs enable row level security;
alter table public.reading_settings enable row level security;

create policy "books: own select" on public.books for select to authenticated using ((select auth.uid()) = user_id);
create policy "books: own insert" on public.books for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "books: own update" on public.books for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "books: own delete" on public.books for delete to authenticated using ((select auth.uid()) = user_id);

create policy "logs: own select" on public.reading_logs for select to authenticated using ((select auth.uid()) = user_id);
create policy "logs: own insert" on public.reading_logs for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "logs: own update" on public.reading_logs for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "logs: own delete" on public.reading_logs for delete to authenticated using ((select auth.uid()) = user_id);

create policy "settings: own select" on public.reading_settings for select to authenticated using ((select auth.uid()) = user_id);
create policy "settings: own insert" on public.reading_settings for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "settings: own update" on public.reading_settings for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

revoke all on public.books, public.reading_logs, public.reading_settings, public.reading_daily_totals from anon;

-- Capas: leitura pública, escrita só na pasta da própria leitora (<user_id>/...)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('covers', 'covers', true, 2097152, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create policy "covers: own insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'covers' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "covers: own update" on storage.objects for update to authenticated
  using (bucket_id = 'covers' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "covers: own delete" on storage.objects for delete to authenticated
  using (bucket_id = 'covers' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "covers: own select" on storage.objects for select to authenticated
  using (bucket_id = 'covers' and (storage.foldername(name))[1] = (select auth.uid())::text);
