# Diário de leitura da Maheli

Tracker de leitura: estante de livros com capas, registro de páginas por dia, meta diária (30 páginas), sequência de dias e calendário.

**Site:** https://andresantos00.github.io/diario-de-leitura-maheli/

## Estrutura

```
site/                    tudo o que é publicado
  index.html             página
  assets/css/styles.css  estilos
  assets/js/config.js    configuração pública do Supabase
  assets/js/app.js       lógica do app
  vendor/                supabase-js 2.119.2 (cópia fixa, sem CDN)
supabase/migrations/     estrutura do banco (tabelas, RLS, bucket de capas)
.github/workflows/       verificação em todo PR e publicação automática
```

## Banco de dados (Supabase)

| Tabela | O que guarda |
| --- | --- |
| `books` | livros: título, autor, total de páginas, página inicial, capa |
| `reading_logs` | páginas lidas por dia e por livro |
| `reading_settings` | meta diária e último livro usado |
| `reading_daily_totals` (view) | soma de páginas por dia |
| bucket `covers` | fotos das capas, em `<user_id>/...` |

Login por email e senha. Cada pessoa só vê os próprios dados (Row Level Security).

## Como mudar algo

1. Crie uma branch a partir de `main`.
2. Edite os arquivos em `site/`.
3. Abra um pull request: o workflow **Verificar o site** roda sozinho.
4. Ao fazer o merge, o site é publicado automaticamente pelo GitHub Actions.

Nada é publicado direto de uma pasta: o GitHub Pages usa o workflow como fonte.
