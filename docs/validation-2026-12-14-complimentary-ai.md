# Prioridade da oferta de tokens — 14/12/2026

O usuário confirmou a inscrição no benefício, adicionou US$5 e autorizou fallback pago de US$0,25/dia. O portal foi consultado somente para leitura: saldo US$5,00 e inscrição em fichas diárias gratuitas para todos os projetos. Nenhuma alteração de compartilhamento, compra ou criação de chave foi feita pelo agente.

## Fluxo e proteção

1. Base interna para perguntas reconhecidas.
2. Texto pelo modelo mais capaz confirmado no catálogo da chave (prioridade GPT-5.6 Terra, depois GPT-5.4 mini) até a margem local da cota maior (90% de 2,5M tokens/dia UTC).
3. GPT-6 Luna na cota menor (90% de 250k tokens/dia UTC, conforme lista oficial atual).
4. Fallback de texto GPT-6 Luna, sujeito ao teto local diário de US$0,25 e ao limite de requisições.
5. Sem saldo previsto para a próxima chamada: manter base interna.

O teto de requisições foi configurado como 600/dia para dar folga à média de 300. O teto de texto é por dia de Brasília. As cotas gratuitas zeram às 00h UTC (21h de Brasília), são compartilhadas com outros usos da organização OpenAI e dependem da elegibilidade efetiva do projeto da chave.

Reservas transacionais cobrem entrada conservadora, saída máxima e contexto anterior, antes da rede. O consumo informado pela API substitui a reserva. Falhas sem confirmação preservam a reserva. O controle não consulta o faturamento global: rota elegível é estimada, não comprovante de isenção. Uso externo, mudança/expiração da oferta ou taxas adicionais podem afetar a fatura.

Não há retries automáticos nem ferramentas hospedadas cobradas por busca. Transcrições de áudio continuam fora da oferta e do teto de fallback de texto, com sua cobrança própria. O painel explicita essa separação.

Consultas de acessos do Notion permanecem internas; seu conteúdo não é usado para elaboração compartilhada nem como histórico externo. Anexos conhecidos seguem aos leitores locais. Anexos sem leitor não são enviados à IA compartilhada. Credenciais identificadas são bloqueadas na rota compartilhada.

## Previsão solicitada

300 requisições/dia × (2.000 tokens de entrada + 500 de saída) = 750.000 tokens/dia, 30% da cota maior. Sem benefício, o fallback GPT-6 Luna (US$0,10/M entrada e US$0,50/M saída) seria US$0,135/dia; US$4,05/30 dias e aproximadamente 37 dias com US$5. Com o benefício aplicado e sem outros usos consumindo a cota, estimativa de texto: US$0/dia.

Câmbio do cenário do usuário, R$5,50/USD: R$22,28 por 30 dias se todo o volume fosse pago. Não é cotação corrente.

## Referências e validação

- https://help.openai.com/en/articles/10306912-sharing-feedback-evaluation-and-fine-tuning-data-and-api-inputs-and-outputs-with-openai
- https://developers.openai.com/api/docs/models/gpt-5.4-mini
- https://developers.openai.com/api/docs/models/gpt-6-luna

Testes de roteamento, cota integral, tetos, isolamento, UTC/Brasília, credenciais e uso real registrado; migrações e reserva exercitadas em PostgreSQL local isolado. Prévia de componentes reais validada no navegador sem chamadas pagas. Não foi executado build local com scripts de produção.

Resultado final: 215 testes em 23 arquivos, TypeScript e ESLint aprovados. Uma execução paralela teve falha transitória de carregamento de worker; a nova execução com dois workers passou integralmente.

## Validação de acesso real e refinamento

O teste de apresentação retornou HTTP403 / model_not_found para GPT-5.4 mini, sem uso de tokens informado. O Hub passou a consultar GET /v1/models com a mesma chave, persistindo somente IDs elegíveis e horário de verificação. Modelos rejeitados nas últimas 24h são excluídos. Prioridade por capacidade: GPT-5.6 Terra, depois GPT-5.4 mini, somente quando constarem no catálogo; modelos 4.1/nano não entram como substitutos automáticos. Sem confirmação de um modelo da cota maior, a rota usa GPT-6 Luna na cota menor e o fallback de texto autorizado. Não há tentativa automática em outro modelo após erro de geração.

A escolha é reavaliada pelo botão Verificar modelos da chave. O teste de catálogo não gera texto; a inferência real continua necessária para confirmar a liberação efetiva. Antes de confirmar a implantação funcional, verificar a seleção e uma chamada genérica no Hub.

Validação adicional do catálogo: 46 testes em 7 arquivos e TypeScript/ESLint aprovados; validação de migração com PostgreSQL isolado incluída.
