# Validação — conexões e faturas Sicoob

## Conexões e alertas
- Painel restrito a Master/Admin ativos com permissão de Configurações. Consultas sempre limitadas à organização autenticada. Nenhum token é selecionado para a interface.
- Inventário: Gmail, relatórios 08h/13h no Google Chat, WhatsApp/Uazapi, Conta Azul por cliente, Google Agenda por colaborador, Notion, Fathom e automações. Banco de dados observado pelas consultas; autenticação, armazenamento, Resend e IA indicam configuração presente sem prometer teste de entrega.
- Gmail: autorização/falha da última consulta, ausência de sincronização por mais de 7 minutos e aviso distinto quando somente a notificação imediata está inativa. Caixa desativada é pausada.
- Relatórios: acesso ao espaço por consulta sem envio de mensagem. Compara entrega da revisão atual à última janela de dia de semana já vencida, com tolerância de 10 minutos; falhas anteriores não desaparecem na virada do dia/fim de semana.
- Monitor independente no pg_cron a cada cinco minutos, com token em Vault. Uma lease por organização evita concorrência entre execuções e consultas manuais. Manual: mínimo de um minuto; automático: cinco.
- O job principal registra heartbeat sem impedir as tarefas se o registro falhar. O monitor sinaliza heartbeat atrasado. Nenhuma alteração nas cadências de Gmail, WhatsApp ou envios.
- Um incidente por conexão enquanto houver falha; transação e advisory lock impedem duplicação. Recuperação fecha aviso e destinatários; nova falha gera novo episódio. Consulta indeterminada não fecha incidente.
- Destinatários: Master ativos; Admin ativos apenas se não houver Master. Avisos e sino mantêm o controle de silêncio já existente. Gestão de avisos também respeita os destinatários. Avisos do monitor só podem ser lidos, sem exclusão/finalização manual.
- Sem testes de envio de e-mail/WhatsApp/relatório ou alteração de conexões de produção.
- Limites: monitor interno depende do funcionamento do banco/agendador e do Hub para exibir alertas; indisponibilidade total exige observabilidade externa. Resend, IA, Supabase Auth/Storage indicam configuração, não sondagem ativa do provedor. Conta Azul, Agenda e Fathom refletem estados registrados nas operações existentes.
- Somente o build de produção instala o agendamento. Não executar build local, pois o bootstrap atua no banco real.

## Sicoob
- PDF fornecido com três páginas, duas seções de cartões e texto nativo. Páginas de movimentos/demonstrativo renderizadas e inspecionadas.
- Verificação local sobre o PDF real: 129 itens exportáveis, soma líquida 23.181,57; total declarado 23.181,57; diferença zero; ambos os subtotais conferem; sem avisos.
- Causas corrigidas: OCR obrigatório apesar de texto disponível; exclusão de estabelecimento começando por TOTAL; perda de valor internacional na linha seguinte; remoção de compras reais iguais por data/descrição/valor; soma absoluta que ignorava o sinal de créditos.
- Pagamento anterior fica não exportável. Crédito preservado como negativo; IOF e compra internacional classificados. A revisão e a exportação existentes já respeitam os sinais.
- Leitura nativa reaproveita as linhas já extraídas pelo dispatcher; OCR só para imagens/PDF sem movimentos textuais. Um worker para todas as páginas, com liberação dos recursos.
- Conferência em centavos, por cartão e total líquido. Não cria ajuste automático nem substitui o total do documento para aparentar validação.
- Testes persistentes usam dados sintéticos. O PDF e seus lançamentos completos permanecem somente nos arquivos locais de validação não versionados.

## Checagens finais
- 87 testes em 28 arquivos passaram, incluindo a extração real do PDF fornecido. Após ajuste da limpeza para PDFLoadingTask.destroy da versão instalada, os 3 testes do wrapper também passaram.
- TypeScript completo passou; ESLint dos arquivos alterados sem erros (um aviso anterior em navegação da página de Configurações). Histórico e git diff --check conferidos.
- Publicação imediata autorizada pelo usuário ao final da implementação.

## Retomada da publicação
- Build inicial 689ae75 falhou no bootstrap de Management com PostgreSQL 40P01 (deadlock), antes de compilar o aplicativo.
- Repetição limitada da transação completa para 40P01, 40001 e 55P03. Rollback obrigatório antes de repetir; erro permanente ou falha no rollback interrompe o processo. Sem execução do bootstrap no banco real durante testes locais.
- Correção de contenção validada por 10 testes em dois arquivos, sintaxe dos scripts e ESLint; sem execução de bootstrap local.

## Conferência em produção
- Deploy 84fa597 confirmado Ready/Latest/Production no domínio app.hubsuporte.shop, finalizado em 11/12/2026 15:23:56 BRT.
- Aba Conexões aberta com sessão Master. Busca por Gmail e verificação manual funcionaram; confirmação gravada e nove incidentes reais direcionados ao Master foram exibidos. Gmail ativo com sincronização recente, relatório 13h confirmado, WhatsApp novamente verificado sem envio de mensagem.
- Encontrado e corrigido o atalho do Notion; teste de regressão adicionado.
