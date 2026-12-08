# Validação do lote de 08/12/2026 — tema, perfis e carga

Prévia local: http://127.0.0.1:3012/validation-08-12 (dados demonstrativos; sem escrita na produção).

- [x] Paleta natalina: superfícies, cabeçalho, menu, busca, tabela de perfis, botões e switches.
- [x] Papai Noel, gorros, luzes; TV com decoração própria visível em tela cheia.
- [x] Escada lateral: rolagem passiva, limitada por requestAnimationFrame, sem atualizar estado React; reduz movimento quando solicitado pelo dispositivo.
- [x] Rolagem conferida no navegador: posição do Papai Noel passou de 100% para 0,54% ao avançar o menu.
- [x] Login: acesso à direita; cartões, textos, links e fundo acompanham a campanha ativa (Natal e Dezembro Vermelho conferidos).
- [x] WhatsApp: fundo com padrão da marca na paleta; balões de envio e recebimento em tons suaves; documento longo quebra dentro do balão (largura do link 596px, balão 620px; sem overflow).
- [x] Perfis: catálogo único para servidor e editor; linhas próprias de Colaboradores, Obrigações e Campanhas; permissões ausentes em editores antigos são preservadas.
- [x] Acesso: menu falha fechado; APIs dos novos módulos respeitam visualização e ações; escopo de organização e carteira mantido.
- [x] Menu: Colaboradores em Visão Geral; Campanhas em Administração.
- [x] Impostos/Folha/Benefícios: início em janeiro de 2027 no seletor, servidor e alertas; migração encerra só avisos fiscais anteriores, sem apagar guias, regras ou dados financeiros.
- [x] Colaboradores: carrossel com carga em horas, capacidade e pontos de atenção; detalhamento em modal; estimativas incompletas não indicam capacidade livre.
- [x] Medidores: porcentagem e legenda curta dentro; demanda em horas abaixo, sem cruzar o círculo.
- [x] Temas Claro, Escuro e Natal conferidos. Decoração oculta nos dois primeiros.
- [x] Tela estreita 480px: sem overflow do documento; carrossel passou de 0 para 400px ao usar a seta.
- [x] Visão da TV em 1920×1080: cabeçalho decorativo e indicadores legíveis; viewport de teste restaurado.
- [x] 75 testes distintos aprovados entre os relatórios visual-tests e access-tests (perfis, APIs, carteira, competência, avisos, estimativas e painel).

Publicação deste lote autorizada pelo usuário em 08/12/2026, após a validação visual. A migração de avisos é aplicada pelo bootstrap da implantação; não foi executada na produção durante a prévia.
