// Teste de ponta a ponta no navegador: joga lições reais de cada mundo, com acertos e erros.
// Uso: node tests/play.mjs [--shots DIR]   (precisa do Playwright instalado)
import { createRequire } from 'node:module';
import { spawn, execSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync } from 'node:fs';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require(join(execSync('npm root -g').toString().trim(), 'playwright'))); }

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const shotsDir = process.argv.includes('--shots') ? process.argv[process.argv.indexOf('--shots') + 1] : null;
if (shotsDir) mkdirSync(shotsDir, { recursive: true });
const PORT = 8765 + Math.floor(Math.random() * 500);
const srv = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
const URL0 = `http://127.0.0.1:${PORT}/`;
const fails = [];
const check = (c, msg) => { if (!c) fails.push(msg); };

async function waitServer() { for (let i = 0; i < 50; i++) { try { await fetch(URL0); return; } catch { await new Promise(r => setTimeout(r, 100)); } } throw new Error('servidor não subiu'); }

const STEP_LIMIT = 80;
// Joga a lição aberta. wrongFirst: em cada pergunta de escolha, erra uma vez antes de acertar.
async function playLesson(page, { wrongFirst = false, shot = null } = {}) {
  const seen = new Set();
  for (let n = 0; n < STEP_LIMIT; n++) {
    await page.waitForTimeout(30);
    if (await page.$('.scr.end')) return { steps: n, types: seen };
    const kind = await page.evaluate(() => {
      const st = document.querySelector('.stage'); if (!st) return 'none';
      if (st.querySelector('.tray')) return 'feed';
      if (st.querySelector('.slots')) return 'build';
      if (st.querySelector('.intro')) return 'intro';
      return 'choose';
    });
    seen.add(kind);
    if (shot && !shot.done.has(kind)) { shot.done.add(kind); await page.screenshot({ path: `${shot.dir}/${shot.prefix}-${kind}.png` }); }
    if (kind === 'feed') {
      const want = Number(await page.textContent('.want'));
      if (wrongFirst) { await page.click('.food:not(:disabled)'); await page.click('.okbtn'); await page.waitForTimeout(20); }
      for (let i = 0; i < want; i++) await page.click('.food:not(:disabled)');
      await page.click('.okbtn');
    } else if (kind === 'build') {
      if (wrongFirst) { const bad = await page.$('.opt:not([data-ok]):not(:disabled)'); if (bad) await bad.click(); }
      while (await page.$('.stage .slots') && await page.$('.opt[data-ok]:not(:disabled)')) {
        await page.click('.opt[data-ok]:not(:disabled)');
        await page.waitForTimeout(10);
      }
    } else if (kind === 'choose') {
      if (wrongFirst) { const bad = await page.$('.stage .opt:not([data-ok]):not(:disabled)'); if (bad) await bad.click(); }
      await page.click('.stage .opt[data-ok]');
    } else if (kind === 'intro') {
      const chip = await page.$('.chip'); if (chip) await chip.click();
      await page.click('.nextbtn');
    } else throw new Error('tela desconhecida na lição');
  }
  throw new Error('lição não terminou');
}

