# Diário de leitura da Maheli

Tracker de leitura: estante de livros com capas, registro de páginas por dia, meta diária de 30 páginas, sequência de dias e calendário.

- Site: https://andresantos00.github.io/diario-de-leitura-maheli/
- Tudo em um único arquivo: `index.html`.
- Dados no Supabase (tabelas `books`, `reading_logs`, `reading_settings`, view `reading_daily_totals` e bucket `covers`), com login por email e senha. Cada pessoa só vê os próprios dados (Row Level Security).
