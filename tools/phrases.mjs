// Lista as frases faladas no mundo LER, em ordem de prioridade para gravação.
// Uso: node tools/phrases.mjs > tools/phrases-ler.json
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
await import(join(root, 'js/data.js'));
await import(join(root, 'js/lessons.js'));
const { ler } = globalThis.ESCOLA_LESSONS;

// Mesma regra do app (js/app.js → split): cada frase é um trecho.
const split = it => String(it.t).split(/(?<=[.!?])\s+/).filter(x => x.trim()).map(t => ({ l: it.l, t: t.trim() }));
const order = []; const seen = new Set();
const add = (it, prio, lesson) => { for (const x of split(it)) { const k = x.l + '|' + x.t; if (!seen.has(k)) { seen.add(k); order.push({ k, l: x.l, t: x.t, prio, lesson }); } } };
const pt = t => ({ l: 'pt', t });

// Frases do app em volta das lições de leitura (sem nome da criança).
const SHELL = [
  'Oi! Eu sou a Lila, a coruja. Vamos aprender brincando?', 'Toque em um mundo para começar!',
  'Oi! Que bom te ver! Escolha um mundo.', 'Oi! Você já cumpriu a missão de hoje. Pode brincar mais um pouco ou voltar amanhã!',
  'Ler!', 'Toque na bolinha que está pulando.', 'Esse ainda está fechado. Termine o anterior primeiro!',
  'Parabéns! Você ganhou 1 estrela!', 'Você ganhou 2 estrelas!', 'Você ganhou 3 estrelas!',
  'E uma figurinha nova!', 'E figurinhas novas!', 'Missão do dia cumprida! Você abriu o baú! Agora pode descansar e voltar amanhã.',
  'Muito bem!', 'Isso mesmo!', 'Você é fera!', 'Arrasou!', 'Que demais!', 'Perfeito!',
];
SHELL.forEach(t => add(pt(t), 0, -1));

const ROUNDS = 400;
ler.forEach((L, li) => {
  const main = [], wrong = [];
  for (let r = 0; r < ROUNDS; r++) {
    for (const s of L.build()) {
      (s.say || []).forEach(x => main.push(x)); (s.after || []).forEach(x => main.push(x));
      (s.tapSay || []).forEach(x => main.push(x));
      (s.taps || []).forEach(t => t.say.forEach(x => main.push(x)));
      if (s.hint) s.hint.parts.forEach(p => main.push(pt(p)));
      if (s.type === 'build') s.parts.concat(s.pool).forEach(p => main.push(pt(globalThis.ESCOLA_LESSONS.saySyl(p))));
      (s.opts || []).forEach(o => (o.say || []).forEach(x => wrong.push(x)));
    }
  }
  main.forEach(x => add(x, 1, li));
  wrong.forEach(x => add(x, 2, li));
});
// prioridade: app, depois lição a lição (falas obrigatórias), e por último nomes ditos só ao errar
order.sort((a, b) => (a.prio === 0 ? -1e9 : a.lesson * 10 + a.prio) - (b.prio === 0 ? -1e9 : b.lesson * 10 + b.prio) || 0);
const chars = order.reduce((n, x) => n + x.t.length, 0);
console.error(`${order.length} frases, ${chars} caracteres; pt: ${order.filter(x => x.l === 'pt').length}`);
process.stdout.write(JSON.stringify(order, null, 0));
