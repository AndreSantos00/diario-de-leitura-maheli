-- Leitura: PDF próprio de cada livro, guardado num bucket PRIVADO.
-- Só a dona da conta lê, envia, troca ou apaga os PDFs da própria pasta (<user_id>/).
alter table public.books
  add column if not exists pdf_path text check (pdf_path is null or char_length(pdf_path) <= 200);
comment on column public.books.pdf_path is 'Caminho do PDF no bucket privado "pdfs" (<user_id>/<book_id>.pdf).';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pdfs', 'pdfs', false, 52428800, array['application/pdf'])
on conflict (id) do nothing;

create policy "pdfs: own select" on storage.objects for select to authenticated
  using (bucket_id = 'pdfs' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "pdfs: own insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'pdfs' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "pdfs: own update" on storage.objects for update to authenticated
  using (bucket_id = 'pdfs' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'pdfs' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "pdfs: own delete" on storage.objects for delete to authenticated
  using (bucket_id = 'pdfs' and (storage.foldername(name))[1] = (select auth.uid())::text);
