# Preservação de anexos e respostas de e-mail

- Recebimento: trigger transacional cria trabalho independente da abertura pelo operador; backfill idempotente cobre os seis meses anteriores e arquivos já preservados.
- Cópia: bucket privado, streaming sem base64, conferência de tamanho, checksum SHA-256, objeto imutável e confirmação transacional. Tamanho suportado depende da capacidade real do Storage, com limite absoluto de 2 GB; falhas não são apresentadas como sucesso.
- Concorrência: uma concessão global limita a duas cópias simultâneas, com concessões individuais, recuperação após interrupção e prioridade para anexos novos. Falhas transitórias repetem com espera; indisponibilidade persistente continua visível e recebe tentativa diária por seis meses.
- Retenção: nenhuma limpeza automática dos objetos foi criada. A referência salva fica protegida contra exclusão/alteração por seis meses após a preservação.
- Segurança: mesma organização e conta física, autorização antes do download, URL privada temporária e acesso à cópia independente da conexão ativa. Downloads externos usam HTTPS, DNS público fixado e nova validação de redirecionamentos.
- Monitor: contagens de cópias, pendências e falhas no painel de conexões; alerta para novos anexos aguardando mais de cinco minutos.
- E-mail: assunto RFC 2047 UTF-8, threadId original, In-Reply-To e References. Ausência de Message-ID original impede iniciar silenciosamente outro e-mail.
- Limite histórico: arquivo que já desapareceu do provedor e nunca foi salvo não pode ser reconstruído. Não houve envio de mensagem ou e-mail real durante os testes.
- Validação automatizada: testes locais de fila/Storage simulados, streaming, escopo de conta, downloads autorizados, monitor, webhook, cron e resposta Gmail; migração executada em PostgreSQL WASM local para confirmar transação, backfill, repetição e proteção de retenção.
- Fonte do contrato Gmail: https://developers.google.com/workspace/gmail/api/guides/threads
