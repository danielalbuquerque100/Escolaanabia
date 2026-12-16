# Escola da Lila

App para uma criança de 6 anos aprender a **ler**, **números** e **inglês** sozinha, guiada por voz.
Funciona em celular, tablet ou computador, no navegador, e continua funcionando sem internet depois do primeiro acesso.

## Como usar

1. Abra o endereço do app no navegador do tablet (Chrome no Android, Safari no iPad).
2. Instale na tela inicial para virar um "aplicativo": no Chrome, menu ⋮ → **Adicionar à tela inicial**; no Safari, botão compartilhar → **Adicionar à Tela de Início**.
3. A criança toca no ▶ verde e a coruja Lila explica tudo falando. Ela não precisa saber ler.
4. **Área do adulto:** segure a engrenagem ⚙️ por 1,5 segundo. Ali você:
   - coloca o nome dela (a Lila passa a chamá-la pelo nome);
   - ajusta a velocidade da voz e testa as vozes do aparelho;
   - libera todas as lições, se ela já souber parte do conteúdo;
   - troca as palavras de MAIÚSCULAS para minúsculas, quando ela já ler bem;
   - acompanha o progresso.

**Primeira coisa a fazer:** na área do adulto, toque em "Testar vozes". Se aparecer "não encontrada", instale a voz em português nas configurações do aparelho (Android: Configurações → Idioma → Saída de conversão de texto em voz → Google → instalar Português (Brasil) e Inglês (EUA)).

## Rotina recomendada

- **Todo dia, de 10 a 15 minutos.** A missão do dia são 3 lições, que abrem um baú. Depois a Lila diz que ela pode descansar. Fazer isso de propósito curto é o que mantém a vontade de voltar no dia seguinte.
- **Comece pelo LER.** Os números e o inglês servem para variar.
- **5 minutos seus por dia aceleram muito:** peça para ela ler em voz alta as palavras da lição 📖 e comemore junto. O app não ouve a criança; você ouvindo é o que garante que ela está lendo, e não chutando.
- Se ela travar numa unidade, deixe repetir. A estrela só melhora, nunca piora.

## Como o app ensina, e por quê

| O que o app faz | Base |
|---|---|
| **Método fônico sistemático:** letra → som → sílaba → palavra → frase, em ordem fixa e cumulativa (30 unidades). Toda palavra só usa letras e padrões já ensinados; um teste automático garante isso. | National Reading Panel (EUA, 2000); Rose Review (Reino Unido, 2006); Ehri et al. (2001); Dehaene, *Os neurônios da leitura*; Capovilla & Capovilla (método fônico no português do Brasil). |
| **Leitura sem a resposta falada:** na lição 📖 a palavra não é falada antes. Ela precisa decodificar. A 💡 só junta as sílabas devagar, ensinando a "emendar" os sons. | Decodificação e fusão de sons (*blending*) são o centro da alfabetização fônica (Ehri). |
| **Montar a palavra (🧩)**, que é escrever com peças. | Escrever reforça a leitura (Graham & Hebert, 2010). |
| **Peças distratoras com sons diferentes:** uma opção errada nunca soa igual à certa (ex.: SE × SSE). | Evita erro "correto" de som, que confunde a criança. |
| **Revisão misturada:** as lições trazem palavras de unidades anteriores; a matemática fecha com um desafio misto. | Prática espaçada e intercalada (Cepeda et al., 2006; Rohrer). |
| **Perguntar em vez de mostrar:** quase tudo é um exercício de lembrar e escolher. | Efeito de testagem (Roediger & Karpicke, 2006). |
| **Erro sem punição:** a pergunta errada volta no fim até ela acertar; nunca perde estrela nem vida. | Feedback imediato e correção sem ansiedade. |
| **Matemática do concreto ao abstrato:** contar objetos → dar a quantidade → comparar → números → somar/tirar com desenho → sem desenho → historinhas → até 100. | Sequência concreto–representacional–abstrato (CRA); senso numérico precoce (Clements & Sarama). |
| **Inglês só de ouvido**, com figura e sem texto. | Entrada compreensível antes da escrita (Krashen); evita misturar a ortografia do inglês com a do português durante a alfabetização. |
| **Sessão curta + missão diária + figurinhas + sequência de dias** | Prática distribuída rende mais que sessões longas; a recompensa é colecionar e voltar, não jogar sem parar. |

## Para desenvolvedores

Arquivos estáticos, sem build e sem dependências.

```
index.html, css/style.css
js/data.js      conteúdo (unidades fônicas, frases, inglês, figurinhas)
js/lessons.js   gera os exercícios a partir do conteúdo
js/app.js       telas, voz, sons, progresso (localStorage + IndexedDB + cookie)
sw.js, manifest.webmanifest, icons/   PWA / offline
tests/validate.mjs   confere o conteúdo (decodabilidade) e 33 mil exercícios gerados
tests/play.mjs       joga as 143 lições no navegador (celular e tablet) e confere o layout
```

- Rodar local: `python3 -m http.server` e abrir `http://localhost:8000`.
- Testes: `node tests/validate.mjs` e `node tests/play.mjs` (precisa do Playwright).
- `?fast=1` na URL desliga voz e esperas (usado pelos testes).
- O progresso fica no aparelho, gravado em três lugares (`localStorage` `escola.v1`, IndexedDB `escola` e cookie `escola_bk`); ao abrir, o app junta os três (estrelas pelo máximo, figurinhas pela união), então se o navegador apagar um, os outros recuperam. Dentro do Claude (artifact), também vai para o banco privado do artifact, que segue a conta. Na Área do adulto há um **código de backup** para copiar e colar em outro aparelho. Nada é enviado a servidor próprio.
- Para o navegador não apagar nada (o Safari pode limpar sites sem visita por 7 dias), use "Adicionar à tela de início".
- Ao publicar mudanças, troque `CACHE` em `sw.js` (ex.: `escola-v2`) para os aparelhos baixarem a versão nova.
