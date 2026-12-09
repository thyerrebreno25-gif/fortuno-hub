# Imagens nos comentários internos — 09/12/2026

- Modo de comentário aceita imagens por clipe, arrastar ou colar; prévia, editor existente e comentário opcional. O texto já digitado é levado para a prévia. Trocar o modo cria um novo contexto de anexos e fica indisponível durante salvamento.
- Rota própria de preparação/salvamento com bucket privado e verificação de conteúdo, extensão, tamanho, autor, organização, conta e conversa. Não há importação nem chamada do provedor WhatsApp.
- Imagem e mensagem INTERNAL são salvas na mesma transação, com claim atômico do upload e resposta idempotente nas repetições. Fila, responsável, status e primeira resposta do atendimento permanecem sem alteração.
- Comentários continuam permitidos sem assumir o chamado e após a finalização, respeitando a permissão de edição. Preview/download passam pela rota autenticada de anexos, sem dependência da API externa.
- 54 testes aprovados em seis arquivos, incluindo anexos externos existentes, colagem/deduplicação, conteúdo inválido, escopo, repetição/conflito e visualização privada. TypeScript sem erros. Nenhuma imagem/comentário real foi enviado ou salvo durante a validação.
