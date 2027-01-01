# Decisões

Registro curto das decisões do projeto. Mais recente no topo.

## 2027-01-01: Cliente com reação e gorjeta, e modo Rápido

- **Cliente (`src/client.ts`):** cada rodada com tempo tem uma cliente com nome e um de 4 jeitos (paciente, exigente, apressada, tagarela). Ela tem humor de 0 a 100, mostrado no rosto e numa barrinha, e fala num balão (no máximo uma fala a cada 3,5 s, para não virar matraca).
- **O que mexe no humor:** machucar (-20, ou -26 na exigente, com careta na hora); escolher uma cor do pedido (+4) ou fora dele (-5/-8); terminar uma unha (+3); soprar e UV (ela comenta); a demora (cada jeito começa a se irritar num ponto diferente do relógio); ficar parada (depois de 20 s ela reclama).
- **Pagamento:** serviço = nota × valor base (Desafio 50, Rápido 20). Gorjeta = até 60% do base, escalada pela nota, pelo humor e pelo jeito dela. É zero se o humor ficou abaixo de 20, se a nota foi abaixo de 40 ou se houve mais de um machucado. A tela final mostra o rosto, a frase de despedida, o serviço, a gorjeta e o total.
- **Modo Rápido:** uma unha só (indicador a mínimo, sorteada) em 90 s. Ela chega sem esmalte velho e já abre no cortador, para o tempo ir para formato e pintura. A nota considera só aquela unha; sem harmonia, as outras partes são reescaladas para 100. Serve como sessão curta de celular e vale menos moeda.
- **Cores do pedido (`orderColors`):** lidas da própria miniatura do desenho (cores que cobrem 12% ou mais), então a cliente reconhece "a cor certa" em qualquer desenho novo sem cadastro manual.

## 2027-01-01: Mão nova, corte preciso, zoom, interface e esteira com rollback

