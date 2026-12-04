# Triagem de e-mails

A referência funcional é a conversa “Vincular IA aos emails”, revisada em 04/12/2026. As tabelas dessa conversa são associações candidatas, não uma lista de identidades comprovadas. As contagens de amostra mencionadas no chat incluem buscas sobrepostas e não comprovam precisão nem cobertura total. Os arquivos de download citados no chat não estavam anexados; a base foi reconstruída apenas a partir do texto disponível.

## Base privada

O JSON com os endereços extraídos fica fora do Git público. Importar em Central de e-mails → menu → Triagem inteligente de e-mails. A importação sempre desativa a aprovação das regras e coloca o modo em simulação. Apenas nomes/aliases exatamente iguais e únicos sugerem vínculo inicial. Cadastro incompleto ou nome de grupo exige revisão do cliente e CNPJ. Não inventar documentos ausentes na fonte.

## Decisão

- Documento do tomador/cliente: 95 pontos; razão social/alias no assunto ou contexto de cliente: 90; endereço exato exclusivo: 85.
- Domínio corporativo aprovado: 70, apenas sugestão. Domínios públicos, plataformas e grupos compartilhados não identificam clientes sozinhos, inclusive subdomínios.
- Estes pontos são critérios heurísticos, não probabilidade estatística de acerto. A partir de 85 pode haver distribuição, desde que exista um único cliente forte e responsável ativo.
- Contas a pagar e receber usam os responsáveis atuais do cadastro. Folha, impostos, conciliação e ambiguidade financeira ficam sem operador automático para revisão. Conteúdo de autenticação e clínico não é distribuído automaticamente.
- Dois clientes fortes ou conflito com ex-cliente: conferência manual. Não escolher por coincidência de marca ou domínio.
- Regras de ex-cliente exigem identificador validado. Movem apenas para Spam do Hub, sem excluir nem alterar o Gmail. Nunca bloquear uma plataforma compartilhada inteira.
- Correções explícitas de identidade existentes continuam alimentando o vínculo; não há aprendizagem implícita de todo remetente.
- Analisam-se assunto, conteúdo textual atual, destinatários, destinatário original encaminhado e nomes de anexos. Não há leitura/OCR automática do conteúdo dos anexos nesta etapa.

## Ativação e controle

O padrão é SIMULATION, preservando o classificador existente. A nova política pode ser simulada em até 30 chamados Gmail recentes, inclusive arquivados, sem modificar mensagens, atribuições ou Gmail. Conferir cliente atual, proposto, assunto, categoria, responsável e motivo.

Para salvar AUTOMATIC, o mesmo conjunto de regras deve ter sido simulado com pelo menos uma mensagem nas últimas 24 horas. Isso é uma proteção de processo, não uma certificação automática de precisão. Regras importadas só participam depois de aprovadas pela gestão.

Configuração isolada por organização, edição restrita à gestão com permissão de edição, controle de concorrência e auditoria. A tabela tem RLS habilitado e é acessada somente pelo servidor. A base de referência não é enviada a serviços de IA. O mecanismo é local e determinístico, sem custo por classificação.

O automático atua na classificação de novas mensagens e nos fluxos existentes que solicitam classificação. Salvar a política não redistribui o histórico. O comando existente de reidentificação mantém suas proteções: não alterar conversas respondidas, editadas manualmente ou arquivadas.

## Validação

Testes unitários do motor, integração com classificador, API de gestão e reprocessamento cobrem conflito entre empresas, fornecedor versus tomador, plataformas, ex-clientes, responsáveis inativos, isolamento, simulação e concorrência. Não se pode apresentar os testes sintéticos como resultado de validação dos e-mails reais da operação.
