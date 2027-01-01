# NAILPAINT — Documento de Design (GDD) v0.1

> Escrito para o time de desenvolvimento e para o dono do projeto. Versão inicial, para ser revisada na fase de protótipo.

## 1. Visão

Um simulador de nail design em 3D, feito para celular, com toque como pincel. O jogador faz o atendimento completo, da remoção do esmalte antigo ao acabamento final, e pode trabalhar sobre uma unha padrão ou sobre a própria unha, a partir de uma foto.

Referência de sensação: o relaxamento de um jogo de assistir e criar, com a precisão de uma técnica real.

## 2. Plataformas

- iPhone (iOS) e Android. Prioridade: celular intermediário, que é o público de massa.
- Web: fora do escopo do lançamento.

## 3. Ciclo de um atendimento

1. **Cliente:** pedido com estilo, tempo e requisitos (ex.: "francesinha com glitter dourado").
2. **Preparação:** remover esmalte antigo (algodão), tratar a cutícula, lixar (grana e ângulo), dar formato.
3. **Base:** base coat, com espessura controlando a opacidade.
4. **Esmalte e efeitos:** cor, gradiente, glitter, holo, cremoso, fosco, magnético.
5. **Detalhes:** pincel fino, carimbo, strass, chrome, francesinha.
6. **Gel ou postiça (opcional):** aplicar, curar na lâmpada (minijogo de timing) ou colar e lixar a emenda.
7. **Acabamento:** top coat, secagem e foto final do "antes e depois".
8. **Avaliação:** nota por aderência ao pedido, precisão e criatividade. Recompensa em moeda do jogo.

## 4. Modos

### 4.1 Atendimento livre
Unha padrão ou a própria unha (ver seção 6). Sem pressão de tempo.

### 4.2 Atendimento de cliente
Pedidos com requisitos. Nota pela aderência ao pedido.

### 4.3 Desafio de modelo (novo)
- O jogo mostra um modelo de exemplo (imagem e, em seguida, o próprio mesh).
- O jogador tem **alguns minutos** para reproduzir o modelo com os mesmos detalhes.
- Pontuação por semelhança visual (cor, brilho, formato, detalhes), não por tempo apenas.
- Ranking semanal e modelo da semana. Modelos enviados pela comunidade só após moderação.

## 5. Mecânicas de toque

- Pincel: traço suavizado (filtro One Euro), pressão via `PointerEvent` quando disponível.
- Lixa: grana 80 → 400 reduz rugosidade; buffer devolve o brilho.
- Algodão com acetona: apaga a camada de esmalte onde passa.
- Cutícula: pusher em área pequena, com erro leve que reduz a nota. Sem conteúdo gráfico de sangue.
- Lâmpada de cura: minijogo de timing.
- Replay: o traço é gravado como sequência de comandos, não como vídeo. Serve para desfazer, para replay e para timelapse compartilhável.

## 6. Captura da unha do jogador (foto)

- Detecção da mão e segmentação da unha **no aparelho**, sem upload por padrão.
- O jogador ajusta o contorno manualmente.
- Consentimento explícito antes do uso da câmera. Foto salva só localmente, a não ser que o jogador compartilhe.
- Testar com diversos tons de pele e iluminações antes do lançamento.

## 7. Realismo visual

- Material PBR com clearcoat para o verniz, rugosidade e normal map.
- Glitter e holo como shaders com variação por ângulo.
- Iluminação de estúdio de salão, com reflexo de ambiente.
- Textura de 1024 px no protótipo. Ajustar por aparelho.
- Qualidade alvo: fotorrealista no close-up, estilizado nos planos abertos, se necessário para performance.

## 8. Áudio

- Trilhas e efeitos. Estilo moderno, de salão de alto padrão.
- Efeitos: lixa, clique de pote, pincel, secagem, lâmpada.
- Escolha de trilhas: fase posterior. Usar sons temporários licenciados ou gerados durante o protótipo.

## 9. Monetização

Freemium. Nada que dê vantagem de jogo por dinheiro.

- **Cosméticos e materiais especiais:** gel, metal, holo, efeitos premium. Comprar para usar no atendimento.
- **Unhas postiças:** formatos e acabamentos premium.
- **Detalhes especiais:** strass, adesivos, chrome.
- **Compras únicas e pacotes de moeda.**
- **Sem loot box com recompensa aleatória paga.** Se houver qualquer item aleatório, mostrar probabilidades e cumprir a regra das lojas.
- Anúncios recompensados opcionais, se fizer sentido.

## 10. Captura de leads

- Cadastro opcional, com consentimento explícito e finalidade descrita (ex.: novidades, lançamentos, ofertas).
- Coleta mínima: e-mail ou telefone, com opt-out fácil.
- Armazenamento e uso conforme LGPD. Rascunho em `legal/`.
- Não coletar dados biométricos da foto. A foto fica no aparelho.
- Não usar leads de menores de idade. Cadastro com verificação de idade quando exigido.

## 11. Públicos e acessibilidade

- Modo relaxado: sem tempo, sem erro.
- Modo guiado: contornos pontilhados, encaixe de formato, estêncil.
- Daltonismo: paleta alternativa.
- Alvos de toque grandes, opção sem som, legendas para sons importantes.
- Sem pay-to-win: a compra acelera a estética, não o acesso.

## 12. Fases de desenvolvimento

1. **Protótipo de feeling:** uma unha, pincel, lixa e algodão. Critério: o jogador fica 10 minutos pintando sem notar o tempo.
2. **Fatia vertical:** um atendimento completo, 3 clientes e um desafio de modelo. Critério: 5 pessoas de fora jogam sem explicação.
3. **Sistemas:** todas as etapas, progressão, catálogo, salão, loja.
4. **Foto e replay:** unha do jogador, galeria, timelapse.
5. **Polimento e lançamento:** som final, haptics, otimização, lançamento suave medindo retenção (D1, D7) e duração da sessão.

## 13. Riscos

- Pincel que não responde bem no toque. Maior risco. Testar primeiro.
- Realismo caro em aparelho fraco. Textura e shader com níveis de qualidade.
- Foto que falha em certos tons de pele ou luz. Testar cedo.
- Escopo. Cortar etapas se a fatia vertical não fechar.
- Regras das lojas para compras, leads e menores. Revisar antes de enviar.

## 14. Limites desta máquina

O notebook tem 8 GB de RAM e GPU integrada. O editor da Unity e os testes de shader vão ser lentos aqui. Testes de desempenho e de toque precisam ser feitos em celular real.
