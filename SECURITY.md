# Segurança

- O site é estático e servido pelo GitHub Pages. Só o que está em `site/` é publicado.
- A chave do Supabase em `site/assets/js/config.js` é a chave **publicável**, feita para ficar no navegador. Os dados são protegidos por Row Level Security: cada pessoa logada só lê e altera os próprios livros, leituras e capas (veja `supabase/migrations/`).
- A chave secreta (`service_role` / `sb_secret_...`) **nunca** deve entrar neste repositório. O workflow recusa a publicação se encontrar algo parecido.
- A página tem Content Security Policy: scripts só do próprio site (a biblioteca do Supabase fica em `site/vendor/`, com versão fixa) e conexões só com o projeto Supabase.
- As GitHub Actions estão fixadas por commit (SHA) e o Dependabot avisa quando houver atualização.

Encontrou um problema de segurança? Abra uma issue privada (Security → Report a vulnerability) ou fale direto com @AndreSantos00.