- **Pedido do dono:** a mão parecia aleijada; o corte ia além da linha tracejada; quer zoom para trabalhar com capricho, ferramentas mais assertivas, interface e botões melhores; deploy e CI/CD mais inteligentes; plano para viciar, vender e avaliar o Roblox.
- **Mão (`src/hand.ts`):** o corpo virou uma peça só (palma + parte de baixo dos dedos + polegar), feita de campos de distância. Dedo com palma se une com curva suave (membrana); dedo com dedo, não. A altura sai do mesmo campo com o perfil do tubo do dedo, então o dedo detalhado encaixa sem degrau. Nós, dobras das articulações e sombra nos vincos. Saíram a palma antiga e as "extensões" soltas de cada dedo.
- **Corte:** corta só o trecho traçado, do lado de fora da unha (antes prolongava a linha pela unha inteira). Enquanto arrasta, a área que vai sair aparece em vermelho. Traços curtos valem (ajuste fino).
- **Precisão:** no celular a ferramenta age 56 px acima do dedo (o dedo cobria o ponto), com um anel mostrando a área exata dela. Zoom de até 4x: pinça com dois dedos (também arrasta), roda do mouse e botões ＋/－/⤢. A pinça desfaz o traço que tinha começado.
- **Interface:** pedido da cliente compacto; dedos flutuando no topo da cena; ações (soprar, UV, top coat, guia, voltar, pronto) numa coluna redonda à direita; ferramentas em 3 etapas na ordem do salão (Preparo, Formato, Pintura) com dica da ferramenta embaixo. A cena acompanha o tamanho real do palco.
- **Esteira:** job de build (PR e main) com teste de fumaça no Chrome contra o `vite preview` e limite de 500 KB comprimido; job de deploy (só main) com o mesmo `tools/deploy.sh` do plano B: troca atômica, teste no navegador contra o site no ar e rollback automático. Desafio do Cloudflare ao IP do runner vira aviso, não rollback. Secrets cadastrados.
- **Hook do SERAFIM13:** rodava os testes de segurança do SERAFIM13 em commits deste jogo. Corrigido lá (PR #91 do SERAFIM13, aguarda merge do dono).
- **Plano:** `docs/ROADMAP.md` (viciar, viralizar, loja, Roblox). Recomendação: web como produto principal; Roblox como segundo produto depois de provar o loop.

## 2027-01-01: Online em selvamkt.com.br/nail3d

- **Pedido do dono:** jogar online, em `selvamkt.com.br/nail3d`. Código no GitHub em `SerafimWeb/naildesign3d` (repositório público, criado pelo dono).
- **Hospedagem:** a mesma conta Hostinger do Pauta e do Fé Diária, pasta `domains/selvamkt.com.br/public_html/nail3d`. Build com `--base=/nail3d/`.
- **Primeiro deploy:** feito por SSH desta máquina (`npm run deploy`), com troca atômica e backup da versão anterior em `~/deploy-backups/nail3d.prev`. O FTP guardado em `serafimweb/.env.deploy` foi recusado (530) e não foi usado.
- **Esteira:** `.github/workflows/deploy.yml` publica a cada push na `main`. Sem os Secrets `DEPLOY_*` ela só faz o build e avisa.
- **Repositório SHA-256:** o `naildesign3d` foi criado no GitHub com hash SHA-256. O clone local tem de ser SHA-256 também (`git init --object-format=sha256`), e o `actions/checkout` não funciona (cria clone SHA-1): o workflow faz o checkout à mão.
- **Segurança:** `public/.htaccess` troca a CSP da raiz do domínio pela do jogo (tudo do próprio site, nada externo). Conferido no Chrome: zero erros no console.
- **Microfone para assoprar:** agora que há HTTPS, fica possível (próximo passo).

## 2026-12-31: v0.3 — mão inteira, formato da unha, machucado, gel e UV

- **Pedido do dono:** cutícula forte demais tem que cortar e sangrar; dar o formato que a cliente pediu, com capricho; fazer os 5 dedos com harmonia entre as unhas (vale nota); assoprar para secar; cabine UV para esmaltes especiais.
- **Mão (`src/hand.ts`):** 5 dedos (polegar, indicador, médio, anelar, mínimo) sobre uma palma, cada um com sua unha, cutícula, esmalte velho e simulação de tinta própria. Texturas e malhas que não mudam são compartilhadas entre os dedos (`FingerShared`) para caber na memória do celular. Barra de dedos embaixo da cena: "Mão" mostra tudo, tocar num dedo dá zoom nele.
- **Formatos (`src/shapes.ts`):** quadrada, squoval, redonda, oval, amendoada, bailarina e garra, em comprimento curto, médio ou longo. Alguns formatos exigem comprimento mínimo (garra só longa). O botão "Guia" mostra o contorno pedido, tracejado, em cima da unha.
- **Cortar e lixar:** o cortador corta tudo além da linha traçada, com borda irregular; a lixa 80 tira muito, a 180 dá forma, a 240 acaba. Nenhum dos dois passa abaixo da borda livre. Cortar no leito da unha machuca.
- **Cutícula e sangue:** empurrar rápido (mais força) ou insistir onde já não há cutícula acumula dano na pele; passou do limite, abre um machucado com uma gota de sangue que escorre como líquido (usa a mesma física do esmalte) e sai com acetona. Cada machucado tira pontos de "Cuidado".
- **Gel e UV:** acabamento "Gel (UV)" é mais viscoso e não seca ao ar. O botão UV liga a cabine por 3,5 s (brilho violeta e zumbido) e cura o gel de todos os dedos, que fica duro e espelhado. Gel sem curar tira pontos de acabamento.
- **Assoprar:** segurar o botão acelera a secagem (5x) com som de sopro. O sopro pelo microfone precisa de HTTPS, então fica para quando o jogo estiver hospedado.
- **Pontuação (100):** desenho e cor 30, formato e comprimento 20, harmonia entre as unhas 15 (comprimento, cor e formato parecidos), pele limpa 10, cutículas 10, cuidado 10, acabamento 5.
- **Ajustes vistos nos prints:** um machucado por região (cutucar de novo sangra mais, com intervalo, sem virar faixa); pedacinhos de unha soltos pela lixa caem fora; gel curado nivela (some a marca do pincel) e fica com cor mais densa; palma com silhueta de mão (afina no punho, volume no polegar, nós e tendões).
- **Ainda falta:** esmaltes que reagem ao UV (mudam de cor), sopro pelo microfone, unhas postiças, foto da própria unha, replay, loja, leads, trilhas. A borda da unha ainda não tem espessura e o polegar fica meio solto da palma.

## 2026-12-31: v0.2 — dedo realista e esmalte como filme líquido

- **Pedido do dono:** o pincel parecia spray e depois fita listrada; a tinta parecia seca; o som arranhava. Quer dedo realista com cutícula, unha longa para lixar e pele que suja com tinta (limpar com acetona).
- **Esmalte (`src/paint.ts`):** grade 256x448 de espessura + cor + umidade. O pincel tem reservatório (gota inicial, vai afinando, arrasta tinta molhada). A tinta molhada nivela (fluxo com mobilidade ~h², do grosso para o fino), seca em ~7 s. Opacidade por Beer-Lambert (fino = translúcido). O relevo vira normal map (luz nas estrias e na borda). Tinta em excesso escorre para a pele.
- **Referências usadas:** IMPaSTo (Baxter 2004), Wetbrush (Chen 2015), Fluid Paint de David Li (github.com/dli/paint, MIT segundo índice de terceiros; não copiamos código), Dripping Thin Films (2026). Implementação própria.
- **Cena (`src/finger.ts`):** dedo e unha como superfícies de altura no mesmo espaço de textura (projeção de cima). Camadas: pele (poros, rugas, vermelhidão), unha (lúnula, borda livre, estrias), dobras de pele sobre a raiz, cutícula removível, esmalte velho descascado, máscara da unha editável pela lixa.
- **Ferramentas:** algodão e cotonete (acetona), empurrador de cutícula, lixa 80/180/240 (encurta e dá formato na borda livre), buffer, esmalte, detalhe, espalhar.
- **Pontuação:** desenho 60, pele limpa 15, cutícula 15, acabamento 10.
- **Verificação visual:** `node tools/shot.mjs <pasta>` abre o jogo no Chrome sem interface, executa o fluxo e salva prints. Lento (render por software), mas permite avaliar sem o celular.

## 2026-12-31: Versão jogável v0.1 (web, sem conta de loja)

- **Pasta:** confirmado `F:\PROJETOS\NAILPAINT`. O drive D: não existe nesta máquina.
- **Plataforma:** web (PWA) para celular, via navegador. Sem conta de desenvolvedor da Apple, então a versão iPhone de loja fica para depois. Se a loja virar obrigatória, empacota-se com Capacitor (não é reescrita).
- **Stack:** TypeScript + Vite + Three.js. Som sintetizado com Web Audio (sem arquivos externos ainda). Sem Unity: sem editor manual, tudo em código.
- **Como rodar:** `npm run dev` e abrir `http://IP-DA-REDE:5173` no celular, no mesmo Wi-Fi. Build de produção: `npm run build`.
- **O que tem na v0.1:** unha com esmalte velho lascado; ferramentas algodão (remove), lixa 80/180/400 (rugosidade), buffer, esmalte com paleta, detalhe fino, acabamentos cremoso/glitter/fosco, top coat, desfazer, limpar. Modo desafio com 3 minutos e 6 modelos de cliente, nota por cor/formato (80) e acabamento (20), moedas locais.
- **Ainda não tem:** replay/timelapse, unha a partir de foto, cutícula, formato da unha, gel, unha postiça, loja de compras, captura de leads, trilhas musicais, ranking, acessibilidade extra. Tudo registrado como próximos passos.
- **Pendente de teste:** o toque e a sensação do pincel só foram validados por compilação e build. Precisa de teste num celular real.
- **Firewall:** se o celular não abrir o endereço, o Windows pode estar bloqueando a porta 5173. Liberar o Node.js na rede privada.

## 2026-12-31: Início do projeto

- **Nome:** NAILPAINT (nome de trabalho). Alternativa considerada: naildesign3d. Confirmar antes de publicar nas lojas (checar marca e disponibilidade).
- **Local:** a pasta foi criada em `F:\PROJETOS\NAILPAINT`. O pedido era `D:`, mas o drive D: não existe nesta máquina. Mover para D: quando estiver disponível.
- **Plataformas:** iPhone e Android primeiro. Web depois, só se o jogo der certo.
- **Motor:** Unity, aceito. Desenvolvimento assistido por IA (Claude) em C#, com o editor da Unity operado pelo dono.
- **Áudio:** sim, com trilhas e efeitos. Estilo moderno, de salão de alto padrão. Escolha de trilhas depois.
- **Modelo de negócio:** freemium. Compras dentro do jogo para detalhes especiais, materiais especiais e unhas postiças (gel, metal etc.). Captura de leads desde o início.
- **Modo desafio:** o jogo mostra um modelo de exemplo e o jogador tem alguns minutos para reproduzi-lo com os mesmos detalhes. Pontuação por semelhança com o modelo.
- **Foto própria:** o jogador pode trabalhar sobre a foto da própria unha (ver GDD, seção de captura).

## Pendências que dependem de você

1. Conta de desenvolvedor Apple (iOS) e Google Play. Só você pode criar.
2. Configuração de compras (IAP) nas duas lojas. Só você pode fazer no painel das lojas.
3. Consentimento LGPD para captura de leads e para foto da unha. Rascunho em `legal/`, revisão jurídica antes do lançamento.
4. Escolha final de trilhas sonoras e licenças.
