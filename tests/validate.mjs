// Valida os dados e os geradores: decodabilidade da sequência fônica e formato de todo passo gerado.
// Uso: node tests/validate.mjs
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
await import(join(root, 'js/data.js'));
await import(join(root, 'js/lessons.js'));
const { ler, mat, eng, units } = globalThis.ESCOLA_LESSONS;

const errs = [];
const strip = w => w.normalize('NFD').replace(/[́̂̀]/g, '').normalize('NFC'); // tira agudo/circunflexo, mantém til e cedilha

// 1) Cada palavra só usa letras e padrões já ensinados até a sua unidade.
const letters = new Set(); const feat = new Set();
for (const u of units) {
  for (const c of u.letters || '') letters.add(c);
  for (const f of u.feat || []) feat.add(f);
  for (const { w, parts } of u.words) {
    const s = strip(w);
    const need = [];
    for (const c of s) if (!letters.has(c)) need.push(`letra "${c}"`);
    const noDbl = s.replace(/rr|ss/g, '_');
    const noDig = noDbl.replace(/ch|nh|lh/g, '#');
    if (/ch/.test(s) && !feat.has('ch')) need.push('ch');
    if (/nh/.test(s) && !feat.has('nh')) need.push('nh');
    if (/lh/.test(s) && !feat.has('lh')) need.push('lh');
    if (/h/.test(noDig)) need.push('h solto');
    if (/rr|ss/.test(s) && !feat.has('dbl')) need.push('rr/ss');
    if (/[aeiouãõ]s[aeiouãõ]/.test(noDbl) && !feat.has('sv')) need.push('s entre vogais');
    if (/[aeiouãõ]r[aeiouãõ]/.test(noDbl) && !feat.has('rv')) need.push('r entre vogais');
    if (/c[ei]|ç/.test(s) && !feat.has('cei')) need.push('ce/ci/ç');
    if (/g[ei]/.test(s) && !feat.has('gei')) need.push('ge/gi');
    if (/qu|gu[ei]/.test(s) && !feat.has('qu')) need.push('qu/gu');
    if (/[ãõ]/.test(s) && !feat.has('nasal')) need.push('til');
    if (/[aeiou][mn]([^aeiouãõh]|$)/.test(noDig) && !feat.has('codaN')) need.push('m/n final');
    if (/[aeiou][rls]([^aeiouãõ]|$)/.test(noDig.replace(/_/g, 'a')) && !feat.has('codaRLS')) need.push('r/l/s final');
    if (/[bcdfgptv][rl]/.test(s) && !feat.has('cluster')) need.push('encontro consonantal');
    if (need.length) errs.push(`unidade ${u.t}: "${w}" exige ${[...new Set(need)].join(', ')}`);
    if (parts.some(p => !p)) errs.push(`unidade ${u.t}: sílaba vazia em "${w}"`);
  }
  const es = u.words.map(x => x.e);
  es.forEach((e, i) => { if (es.indexOf(e) !== i) errs.push(`unidade ${u.t}: emoji repetido ${e}`); });
}

// 2) Todo passo gerado é jogável (várias rodadas, pois os geradores são aleatórios).
let nSteps = 0;
const ids = new Set();
for (const [w, list] of Object.entries({ ler, mat, eng })) {
  for (const L of list) {
    if (ids.has(L.id)) errs.push(`id repetido ${L.id}`); ids.add(L.id);
    for (let round = 0; round < 25; round++) {
      let steps;
      try { steps = L.build(); } catch (e) { errs.push(`${L.id}: build falhou: ${e.message}`); break; }
      if (!steps.length || steps.length > 24) errs.push(`${L.id}: ${steps.length} passos`);
      for (const s of steps) {
        nSteps++;
        const at = `${w}/${L.id} (${L.label})`;
        if (!s.say || !s.say.length || s.say.some(x => !x.t || /undefined|NaN/.test(x.t))) errs.push(`${at}: fala inválida ${JSON.stringify(s.say)}`);
        if (s.type === 'choose') {
          const ok = s.opts.filter(o => o.ok);
          if (ok.length !== 1) errs.push(`${at}: ${ok.length} respostas certas`);
          if (s.opts.length < 2) errs.push(`${at}: só ${s.opts.length} opção(ões)`);
          const vs = s.opts.map(o => JSON.stringify(o.v));
          if (new Set(vs).size !== vs.length) errs.push(`${at}: opções repetidas ${vs.join(' ')}`);
          if (s.opts.some(o => o.v === undefined || o.v === '' || /undefined|NaN/.test(JSON.stringify(o.v)))) errs.push(`${at}: opção vazia`);
          if (s.opts.some(o => o.k === 'num' && Number(o.v) < 0)) errs.push(`${at}: número negativo`);
        } else if (s.type === 'build') {
          if (s.parts.length < 2) errs.push(`${at}: montar com ${s.parts.length} parte`);
          for (const p of s.parts) if (!s.pool.includes(p)) errs.push(`${at}: falta peça ${p}`);
        } else if (s.type === 'feed') {
          if (!(s.n >= 1 && s.n <= 10)) errs.push(`${at}: feed n=${s.n}`);
        } else if (s.type !== 'intro') errs.push(`${at}: tipo ${s.type}`);
      }
      // Não repetir a mesma palavra no mesmo tipo de atividade dentro de uma lição de leitura.
      if (/^l\d+[bc]$/.test(L.id)) {
        const seenK = new Set();
        for (const s of steps) {
          if (s.type === 'intro' || (s.type === 'choose' && s.show && s.show.k === 'ear')) continue;
          const k = s.type + ':' + s.after[0].t;
          if (seenK.has(k)) errs.push(`ler/${L.id} (${L.label}): palavra repetida ${k}`);
          seenK.add(k);
        }
      }
    }
  }
}

console.log(`${units.length} unidades de leitura, ${units.reduce((a, u) => a + u.words.length, 0)} palavras`);
console.log(`lições: ler ${ler.length}, matemática ${mat.length}, inglês ${eng.length}; ${nSteps} passos gerados e conferidos`);
if (errs.length) { console.error(`\n${errs.length} ERRO(S):\n` + [...new Set(errs)].join('\n')); process.exit(1); }
console.log('OK');
