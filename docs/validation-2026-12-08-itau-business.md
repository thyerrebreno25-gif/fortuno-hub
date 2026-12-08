# Correção de leitura de fatura Business e retirada de luzes

- Reprodução local com PDF.js, usando o mesmo agrupamento de linhas e coordenadas do navegador.
- Falha: vencimento sem dois-pontos, em quadro separado, intercalado com rótulos de pagamento. Sem vencimento/fechamento o leitor não percorria os lançamentos.
- Correção: busca limitada à mesma página e coluna do vencimento; mantém fallback de cabeçalho compacto e ajusta ano de fechamento na virada dezembro/janeiro.
- PDF novo: de zero para 86 lançamentos, total somado conciliado com o documento; todos os anos dos lançamentos conferidos. PDF anterior: mantém 54 lançamentos e mesmo vencimento, sem alterar o leitor de duas colunas.
- Fatura aberta ganha aviso de conferência, sem tratar a prévia como fechamento definitivo. Nenhum lançamento foi enviado ao Conta Azul durante a validação.
- Erro de leitura persistente na própria tela, com foco/rolagem para o aviso, inclusive quando popups estão silenciados.
- Pisca-pisca removido da renderização do tema e do pseudo-elemento do painel da TV; escada, Papai Noel e gorros preservados.
- 12 testes aprovados; TypeScript e lint sem erros; histórico e diff conferidos. PDFs e extrações reais ficam somente em tmp/, fora do Git.
- QA visual local: zero elementos de luzes no Hub; pseudo-elemento de luzes da TV com content none.
