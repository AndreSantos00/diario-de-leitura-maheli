# Segurança

- O site é estático e servido pelo GitHub Pages. Só o que está em `site/` é publicado.
- A chave do Supabase em `site/assets/js/config.js` é a chave **publicável**, feita para ficar no navegador. Os dados são protegidos por Row Level Security: cada pessoa logada só lê e altera os próprios livros, leituras e capas (veja `supabase/migrations/`).
- A chave secreta (`service_role` / `sb_secret_...`) **nunca** deve entrar neste repositório. O workflow recusa a publicação se encontrar algo parecido.
- A página tem Content Security Policy: scripts só do próprio site (a biblioteca do Supabase fica em `site/vendor/`, com versão fixa) e conexões só com o projeto Supabase.
- As GitHub Actions estão fixadas por commit (SHA) e o Dependabot avisa quando houver atualização.
- Nenhum dado pessoal fica no repositório: backups do diário (`diario-de-leitura-*.json`), dumps do banco e chaves estão no `.gitignore`, e o workflow barra arquivos de backup e endereços de e-mail.
- Os PDFs anexados ficam no bucket **privado** `pdfs` do Supabase: só a dona da conta envia, abre (por link temporário de 1 hora) ou apaga. Nada de PDF vai para o repositório.
- Marcações, anotações e posição de leitura ficam nas tabelas `reader_marks` e `reader_progress`, com RLS por usuária.
- O leitor (`ler.html`) tem CSP própria: scripts só do site (epub.js, JSZip, pdf.js e StPageFlip ficam em `site/vendor/`), e o conteúdo dos EPUBs roda em iframe sem permissão de script.
- O player de audiolivros (`ouvir.html`) só aceita áudio (`media-src`) e a lista de capítulos (`connect-src`) do archive.org; nenhum script externo. Só gravações em domínio público do LibriVox.
- Só entram no leitor obras em domínio público no Brasil e nos EUA. Livros protegidos continuam só com links para prévia, empréstimo ou compra.
- Os livros e leituras ficam só no Supabase. Testado: sem login não se lê nada (permissão negada) e outra conta logada vê 0 livros, 0 leituras e 0 capas da Maheli.

## Configurações recomendadas (feitas pelo dono, fora do código)

GitHub:
- Regra para a `main`: exigir pull request, exigir o check "Verificar o site", bloquear force push e exclusão.
- Code security: secret scanning e push protection (ativos), Dependabot alerts e security updates, CodeQL (default setup), private vulnerability reporting.
- Actions → General: permissões do workflow como "Read repository contents" e sem permissão para criar/aprovar PRs.
- Conta: "Keep my email addresses private" e "Block command line pushes that expose my email".

Supabase:
- Auth: desativar novos cadastros ("Allow new users to sign up"), já que o diário é só da Maheli.
- Auth: ativar a proteção contra senhas vazadas, se o plano permitir.

Encontrou um problema de segurança? Abra uma issue privada (Security → Report a vulnerability) ou fale direto com @AndreSantos00.
