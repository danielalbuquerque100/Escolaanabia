# Plano — Escola da Lila (app para ensinar leitura, matemática e inglês a uma criança de 6 anos)

Este arquivo é o handoff: o planejamento está fechado, a construção continua daqui.

## Decisões (já tomadas, não reabrir)

- **Formato:** app web estático, sem build e sem dependências (HTML + CSS + JS puro), instalável como PWA e offline. Roda em qualquer tablet/celular.
- **Autonomia:** a criança não lê, então **tudo é guiado por voz** (Web Speech API, `pt-BR` e `en-US`) e por ícones. Nenhuma tela depende de texto. Um adulto só precisa abrir o link.
- **Leitura = método fônico sintético** (som → sílaba → palavra → frase), que é o que a evidência aponta como mais rápido (National Reading Panel; Dehaene; PNA 2019). 30 unidades em ordem de dificuldade; cada palavra só usa letras/padrões já ensinados (o validador garante). Por unidade, 3 lições: 👂 ouvir e reconhecer, 🧩 montar a palavra com sílabas, 📖 ler sozinha (a palavra **não** é falada antes — ela tem que decodificar). Depois, 3 lições de frases.
- **Matemática:** concreto → abstrato. Contar objetos, dar N itens, comparar, numeral, antes/depois, somar e tirar com desenho, depois sem desenho, 11–20, dobro, historinhas, dezenas, até 100. 25 lições geradas proceduralmente.
- **Inglês:** só de ouvido (escuta a palavra, toca na figura), sem texto, para não conflitar com a alfabetização em português. 16 temas + revisões + frases ("the dog eats the apple").
- **Engajamento saudável (não compulsão):** estrelas por lição, álbum de figurinhas, sequência de dias 🔥, missão diária de 3 lições (10–15 min) que abre um baú e a mascote (coruja Lila) diz que pode parar e voltar amanhã. Erro não pune: a pergunta volta no fim da lição.
- **Limitação conhecida:** voz sintética não pronuncia fonema isolado bem; por isso o som é ensinado via sílaba ("má, mê, mi, mô, mu") e palavra-âncora ("M de macaco").
- **Privacidade:** nome da criança não fica no código; é digitado na área do adulto e salvo só no aparelho (`localStorage`).

## Estado atual (itens 1–7 concluídos)

Tudo construído e testado: `index.html`, `css/style.css`, `js/*`, PWA (`sw.js`, manifest, ícones), `README.md`.

- `node tests/validate.mjs` → OK (278 palavras decodáveis, 33 mil exercícios gerados e conferidos).
- `node tests/play.mjs` → OK (as 143 lições jogadas até o fim em celular 390×844 e tablet 1024×768; sem erros de console, sem conteúdo vazando da tela; trava/destrava, estrelas, figurinhas, missão do dia, área do adulto e "liberar tudo" verificados).
- Modo real (com voz) sem erros; service worker registra e o app abre offline.

Correções feitas durante a revisão: lição 🧩 das vogais repetia "uau" (agora monta letra por letra); unidades com poucas palavras completam com revisão de unidades anteriores, sem repetir; peças distratoras com o mesmo som da certa (SE × SSE) foram excluídas; formas faladas de sílabas com til/cedilha; layout de palavras longas, frases e comparações no celular.

Pendente: item 8 (deploy público) só com confirmação do dono.

## Pontos que só dá para validar no aparelho real

- **Qualidade da voz** `pt-BR`/`en-US` do tablet (área do adulto → "Testar vozes"). Se alguma sílaba sair errada, ajustar o mapa `SAY` / `saySyl()` em `js/lessons.js`.
- Emojis mais novos (🪁 🪙 🫒 🪱 🪡 🪚) podem não existir em Android antigo; trocar a palavra ou o emoji em `js/data.js` (o validador acusa emoji repetido na mesma unidade).

## Melhorias futuras (fora do escopo inicial)

- Áudio gravado (ElevenLabs está conectado, mas gasta créditos) para fonemas isolados.
- Revisão espaçada entre dias com base nos erros.
- Historinhas decodáveis de 3–4 frases ao fim de cada bloco de unidades.
