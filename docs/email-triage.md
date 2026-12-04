# Triagem de e-mails

A referência funcional é a conversa “Vincular IA aos emails”, revisada em 04/12/2026. As tabelas dessa conversa são associações candidatas, não uma lista de identidades comprovadas. As contagens de amostra mencionadas no chat incluem buscas sobrepostas e não comprovam precisão nem cobertura total. Os arquivos de download citados no chat não estavam anexados; a base foi reconstruída apenas a partir do texto disponível.

## Base privada

O JSON com os endereços extraídos fica fora do Git público. Importar em Central de e-mails → menu → Triagem inteligente de e-mails. A importação cruza os nomes e aliases com clientes ativos; vínculos únicos e específicos são preparados automaticamente, sem atribuição de responsável. Marcas compartilhadas e cadastros ausentes ficam sem confirmação. Cadastro incompleto ou nome de grupo exige revisão do cliente e CNPJ. Não inventar documentos ausentes na fonte.

## Decisão

- Documento do tomador/cliente: 95 pontos; razão social/alias no assunto ou contexto de cliente: 90; endereço exato exclusivo: 85.
- Domínio corporativo exclusivo já vinculado no cadastro ou em referências confirmadas: 85. Um domínio informado sem vínculo de endereço permanece em 70, apenas sugestão. Domínios públicos, plataformas e grupos compartilhados não identificam clientes sozinhos, inclusive subdomínios.
- Estes pontos são critérios heurísticos, não probabilidade estatística de acerto. A partir de 85 pode haver identificação, desde que exista um único cliente forte.
- Nesta primeira etapa apenas o cliente e a categoria são identificados. A atribuição automática de responsável está desligada; responsáveis, situação e datas existentes são preservados. Conteúdo de autenticação e clínico não é distribuído automaticamente.
- Dois clientes fortes ou conflito com ex-cliente: conferência manual. Não escolher por coincidência de marca ou domínio.
- Regras de ex-cliente exigem identificador validado. Movem apenas para Spam do Hub, sem excluir nem alterar o Gmail. Nunca bloquear uma plataforma compartilhada inteira.
- Correções explícitas de identidade existentes continuam alimentando o vínculo; não há aprendizagem implícita de todo remetente.
- Analisam-se assunto, conteúdo textual atual, destinatários, destinatário original encaminhado e nomes de anexos. Não há leitura/OCR automática do conteúdo dos anexos nesta etapa.

## Ativação e controle

O padrão é SIMULATION, preservando o classificador existente. A nova política pode ser simulada em até 30 chamados Gmail recentes, inclusive arquivados, sem modificar mensagens, atribuições ou Gmail. Conferir cliente atual, proposto, assunto, categoria, responsável e motivo.

A identificação automática pode ser ativada sem escolher responsáveis. A distribuição de responsáveis permanece desligada; se for habilitada futuramente, exige uma simulação correspondente nas últimas 24 horas. Regras ambíguas continuam sem confirmação. Simulação não certifica precisão estatística.

Configuração isolada por organização, edição restrita à gestão com permissão de edição, controle de concorrência e auditoria. A tabela tem RLS habilitado e é acessada somente pelo servidor. A base de referência não é enviada a serviços de IA. O mecanismo é local e determinístico, sem custo por classificação.

O automático atua na classificação de novas mensagens e nos fluxos existentes que solicitam classificação. Salvar a política não redistribui o histórico. O comando de identificação preenche somente clientes ainda não vinculados, preservando correções explícitas de cliente e mensagens arquivadas. Ele não redistribui responsáveis nem muda o andamento por identificar um cliente.

## Validação

Testes unitários do motor, integração com classificador, API de gestão e reprocessamento cobrem conflito entre empresas, fornecedor versus tomador, plataformas, ex-clientes, responsáveis inativos, isolamento, simulação e concorrência. Não se pode apresentar os testes sintéticos como resultado de validação dos e-mails reais da operação.

## Sincronização e spam

A consulta de mensagens atuais usa um cursor próprio e tem prioridade sobre o histórico de 30 dias, cuja página é independente. O cursor só avança após concluir a gravação de todo o delta. Expiração do histórico usa baseline capturado antes de listar e agenda recuperação; não apaga a caixa. Importação histórica tem orçamento curto de 15 segundos para não segurar novas chegadas. Polling em torno de um minuto, com trava por conexão. A sincronização manual ignora o intervalo, consulta o topo atual e aguarda resultado real; não quebra uma trava de importador ativo.

Cabeçalhos X-Original-Sender, Reply-To único em caixas de repasse, Delivered-To e equivalentes complementam a identificação, sem mudar o remetente exibido ou o destino da resposta. Os metadados são privados e ficam na mensagem.

Marcar spam pela gestão aprende o endereço original ou o par caixa de repasse + remetente específico. Não aprende nomes genéricos como Financeiro ou o domínio de uma caixa compartilhada. A regra vale para futuros e-mails e aplica-se também aos correspondentes ainda na caixa, preservando concluídos e arquivados. Não é spam desativa a regra para novas chegadas; os demais e-mails já movidos continuam disponíveis na pasta Spam para restauração. Nada é excluído no Gmail.

A gestão pode usar **Cancelar recuperação dos antigos** em Conexão Gmail. A escolha é persistente e independente dos checkpoints do worker: interrompe o histórico entre mensagens, mantém o que já foi importado e preserva a sincronização de novas chegadas. Desconectar a conta não é necessário.

**Marcar como não lido** na barra do e-mail aberto remove apenas a confirmação de leitura do próprio usuário e fecha a leitura. O e-mail continua na mesma pasta, com cliente, responsável e status preservados. A próxima abertura registra nova leitura. Ações de leitura e não lido deste navegador são serializadas por e-mail para evitar que uma confirmação em andamento desfaça a ação; a lista sempre volta a usar o estado atual do servidor.
