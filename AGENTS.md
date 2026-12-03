# Histórico de alterações do Fortuno Hub

- Registre todas as alterações funcionais de cada publicação em `src/modules/releases/history.json`, incluindo correções pequenas, melhorias, implantações e ajustes em qualquer área.
- Acrescente uma versão com ID único, data/hora real com fuso, título e descrições claras para a equipe. Preserve o histórico anterior.
- Confira o texto contra o diff completo do lote. Não inclua dados de clientes, credenciais ou detalhes internos de segurança nos avisos.
- Execute `node scripts/check-release-notes.mjs --working-tree` antes de publicar. O build também confere a presença de um registro para alterações funcionais.
- Consulte `docs/release-notes.md` para as regras do popup, persistência de leitura e manutenção do histórico.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
