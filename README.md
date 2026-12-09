# Diário de leitura da Maheli

Diário de leitura em três abas:

- **Hoje:** meta diária (30 páginas), sequência de dias, registro de páginas, livros em leitura e calendário.
- **Estante:** prateleiras de Lendo agora, Lidos (com data e nota) e Quero ler.
- **Acervo:** 97 sugestões em 10 categorias, com capas da Open Library, para colocar na estante com um toque.
- **Leitor:** 40 clássicos em domínio público abrem dentro do site (`ler.html`), com páginas lado a lado, folha virando, marca-texto em 4 cores, anotações, índice e posição salva. Os PDFs anexados abrem no mesmo leitor. Os e-books vêm do Project Gutenberg (lista em `ebooks/gutenberg.tsv`) e são baixados na publicação.
- **Audiolivros:** 36 livros do acervo têm audiolivro completo (`ouvir.html`), com lista de capítulos, velocidade, avançar/voltar, timer para dormir, controles na tela de bloqueio e posição salva. As gravações são do LibriVox (domínio público, lidas por voluntários) e tocam direto do Internet Archive; a lista fica em `site/assets/data/audio.js`. Machado de Assis e Aluísio Azevedo estão em português; os estrangeiros, em inglês.
- **Ler:** cada livro mostra onde ler de forma legal (domínio público grátis; prévia, empréstimo ou compra para os protegidos) e aceita um PDF próprio, guardado em armazenamento privado.

**Site:** https://andresantos00.github.io/diario-de-leitura-maheli/

## Estrutura

```
site/                    tudo o que é publicado
  index.html             página
  assets/css/styles.css  estilos
  assets/js/config.js    configuração pública do Supabase
  assets/js/app.js       lógica do app
  assets/data/acervo.js  livros do acervo (categorias, páginas, capas)
  vendor/                supabase-js 2.119.2 (cópia fixa, sem CDN)
supabase/migrations/     estrutura do banco (tabelas, RLS, bucket de capas)
.github/workflows/       verificação em todo PR e publicação automática
```

## Banco de dados (Supabase)

| Tabela | O que guarda |
| --- | --- |
| `books` | livros: título, autor, páginas, página inicial, capa, status (lendo/quero ler), data de término, nota, livro do acervo |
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
