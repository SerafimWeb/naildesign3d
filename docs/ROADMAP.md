# Roadmap — NAILPAINT

Como transformar o simulador num passatempo que vicia, que dá vontade de mostrar e que paga as contas. Atualizado em 2027-01-01.

## Onde estamos

O "brinquedo" já é bom: esmalte líquido de verdade, mão com 5 dedos, cutícula que sangra, corte e lixa com formato, gel e UV, nota com harmonia. O que falta é o **jogo em volta do brinquedo**: motivo para jogar mais uma, motivo para voltar amanhã e motivo para mostrar para alguém.

## O que faz um jogo assim viciar

1. **Rodada curta e satisfatória.** Uma cliente tem que caber em 2 a 4 minutos. Dez minutos para 5 unhas é bom para o modo calmo, mas o padrão precisa ser rápido.
2. **Reação imediata.** A cliente reage enquanto você trabalha (sorri, faz careta com o machucado, comenta a cor) e no fim deixa gorjeta, estrelas e uma frase.
3. **Um passo a mais sempre à vista.** "Faltam 40 moedas para o esmalte holográfico." Sempre tem algo desbloqueando.
4. **Dificuldade que cresce com o jogador.** As primeiras clientes pedem "vermelho, redonda". Depois vêm francesinha, degradê, nail art e pedidos com prazo e cliente impaciente.
5. **Coisas para mostrar.** O resultado vira um vídeo curto, do antes e depois em timelapse, pronto para o TikTok. É o motor viral: o jogo é gostoso de assistir.

## Fases

### Fase A — Gostoso de jogar (próxima)
- **Cliente com personalidade:** rosto ou avatar simples, humor, reações ao vivo e gorjeta no fim.
- **Modo rápido:** 1 unha em 90 s, para aprender e para jogar no ônibus.
- **Primeira cliente guiada:** um tutorial de 60 s que ensina fazendo, um passo de cada vez.
- **Capricho visual:** brilho quando a unha fica perfeita, faísca na lixa, gota de esmalte, vibração curta nos acertos.
- **Sopro pelo microfone:** agora que o jogo está em HTTPS, dá para assoprar de verdade.

### Fase B — Voltar amanhã
- **Progressão do salão:** nível, salão que melhora (cadeira, luz, prateleira de esmaltes), ferramentas e cores desbloqueadas.
- **Cliente do dia e desafio diário:** o mesmo pedido para todos, com ranking do dia.
- **Missões semanais** ("3 francesinhas perfeitas") e sequência de dias seguidos.
- **Álbum:** coleção dos designs que você já fez, com as melhores notas.

### Fase C — Mostrar para os outros (o motor viral)
- **Replay em vídeo vertical (9:16):** o antes e depois acelerado, com som, marca e link para jogar. Gravado no próprio navegador e compartilhado direto.
- **Desafie uma amiga:** um link com o mesmo pedido; quem tirar a nota maior ganha.
- **Vitrine:** os designs da comunidade, com curtidas.

### Fase D — Loja (compras dentro do jogo)
O que vender, sempre cosmético e sem atrapalhar quem não paga:

- **Esmaltes especiais:** holográfico, cromado, olho de gato (magnético), termocromático (muda com a temperatura), que muda com o UV, aurora, glitter grosso.
- **Nail art:** adesivos, strass, pedrarias, carimbos, folhas de ouro.
- **Unhas postiças:** de gel, acrílico, metal, tips, no formato que quiser.
- **Salão:** temas, móveis, iluminação, música.
- **Passe de temporada** com recompensas e opção de remover anúncios.

Regras de honestidade: nada de caixa-surpresa paga. O jogador sempre vê o que compra. A moeda do jogo também se ganha jogando.

**O que isso exige:**
- Contas e inventário num backend (Supabase, como os outros projetos da casa).
- Pagamento por Pix e cartão (Mercado Pago ou Stripe, com webhook confirmando o pagamento no servidor, nunca no navegador).
- Captura de leads com consentimento (LGPD): e-mail opcional em troca de um esmalte grátis.

## Roblox: vale a pena?

**O que o Roblox oferece de bom:**
- Um público enorme e social, com descoberta dentro da plataforma.
- Pagamento nativo em Robux (game passes, produtos) e multiplayer pronto.

**O que pesa contra migrar agora:**
- **É outro jogo, do zero.** O Roblox roda Luau dentro do Roblox Studio. Nada do código atual (Three.js, física do esmalte) é reaproveitado, só o design. Dá para escrever o código em arquivos com o Rojo (eu escrevo o Luau), mas publicar e configurar exige o Studio e a sua conta Roblox.
- **O esmalte líquido fica limitado.** Editar textura pixel a pixel (EditableImage) em jogo publicado exige que o dono tenha 13+ anos, identidade verificada e opt-in. Há limite de 1024×1024, e só uma imagem editável é atualizada por quadro na tela ([docs do EditableImage](https://create.roblox.com/docs/reference/engine/classes/EditableImage), [DevForum](https://devforum.roblox.com/t/client-beta-in-experience-mesh-image-apis-now-available-in-published-experiences/3267293)). A física fina que é o nosso diferencial teria que ser simplificada.
- **O repasse é baixo.** O DevEx paga US$ 0,0038 por Robux ganho, com mínimo de 30.000 Robux, cerca de US$ 114 ([DevEx](https://create.roblox.com/docs/production/monetization/developer-exchange)). Na web, com Pix ou cartão, o dinheiro é quase todo seu.
- **O sangue muda a classificação.** "Sangue leve e irreal" cabe na classificação Minimal. Sangue realista empurra para Moderate, que tira o jogo das faixas infantis ([classificação de conteúdo](https://create.roblox.com/docs/production/promotion/content-maturity)). No Roblox o machucado teria que ser caricato.
- **O gênero já é concorrido lá.** Existem vários jogos de salão de unhas. O diferencial teria que ser social: um salão multiplayer em que uns são manicures e outros clientes, com avaliações e desfile.

**Recomendação:**
- Manter a **web como produto principal e laboratório**. O caminho viral é TikTok → link → joga em um toque, sem instalar nada, e a receita fica com você.
- Fazer o **Roblox como segundo produto**, depois que a web provar o loop (retenção, tempo de sessão, compartilhamentos). Seria um protótipo pequeno e social: salão multiplayer com 1 unha por cliente.
- Vale o mesmo para as lojas de aplicativo: empacotar a web com Capacitor quando houver conta de desenvolvedor.

## Como saber se está funcionando

| Métrica | O que mostra | Meta inicial |
|---|---|---|
| % que termina a 1ª cliente | se o começo é claro | > 70% |
| Retenção no dia seguinte (D1) | se deu vontade de voltar | > 30% |
| Retenção em 7 dias (D7) | se virou hábito | > 12% |
| Tempo médio por sessão | se é gostoso | > 8 min |
| Vídeos compartilhados por 100 jogadores | se é viral | > 5 |

Para medir, basta um contador de eventos simples e anônimo, sem dado pessoal, que também entra no backend da Fase D.

## Ordem sugerida das próximas entregas

1. Cliente com reação e gorjeta, e o modo rápido de 1 unha (Fase A).
2. Replay em vídeo vertical para compartilhar (Fase C, adiantada porque é o que traz gente).
3. Progressão do salão e desafio diário (Fase B).
4. Backend com contas, inventário e loja com Pix (Fase D).
5. Protótipo Roblox, se os números da web justificarem.
