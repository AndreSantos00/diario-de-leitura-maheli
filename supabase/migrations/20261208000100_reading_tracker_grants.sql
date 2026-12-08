-- Projetos novos do Supabase não dão acesso automático às tabelas: liberamos só para usuárias logadas.
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.books, public.reading_logs to authenticated;
grant select, insert, update on public.reading_settings to authenticated;
grant select on public.reading_daily_totals to authenticated;
