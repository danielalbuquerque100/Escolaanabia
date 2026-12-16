// Testa que o progresso sobrevive: recarregar, navegador apagando localStorage/cookie, código de backup e "apagar tudo".
// Uso: node tests/save.mjs
import { createRequire } from 'node:module';
import { spawn, execSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require(join(execSync('npm root -g').toString().trim(), 'playwright'))); }
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 9300 + Math.floor(Math.random() * 500);
const srv = spawn('python3', ['-m', 'http.server', String(PORT), '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
const URL0 = `http://127.0.0.1:${PORT}/?fast=1`;
const fails = []; const check = (c, m) => { if (!c) fails.push(m); else console.log('ok:', m); };
for (let i = 0; i < 50; i++) { try { await fetch(URL0); break; } catch { await new Promise(r => setTimeout(r, 100)); } }

const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', e => errs.push(String(e)));
  const stars = () => page.evaluate(() => window.ESCOLA_APP.state().stars);
  const open = async () => { await page.goto(URL0); await page.waitForSelector('[data-go]'); await page.waitForTimeout(400); };

  await open();
  await page.evaluate(() => { const S = window.ESCOLA_APP.state(); S.stars.l0a = 3; S.stars.l0b = 2; S.stickers.push(window.ESCOLA_DATA.STICKERS[0]); window.ESCOLA_APP.save(); });
  await page.waitForTimeout(500);
  await open();
  check((await stars()).l0a === 3, 'recarregar mantém as estrelas');

  await page.evaluate(() => localStorage.clear()); await open();
  check((await stars()).l0b === 2, 'sem localStorage: volta pelo cookie/IndexedDB');

  await page.evaluate(() => localStorage.clear()); await ctx.clearCookies(); await open();
  await page.waitForTimeout(800);
  check((await stars()).l0a === 3, 'sem localStorage e sem cookie: volta pelo IndexedDB');
  check(await page.evaluate(() => !!localStorage.getItem('escola.v1')), 'depois de recuperar, regrava o localStorage');

  // jogar uma lição de verdade e conferir que salvou
  await page.click('[data-go]'); await page.waitForSelector('.scr.home');
  const code = await page.evaluate(() => window.ESCOLA_APP.pack(window.ESCOLA_APP.state()));

  // aparelho novo (contexto limpo) + código de backup
  const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  const p2 = await ctx2.newPage(); p2.on('pageerror', e => errs.push(String(e)));
  await p2.goto(URL0); await p2.waitForSelector('[data-go]');
  check(!(await p2.evaluate(() => window.ESCOLA_APP.state().stars.l0a)), 'aparelho novo começa vazio');
  await p2.evaluate(() => window.ESCOLA_APP.parents()); await p2.waitForSelector('#p-in');
  check((await p2.inputValue('#p-code')).length > 20, 'área do adulto mostra o código');
  await p2.fill('#p-in', 'lixo'); await p2.click('#p-restore');
  check(/inválido/.test(await p2.textContent('#p-msg')), 'código inválido é recusado');
  await p2.fill('#p-in', code); await p2.click('#p-restore');
  check(/Recuperado/.test(await p2.textContent('#p-msg')), 'código válido recupera');
  await p2.goto(URL0); await p2.waitForSelector('[data-go]');
  const s2 = await p2.evaluate(() => window.ESCOLA_APP.state());
  check(s2.stars.l0a === 3 && s2.stickers.length === 1, 'progresso recuperado continua após recarregar');

  // apagar tudo vale sobre as cópias antigas
  await page.evaluate(() => window.ESCOLA_APP.parents()); await page.waitForSelector('#p-reset');
  await page.click('#p-reset'); await page.click('#p-reset'); await page.waitForTimeout(600);
  await open(); await page.waitForTimeout(800);
  check(!(await stars()).l0a, 'apagar todo o progresso continua apagado após recarregar');
  // e um código antigo ainda pode trazer de volta (soma)
  await page.evaluate(() => window.ESCOLA_APP.parents()); await page.waitForSelector('#p-in');
  await page.fill('#p-in', code); await page.click('#p-restore'); await page.waitForTimeout(500);
  await open(); await page.waitForTimeout(800);
  check((await stars()).l0a === 3, 'código antigo restaura depois de apagar (e continua após recarregar)');
  check(errs.length === 0, 'sem erros de página ' + errs.join(' | '));
} finally { await browser.close(); srv.kill(); }
if (fails.length) { console.log('FALHAS:\n- ' + fails.join('\n- ')); process.exit(1); }
console.log('OK: progresso salvo com segurança.');