async function run() {
  await waitServer();
  const browser = await chromium.launch();
  const errors = [];
  const devices = [{ name: 'celular', viewport: { width: 390, height: 844 } }, { name: 'tablet', viewport: { width: 1024, height: 768 } }];
  for (const dev of devices) {
    const ctx = await browser.newContext({ viewport: dev.viewport, deviceScaleFactor: 1, hasTouch: true, reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    page.on('pageerror', e => errors.push(`${dev.name}: ${e.message}`));
    page.on('console', m => { if (m.type() === 'error') errors.push(`${dev.name} console: ${m.text()}`); });
    await page.goto(URL0 + '?fast=1');
    const shot = shotsDir ? { dir: shotsDir, done: new Set(), prefix: dev.name } : null;
    const snap = async n => { if (shotsDir) await page.screenshot({ path: `${shotsDir}/${dev.name}-${n}.png` }); };
    await snap('0-inicio');
    await page.click('[data-go]');
    await page.waitForSelector('.scr.home');
    await snap('1-casa');

    for (const w of ['ler', 'mat', 'eng']) {
      await page.click(`[data-w="${w}"]`);
      await page.waitForSelector('.scr.map');
      if (w === 'ler') await snap('2-mapa-ler');
      // lição trancada não abre
      const locked = await page.$('.node.locked');
      if (locked) { await locked.click(); check(await page.$('.scr.map'), `${dev.name}/${w}: lição trancada abriu`); }
      // joga as primeiras lições: ler joga a unidade inteira (a,b,c) do A E I O U e do M
      const count = w === 'ler' ? 6 : 3;
      for (let i = 0; i < count; i++) {
        await page.click(`.node[data-i="${i}"]`);
        await page.waitForSelector('.scr.lesson');
        if (shot) shot.prefix = `${dev.name}-${w}`;
        const r = await playLesson(page, { wrongFirst: i === 1, shot });
        const stars = await page.$$eval('.stars span.on', s => s.length);
        if (i === 1) check(stars < 3, `${dev.name}/${w}#${i}: errando tudo ainda deu ${stars} estrelas`);
        else check(stars === 3, `${dev.name}/${w}#${i}: sem erros deu ${stars} estrelas`);
        if (i === 0 && w === 'ler') await snap('4-fim');
        await page.click('[data-map]');
        await page.waitForSelector('.scr.map, .scr.home');
        if (await page.$('.scr.home')) await page.click(`[data-w="${w}"]`), await page.waitForSelector('.scr.map');
        check(!(await page.$(`.node[data-i="${i + 1}"].locked`)), `${dev.name}/${w}: lição ${i + 1} não destravou`);
        console.log(`${dev.name} ${w} #${i}: ${r.steps} passos [${[...r.types].join(',')}] ★${stars}`);
      }
      await page.click('[data-home]');
      await page.waitForSelector('.scr.home');
    }
    await snap('5-casa-depois');
    const st = await page.evaluate(() => JSON.parse(localStorage.getItem('escola.v1')));
    check(Object.keys(st.stars).length === 12, `${dev.name}: esperava 12 lições salvas, achei ${Object.keys(st.stars).length}`);
    check(st.today.n === 12 && st.streak.count === 1, `${dev.name}: contagem do dia/sequência errada ${JSON.stringify(st.today)} ${JSON.stringify(st.streak)}`);
    check(st.stickers.length >= 3, `${dev.name}: poucas figurinhas (${st.stickers.length})`);
    // sair no meio de uma lição volta ao mapa e não salva nada
    await page.click('[data-w="mat"]'); await page.waitForSelector('.scr.map');
    await page.click('.node[data-i="3"]'); await page.waitForSelector('.scr.lesson');
    await page.click('[data-act="quit"]'); await page.waitForSelector('.scr.map');
    check(!(await page.evaluate(() => JSON.parse(localStorage.getItem('escola.v1')).stars.m3)), `${dev.name}: sair no meio salvou estrela`);
    await page.click('[data-home]'); await page.waitForSelector('.scr.home');
    // álbum
    await page.click('[data-album]'); await page.waitForSelector('.scr.album'); await snap('6-album');
    await page.click('[data-home]'); await page.waitForSelector('.scr.home');
    // área do adulto: segurar a engrenagem
    const g = await page.$('[data-gear]'); const box = await g.boundingBox();
    await page.mouse.move(box.x + 10, box.y + 10); await page.mouse.down(); await page.waitForTimeout(1700); await page.mouse.up();
    await page.waitForSelector('.scr.parents'); await snap('7-adulto');
    await page.fill('#p-name', 'Ana'); await page.check('#p-unlock');
    await page.click('[data-home]'); await page.waitForSelector('.scr.home');
    await page.click('[data-w="ler"]'); await page.waitForSelector('.scr.map');
    check(!(await page.$('.node.locked')), `${dev.name}: "liberar tudo" não liberou`);
    // última lição de cada mundo é jogável (frases, desafio, revisão final)
    for (const w of ['ler', 'mat', 'eng']) {
      if (!(await page.$('.scr.map'))) { await page.click('[data-home]').catch(() => {}); }
      await page.goto(URL0 + '?fast=1'); await page.click('[data-go]'); await page.click(`[data-w="${w}"]`); await page.waitForSelector('.scr.map');
      const last = await page.$$eval('.node', ns => ns.length - 1);
      await page.click(`.node[data-i="${last}"]`); await page.waitForSelector('.scr.lesson');
      if (shot) shot.prefix = `${dev.name}-${w}-ultima`;
      const r = await playLesson(page, { shot });
      check(!(await page.$('[data-next]')), `${dev.name}/${w}: última lição mostra botão de próxima`);
      console.log(`${dev.name} ${w} última: ${r.steps} passos`);
      if (w === 'ler' && shotsDir) await page.screenshot({ path: `${shotsDir}/${dev.name}-8-fim-frases.png` });
    }
    // Varredura: joga TODAS as lições de todos os mundos dentro da página, conferindo a cada passo
    // que nada vaza para o lado nem exige rolar a tela.
    await page.goto(URL0 + '?fast=1'); await page.click('[data-go]'); await page.waitForSelector('.scr.home');
    const sweep = await page.evaluate(async () => {
      const tick = () => new Promise(r => setTimeout(r, 0));
      const q = s => document.querySelector(s);
      const out = { issues: [], lessons: 0, steps: 0 };
      for (const w of ['ler', 'mat', 'eng']) {
        q('[data-home]') && q('[data-home]').click(); await tick();
        q(`[data-w="${w}"]`).click(); await tick();
        const n = document.querySelectorAll('.node').length;
        for (let i = 0; i < n; i++) {
          q(`.node[data-i="${i}"]`).click(); await tick();
          let k = 0;
          for (; k < 80 && !q('.scr.end'); k++) {
            out.steps++;
            const over = document.documentElement.scrollWidth - innerWidth, tall = document.documentElement.scrollHeight - innerHeight;
            if (over > 1) out.issues.push(`${w}#${i}: vaza ${over}px para o lado`);
            if (tall > 40) out.issues.push(`${w}#${i}: precisa rolar ${tall}px (${q('.stage').firstElementChild?.className})`);
            if (q('.tray')) { const want = +q('.want').textContent; for (let j = 0; j < want; j++) q('.food:not(:disabled)').click(); q('.okbtn').click(); }
            else if (q('.slots')) { let g = 0; while (q('.stage .slots') && q('.opt[data-ok]:not(:disabled)') && g++ < 10) { q('.opt[data-ok]:not(:disabled)').click(); await tick(); } }
            else q('.stage .opt[data-ok]').click();
            for (let t = 0; t < 5; t++) await tick();
          }
          if (!q('.scr.end')) out.issues.push(`${w}#${i}: não terminou`);
          out.lessons++;
          q('[data-map]').click(); await tick();
          if (q('.scr.home')) { q(`[data-w="${w}"]`).click(); await tick(); }
        }
      }
      return out;
    });
    console.log(`${dev.name}: varredura ${sweep.lessons} lições, ${sweep.steps} passos`);
    fails.push(...[...new Set(sweep.issues)].slice(0, 30).map(x => `${dev.name}: ${x}`));
    await ctx.close();
  }
  await browser.close();
  fails.push(...errors);
}

try { await run(); } catch (e) { fails.push('EXCEÇÃO: ' + e.stack); } finally { srv.kill(); }
if (fails.length) { console.error(`\n${fails.length} FALHA(S):\n` + [...new Set(fails)].join('\n')); process.exit(1); }
console.log('\nOK: tudo jogável, sem erros.');
