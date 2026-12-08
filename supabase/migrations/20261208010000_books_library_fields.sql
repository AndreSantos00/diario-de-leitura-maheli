-- Estante e acervo: status do livro, data de término, nota e vínculo com o acervo de sugestões
alter table public.books
  add column if not exists status text not null default 'reading' check (status in ('reading','want')),
  add column if not exists finished_on date,
  add column if not exists rating smallint check (rating between 1 and 5),
  add column if not exists catalog_key text check (catalog_key is null or char_length(catalog_key) <= 40);
comment on column public.books.status is 'reading = na leitura/estante; want = quero ler. Lido = finished_on preenchido.';
comment on column public.books.finished_on is 'Data em que o livro foi terminado.';
comment on column public.books.catalog_key is 'Chave do livro no acervo de sugestões do site, quando veio de lá.';
create index if not exists books_user_status_idx on public.books(user_id, status);
