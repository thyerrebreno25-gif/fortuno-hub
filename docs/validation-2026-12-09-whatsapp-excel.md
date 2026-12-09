# Validação de anexos Excel — 09/12/2026

- Identificação leve do pacote Excel pelo diretório ZIP, sem extrair células ou executar macros.
- Planilha fornecida: XLSX nomeado como XLS; reconhecido antes do upload. Comparação confirmou os 52.253 bytes preservados integralmente, sem conversão dos dados.
- XLS legado preservado; reconhecimento dos pacotes XLSX/XLSM/XLSB e MIME canônico. Arquivos inválidos não são aceitos apenas por terem sido renomeados.
- O servidor repete a verificação e envia nome/MIME corretos ao provedor, mantendo o vínculo privado do anexo, controles de acesso e proteção contra envio duplicado.
- 41 testes aprovados nos módulos de arquivos, planilhas, área de transferência e rota de mídia. Um teste privado adicional com o arquivo fornecido também aprovado.
- TypeScript e ESLint dos arquivos alterados concluídos sem erros. Histórico de atualizações e diff conferidos.
- Nenhuma mensagem real enviada durante a validação; envio externo simulado nos testes.
