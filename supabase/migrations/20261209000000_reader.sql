-- Leitor: posição de leitura, marca-texto e anotações de cada leitora.
-- book_key: 'pg:<chave do acervo>' para e-books gratuitos ou 'pdf:<id do livro>' para PDFs próprios.
create table public.reader_progress (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  book_key text not null check (char_length(book_key) between 3 and 80),
  loc text not null check (char_length(loc) <= 2000),
  percent numeric(5,2) check (percent between 0 and 100),
  updated_at timestamptz not null default now(),
  primary key (user_id, book_key)
);
create table public.reader_marks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  book_key text not null check (char_length(book_key) between 3 and 80),
  loc text not null check (char_length(loc) <= 4000),
  quote text check (quote is null or char_length(quote) <= 4000),
  color text not null default 'amarelo' check (color in ('amarelo','verde','azul','rosa')),
  note text check (note is null or char_length(note) <= 8000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index reader_marks_user_book_idx on public.reader_marks(user_id, book_key);
create trigger reader_progress_touch before update on public.reader_progress for each row execute function public.touch_updated_at();
create trigger reader_marks_touch before update on public.reader_marks for each row execute function public.touch_updated_at();

alter table public.reader_progress enable row level security;
alter table public.reader_marks enable row level security;
create policy "progress: own select" on public.reader_progress for select to authenticated using ((select auth.uid()) = user_id);
create policy "progress: own insert" on public.reader_progress for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "progress: own update" on public.reader_progress for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "progress: own delete" on public.reader_progress for delete to authenticated using ((select auth.uid()) = user_id);
create policy "marks: own select" on public.reader_marks for select to authenticated using ((select auth.uid()) = user_id);
create policy "marks: own insert" on public.reader_marks for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "marks: own update" on public.reader_marks for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "marks: own delete" on public.reader_marks for delete to authenticated using ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.reader_progress, public.reader_marks to authenticated;
