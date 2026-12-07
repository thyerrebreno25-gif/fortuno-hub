# Assinaturas de e-mail — prévia para aprovação

O trabalho está na branch `preview/email-signatures-2026-12-07`. Em 07/12/2026,
o usuário aprovou a implantação no código e pediu segurar a publicação para
adicionar outras alterações. As 14 artes estão aprovadas e incluídas no código;
não houve push nem publicação deste lote.

As 14 assinaturas são PNGs de 1150 × 370 pixels, exibidas em 575 × 185 no
e-mail. A base vem do editável fornecido pelo usuário no Canva, exportado
oficialmente como PDF de impressão RGB sem achatamento, com Montserrat
Regular e SemiBold incorporadas, e rasterizado a partir dos vetores.
Não foi ampliada uma imagem pequena para simular detalhes dos textos.

Oito retratos estão atualizados: Brunna, Diogo, João Pedro Malta, João Gabriel,
Breno, Micaele, Eduarda e Luana Cordeiro. As duas últimas foram identificadas
explicitamente pelo usuário, nessa ordem. Luana Gomes e os outros cinco
retratos permanecem os do editável original. O arquivo original do Canva não
foi modificado. A moldura usa curvas com antialiasing, sem recorte por pixels
da foto antiga, corrigindo a borda irregular de Micaele.

O usuário autorizou a montagem exata por código depois que a primeira edição
por IA recriou partes da arte e do QR Code. A imagem gerada por IA não integra
o pacote final. O gerador compara os pixels fora da fotografia/moldura e o
QR Code com a exportação original na mesma resolução, recusando alterações
fora da região autorizada. A codificação PNG é sem perdas.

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
