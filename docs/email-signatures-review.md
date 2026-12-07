# Assinaturas de e-mail — prévia para aprovação

O trabalho está na branch `preview/email-signatures-2026-12-07`. Em 07/12/2026,
o usuário aprovou a implantação no código e pediu segurar a publicação para
adicionar outras alterações. As 14 artes estão aprovadas e incluídas no código;
não houve push nem publicação deste lote.

As 14 artes fornecidas pelo usuário foram mantidas em 575 × 185 pixels. Seis
recebem retratos novos identificados pelo nome do arquivo: Brunna, Diogo,
João Pedro Malta, João Gabriel, Breno e Micaele. Luana Gomes e os demais
retratos sem atualização identificada permanecem como estavam. Os nomes,
cargos, e-mails e demais dados impressos foram mantidos conforme as artes.

O usuário autorizou a montagem exata por código depois que a primeira edição
por IA recriou partes da arte e do QR Code. A imagem gerada por IA não integra
o pacote final. O gerador compara os pixels fora da fotografia e o QR Code
com os originais e recusa alterações nessas regiões.

## Revisão local

`scripts/build-email-signature-preview.mjs <receita.json> <pasta-de-saída>`
gera a galeria `index.html`, 14 PNGs, 14 prévias HTML, 14 mensagens `.eml` com
imagens CID e um relatório `validation.json`. Não acessa o Gmail, não envia
mensagens, não altera perfis e não aprova nem ativa assinaturas. Os arquivos
originais e a receita local não são enviados ao repositório.

## Integração preparada

O operador é identificado pelo e-mail da sessão autenticada, com correspondência
exata no catálogo. Não se escolhe uma assinatura pelo nome de exibição ou por
um parâmetro enviado pelo navegador. Uma pessoa sem correspondência mantém a
assinatura textual atual.

`approved-assets.json` contém as 14 artes aprovadas. Cada entrada tem o ID
do catálogo e `{approvedAt, sha256, base64}` da arte aprovada. O código
confere hash e dimensões; bytes diferentes dos aprovados não são usados. As
imagens ficam incorporadas por CID no MIME, sem URL pública ou consulta remota
por e-mail. O controle “Incluir assinatura Fortuno” continua sendo respeitado.

O envio de respostas usa o módulo compartilhado. `buildEmailMime` também aceita
novas mensagens sem os cabeçalhos de resposta, para reutilização pelo futuro
compositor. Esta mudança não cria uma tela de novo e-mail que ainda não existe.

Antes de ativar, conferir nome/cargo/e-mail dos 14 modelos, enquadramento,
renderização no Gmail e Outlook e o remetente da conexão Gmail. A assinatura
identifica o operador, mas não altera o endereço remetente da conta conectada.
