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

## Estado atual

| Arquivo | Estado |
|---|---|
| `js/data.js` | **Pronto.** Unidades de leitura, frases, temas de inglês, figurinhas. |
| `js/lessons.js` | **Pronto.** Gera os passos de todas as lições (93 ler, 25 mat, 25 inglês). |
| `tests/validate.mjs` | **Pronto e passando** (`node tests/validate.mjs` → OK). |
| `js/app.js` | **Escrito, nunca executado.** Estado, voz, sons, telas (início, casa, mapa, lição, fim, álbum, área do adulto). |
| `index.html`, `css/style.css` | **Faltam.** |
| `sw.js`, `manifest.webmanifest`, ícones | **Faltam.** |
| `tests/play.mjs` | **Falta.** |
| Deploy | **Não feito** (precisa de confirmação do dono). |

## O que falta construir (em ordem)

1. **`index.html`** — `<div id="app"></div>`, viewport mobile, `lang="pt-BR"`, carrega `css/style.css`, `js/data.js`, `js/lessons.js`, `js/app.js` nessa ordem; link do manifest e `apple-touch-icon`.
2. **`css/style.css`** — as classes já estão definidas em `js/app.js` (ler o arquivo para a lista exata). Requisitos:
   - alvos de toque grandes (mín. 64px), funciona em celular em pé e tablet deitado (`100dvh`, `clamp()`), sem fonte externa (usar `ui-rounded, system-ui`);
   - `.scr.upper .wd { text-transform: uppercase }` (palavras em maiúscula por padrão);
   - cores por mundo: `.w-ler` quente (coral/laranja), `.w-mat` verde/teal, `.w-eng` roxo/azul;
   - `.opt` como cartão branco com borda inferior grossa; estados `.yes` (verde), `.no` (apagado), `.shake`, `.used`;
   - `.opts.c1/.c2/.c3` = colunas; `.bigword .sy0/.sy1` = sílabas em duas cores alternadas, `.lit` = destaque;
   - `.items span.gone` = item riscado/apagado (subtração); `.items.ten` = grade de 5 colunas;
   - `.node.cur` pulando, `.node.locked` cinza; `.world.pulse`; `.gear.hold` (anel de progresso de 1,5 s);
   - `.confetti span` caindo; `.stars span.on` aparecendo em sequência; `.sticker.off` cinza.
3. **`tests/play.mjs`** (Playwright já instalado no ambiente; `require('playwright')`): servir a pasta com `python3 -m http.server`, abrir `/?fast=1` (modo teste: sem voz nem esperas), tocar ▶, e jogar **uma lição inteira de cada mundo** clicando sempre no elemento com `data-ok="1"` (no passo `feed`: clicar em `.food` N vezes, N = texto de `.want`, depois `.okbtn`). Verificar: chega na tela `.end`, `localStorage['escola.v1']` tem estrelas, a lição seguinte destrava, zero erros no console. Jogar também uma lição errando de propósito para testar a refila. Tirar screenshots (celular 390×844 e tablet 1024×768) de casa, mapa, cada tipo de passo e fim, e **olhar as imagens** para corrigir layout.
4. **PWA:** `manifest.webmanifest` (nome "Escola da Lila", `display: standalone`, orientação livre), `sw.js` com estratégia network-first e fallback em cache dos 5 arquivos, ícone SVG desenhado à mão (sem emoji) + PNG 192/512/180 gerados com Playwright.
5. **Rodar tudo:** `node tests/validate.mjs` e `node tests/play.mjs` passando; corrigir os bugs que aparecerem em `js/app.js` (ele ainda não rodou nenhuma vez).
6. **`README.md` curto** para o adulto: como abrir, como instalar na tela inicial, área do adulto (segurar ⚙️ por 1,5 s), rotina recomendada.
7. **Commit e push** no branch `ccr-ef7ff503-0hjzri`.
8. **Deploy** (pedir confirmação antes): site estático, sem dados pessoais. Opções já conectadas na conta: Vercel, Cloudflare Pages, Hostinger. Recomendado: Vercel ou Cloudflare Pages a partir deste repositório.

## Pontos que só dá para validar no aparelho real

- **Qualidade da voz** `pt-BR`/`en-US` do tablet (área do adulto → "Testar vozes"). Se alguma sílaba sair errada, ajustar o mapa `SAY` / `saySyl()` em `js/lessons.js`.
- Emojis mais novos (🪁 🪙 🫒 🪱 🪡 🪚) podem não existir em Android antigo; trocar a palavra ou o emoji em `js/data.js` (o validador acusa emoji repetido na mesma unidade).

## Melhorias futuras (fora do escopo inicial)

- Áudio gravado (ElevenLabs está conectado, mas gasta créditos) para fonemas isolados.
- Revisão espaçada entre dias com base nos erros.
- Historinhas decodáveis de 3–4 frases ao fim de cada bloco de unidades.
