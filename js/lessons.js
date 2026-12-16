/* Gera as lições (listas de passos) a partir dos dados. Puro: sem DOM, roda em Node para teste. */
(function (G) {
  'use strict';
  const D = G.ESCOLA_DATA;

  const rnd = n => Math.floor(Math.random() * n);
  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const sample = (a, n) => { const out = []; while (out.length < n && a.length) out.push(...shuffle(a)); return out.slice(0, n); };
  const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
  const pt = (t, r) => ({ t: String(t), l: 'pt', r });
  const en = (t, r) => ({ t: String(t), l: 'en', r });

  /* ---------- LEITURA ---------- */
  const parseW = s => { const [h, e] = s.split('|'); const parts = h.split('-'); return { w: parts.join(''), parts, e }; };
  const units = D.R.map((u, i) => ({ ...u, i, sylls: u.sylls ? u.sylls.split(' ') : [], words: u.words.split(' ').map(parseW) }));
  const anchors = units[0].vowels.map(v => ({ w: v[2], parts: [v[2]], e: v[1] }));
  const allWords = units.flatMap(u => u.words);
  const wordsUpTo = i => units.slice(0, i + 1).flatMap(u => u.words);

  const SAY = { a: 'á', e: 'é', o: 'ó', que: 'quê', gue: 'guê', ça: 'sá', ço: 'sô', çu: 'su', ce: 'cê', ge: 'gê', 'çã': 'sã' };
  // Forma falada de uma sílaba isolada (evita o leitor de voz dizer "de" como "dji" etc.)
  function saySyl(s) {
    if (SAY[s]) return SAY[s];
    s = s.replace(/^rr/, 'r').replace(/^ss/, 's');
    const m = s.match(/^([^aeiouáéíóúâêôãõ]+)([aeo])$/);
    if (m) return m[1] + { a: 'á', e: 'ê', o: 'ô' }[m[2]];
    return s;
  }
  // Chave de som: sílabas escritas diferente mas com o mesmo som não podem ser distratoras uma da outra.
  const soundKey = s => s.replace(/^x/, 'ch').replace(/^ss|^ç/, 's').replace(/^rr/, 'r')
    .replace(/^c([ei])/, 's$1').replace(/^g([ei])/, 'j$1').replace(/^qu([ei])/, 'k$1').replace(/^c([aou])/, 'k$1');
  const plain = w => w.normalize('NFD').replace(/[̀-ͯ]/g, '');
  function firstKey(w) {
    const p = plain(w);
    if (/^h[aeiou]/.test(p)) return p[1];
    if (/^ch/.test(p)) return 'x';
    if (/^qu|^c[aou]|^k/.test(p)) return 'k';
    if (/^c[ei]/.test(p)) return 's';
    if (/^g[ei]/.test(p)) return 'j';
    return p[0];
  }
  function initSyl(w) {
    const p = plain(w);
    const m = p.match(/^(ch|[^aeiou])?([aeiou])/);
    return saySyl((m[1] || '') + m[2]);
  }
  // k-1 distratores distintos por chave
  function distract(correct, pool, k, key) {
    const seen = new Set([key(correct)]); const out = [];
    for (const x of shuffle(pool)) { const kk = key(x); if (!seen.has(kk)) { seen.add(kk); out.push(x); if (out.length === k - 1) break; } }
    return out;
  }
  const nOpts = u => (u.i < 4 ? 3 : 4);

  function sIntro(u) {
    if (u.vowels) {
      return u.vowels.map(([L, e, w]) => ({
        type: 'intro', big: L + ' ' + L.toLowerCase(), emoji: e,
        say: [pt(`Esta é a letra ${saySyl(L.toLowerCase())}.`), pt(`${saySyl(L.toLowerCase())}, de ${w}.`)],
        taps: [{ label: L, say: [pt(saySyl(L.toLowerCase()))] }, { label: e, say: [pt(w)] }],
      }));
    }
    const [ae, aw] = u.anchor.split(' ');
    const said = u.sylls.map(saySyl).join(', ');
    const say = u.intro ? [pt(u.intro)] : [pt(`Esta é a letra ${u.name}.`), pt(`${u.name}, de ${aw}.`), pt(`Ela faz: ${said}.`)];
    const taps = u.noSyl ? u.words.slice(0, 5).map(w => ({ label: w.w, word: true, say: [pt(w.w)] }))
      : u.sylls.slice(0, 8).map(s => ({ label: s, word: true, say: [pt(saySyl(s))] }));
    return [{ type: 'intro', big: u.big || (u.name ? u.t + ' ' + u.t.toLowerCase() : u.t), emoji: ae, say, taps, tapSay: [pt('Toque para ouvir.')] }];
  }
  function sHearSyl(u, target) {
    const prev = units.slice(Math.max(0, u.i - 2), u.i).flatMap(x => x.sylls);
    const own = distract(target, u.sylls, 3, soundKey);
    const d = distract(target, [...own, ...own, ...prev], nOpts(u), soundKey);
    const more = d.length < 2 ? distract(target, ['pa', 'ma', 'la', 'ta', 'bo', 'di'], 3, soundKey) : [];
    const ds = [...new Set([...d, ...more])].slice(0, nOpts(u) - 1);
    return {
      type: 'choose', say: [pt('Toque em'), pt(saySyl(target), 0.85)], show: { k: 'ear' },
      opts: shuffle([{ k: 'word', v: target, ok: true }, ...ds.map(v => ({ k: 'word', v, say: [pt(saySyl(v))] }))]),
      after: [pt(saySyl(target))],
    };
  }
  function sInit(u, word) {
    const fk = firstKey(word.w);
    const pool = [...allWords, ...anchors].filter(x => firstKey(x.w) !== fk && x.e !== word.e);
    const ds = distract(word, pool, 3, x => x.e);
    return {
      type: 'choose', say: [pt('Qual desenho começa com'), pt(initSyl(word.w), 0.85)], show: { k: 'ear' },
      opts: shuffle([{ k: 'emoji', v: word.e, ok: true, say: [pt(word.w)] }, ...ds.map(x => ({ k: 'emoji', v: x.e, say: [pt(x.w)] }))]),
      after: [pt(word.w)],
    };
  }
  function sBuild(u, word) {
    const keys = new Set(word.parts.map(p => soundKey(plain(p))));
    const pool = [...u.sylls, ...u.words.flatMap(w => w.parts)].filter(p => !word.parts.includes(p) && !keys.has(soundKey(plain(p))) && p.length <= 4);
    const extra = [...new Set(shuffle(pool))].slice(0, word.parts.length > 3 ? 1 : 2);
    return {
      type: 'build', emoji: word.e, parts: word.parts, pool: shuffle([...word.parts, ...extra]),
      say: [pt('Monte a palavra'), pt(word.w, 0.85)], after: [pt(word.w)],
    };
  }
  const similar = (a, b) => (plain(a.w)[0] === plain(b.w)[0] ? 2 : 0) + (a.w.length === b.w.length ? 1 : 0) + Math.random();
  function sHearWord(u, word) {
    const pool = wordsUpTo(u.i).filter(x => x.w !== word.w).sort((a, b) => similar(b, word) - similar(a, word)).slice(0, 6);
    const ds = distract(word, pool, 3, x => x.w);
    return {
      type: 'choose', say: [pt('Toque na palavra'), pt(word.w, 0.85)], show: { k: 'ear' }, cols: 1,
      opts: shuffle([{ k: 'word', v: word.w, ok: true }, ...ds.map(x => ({ k: 'word', v: x.w, say: [pt(x.w)] }))]),
      after: [pt(word.w)],
    };
  }
  function sRead(u, word, first) {
    let pool = wordsUpTo(u.i).filter(x => x.e !== word.e);
    if (pool.length < 4) pool = allWords.filter(x => x.e !== word.e);
    const ds = distract(word, pool, nOpts(u), x => x.e);
    return {
      type: 'choose', say: [pt(first ? 'Leia a palavra e toque no desenho certo.' : 'Leia!')],
      show: { k: 'word', parts: word.parts }, hint: { parts: word.parts.map(saySyl) },
      opts: shuffle([{ k: 'emoji', v: word.e, ok: true, say: [pt(word.w)] }, ...ds.map(x => ({ k: 'emoji', v: x.e, say: [pt(x.w)] }))]),
      after: [pt(word.w)],
    };
  }

  function lerA(u) {
    const steps = sIntro(u);
    if (u.noSyl) return steps.concat(sample(u.words, 8).map(w => sHearWord(u, w)));
    steps.push(...sample(u.sylls, 6).map(s => sHearSyl(u, s)));
    if (u.init === false) steps.push(...sample(u.words, 3).map(w => sHearWord(u, w)));
    else {
      const targets = u.vowels ? anchors : u.words.filter(w => plain(w.w)[0] === plain(u.t.toLowerCase())[0]);
      steps.push(...sample(targets.length ? targets : u.words, 3).map(w => sInit(u, w)));
    }
    return steps;
  }
  // n palavras distintas: primeiro as da unidade, completando com as de unidades anteriores (revisão).
  function pick(u, n, filter = () => true) {
    const own = shuffle(u.words.filter(filter)).slice(0, n);
    const seen = new Set(own.map(w => w.w));
    const old = shuffle(wordsUpTo(u.i - 1).filter(w => filter(w) && !seen.has(w.w)));
    return own.concat(old.slice(0, n - own.length));
  }
  function lerB(u) {
    // Nas vogais não há sílabas para montar: monta letra por letra (o-i, e-u, a-u...).
    const build = u.vowels ? sample(u.words.map(w => ({ ...w, parts: w.w.split('') })), 5) : pick(u, 5, w => w.parts.length > 1);
    return [...build.map(w => sBuild(u, w)), ...pick(u, 3).map(w => sHearWord(u, w))];
  }
  function lerC(u) {
    const ws = pick(u, 6);
    if (u.i > 0) { const seen = new Set(ws.map(w => w.w)); ws.push(...shuffle(wordsUpTo(u.i - 1).filter(w => !seen.has(w.w))).slice(0, 2)); }
    return shuffle(ws).map((w, k) => sRead(u, w, k === 0));
  }
  function lerF(k) {
    return D.F.slice(k * 6, k * 6 + 6).map(([text, ok, d1, d2], i) => ({
      type: 'choose', say: [pt(i === 0 ? 'Leia a frase e toque no desenho certo.' : 'Leia!')], cols: 1,
      show: { k: 'text', v: text, cls: 'sent' },
      opts: shuffle([{ k: 'emoji', v: ok, ok: true }, { k: 'emoji', v: d1 }, { k: 'emoji', v: d2 }]),
      after: [pt(text)],
    }));
  }

  const ler = [];
  units.forEach(u => {
    ler.push({ id: `l${u.i}a`, group: u.i, label: u.t, icon: '👂', build: () => lerA(u) });
    ler.push({ id: `l${u.i}b`, group: u.i, label: u.t, icon: '🧩', build: () => lerB(u) });
    ler.push({ id: `l${u.i}c`, group: u.i, label: u.t, icon: '📖', build: () => lerC(u) });
  });
  [0, 1, 2].forEach(k => ler.push({ id: `lf${k}`, group: units.length, label: 'FRASES', icon: '📜', build: () => lerF(k) }));

  /* ---------- MATEMÁTICA ---------- */
  const THINGS = ['🍎', '🐟', '⭐', '🎈', '🐞', '🍌', '🚗', '🌸', '🍪', '🐥'];
  const thing = () => THINGS[rnd(THINGS.length)];
  const numOpts = (n, lo, hi, k = 3) => {
    const c = range(Math.max(lo, n - 3), Math.min(hi, n + 3)).filter(x => x !== n);
    return shuffle([{ k: 'num', v: String(n), ok: true }, ...shuffle(c).slice(0, k - 1).map(x => ({ k: 'num', v: String(x) }))]);
  };
  const distinct = (gen, n) => { const out = []; let last = null, g = 0; while (out.length < n && g++ < 200) { const s = gen(); if (s.key !== last) { last = s.key; out.push(s); } } return out; };

  const mCount = (lo, hi) => () => { const n = lo + rnd(hi - lo + 1); return { key: n, type: 'choose', say: [pt('Quantos são? Conte!')], show: { k: 'groups', v: [{ e: thing(), n }] }, opts: numOpts(n, 1, Math.max(hi, 4)), after: [pt(n)] }; };
  const FEED = [['🐵', '🍌', 'O macaco', 'bananas'], ['🐰', '🥕', 'O coelho', 'cenouras'], ['🐶', '🦴', 'O cachorro', 'ossos'], ['🐭', '🧀', 'O ratinho', 'queijos']];
  const mFeed = (lo, hi) => () => { const n = lo + rnd(hi - lo + 1); const [who, e, nm, it] = FEED[rnd(FEED.length)]; return { key: n, type: 'feed', n, e, who, say: [pt(`${nm} quer ${n} ${it}. Toque em ${n}, e depois no botão verde!`)], after: [pt(`${n}! Muito bem!`)] }; };
  const mCompare = (hi, less) => () => {
    let a = 1 + rnd(hi), b = 1 + rnd(hi); if (a === b) b = a === hi ? a - 1 : a + 1;
    const e = thing(); const win = less ? Math.min(a, b) : Math.max(a, b);
    return { key: a * 100 + b, type: 'choose', say: [pt(less ? 'Onde tem menos?' : 'Onde tem mais?')], show: null, cols: 2, opts: [a, b].map(n => ({ k: 'items', v: { e, n }, ok: n === win })), after: [pt(`${win} é ${less ? 'menos' : 'mais'}!`)] };
  };
  const mHear = (lo, hi) => () => { const n = lo + rnd(hi - lo + 1); return { key: n, type: 'choose', say: [pt('Toque no número'), pt(n, 0.85)], show: { k: 'ear' }, opts: numOpts(n, lo, hi, 4), after: [pt(n)] }; };
  const mSeq = (hi, before) => () => {
    const n = before ? 2 + rnd(hi - 1) : 1 + rnd(hi - 1); const ans = before ? n - 1 : n + 1;
    const txt = before ? `? , ${n}` : `${n - 1 > 0 ? n - 1 + ', ' : ''}${n}, ?`;
    return { key: n, type: 'choose', say: [pt(`Qual número vem ${before ? 'antes' : 'depois'} do ${n}?`)], show: { k: 'text', v: txt }, opts: numOpts(ans, 0, hi + 1), after: [pt(before ? `${ans}, ${n}` : `${n}, ${ans}`)] };
  };
  const mAdd = (max, objs) => () => {
    const a = 1 + rnd(max - 1), b = 1 + rnd(max - a); const e = thing();
    const show = objs ? { k: 'groups', v: [{ e, n: a }, { op: '+' }, { e, n: b }] } : { k: 'text', v: `${a} + ${b}` };
    return { key: a * 100 + b, type: 'choose', say: [pt(`${a} mais ${b}. Quanto é?`)], show, dots: !objs && max <= 10 ? [a, b] : null, opts: numOpts(a + b, 1, max + 2), after: [pt(`${a} mais ${b} é igual a ${a + b}`)] };
  };
  const mSub = (max, objs) => () => {
    const a = 2 + rnd(max - 1), b = 1 + rnd(a - 1); const e = thing();
    const show = objs ? { k: 'groups', v: [{ e, n: a, fade: b }] } : { k: 'text', v: `${a} − ${b}` };
    return { key: a * 100 + b, type: 'choose', say: [pt(objs ? `Tinha ${a}. Saíram ${b}. Quantos ficaram?` : `${a} menos ${b}. Quanto é?`)], show, opts: numOpts(a - b, 0, max), after: [pt(`${a} menos ${b} é igual a ${a - b}`)] };
  };
  const mTens = () => () => { const n = 10 * (1 + rnd(10)); const c = shuffle(range(1, 10).map(x => x * 10).filter(x => x !== n)).slice(0, 3); return { key: n, type: 'choose', say: [pt('Toque no número'), pt(n, 0.85)], show: { k: 'ear' }, opts: shuffle([{ k: 'num', v: String(n), ok: true }, ...c.map(x => ({ k: 'num', v: String(x) }))]), after: [pt(n)] }; };
  const mBig = () => () => {
    const n = 21 + rnd(79); const rev = Number(String(n).split('').reverse().join(''));
    const c = [...new Set([rev, n + 10, n - 10, n + 1, n - 1])].filter(x => x !== n && x > 10 && x < 100);
    return { key: n, type: 'choose', say: [pt('Toque no número'), pt(n, 0.85)], show: { k: 'ear' }, opts: shuffle([{ k: 'num', v: String(n), ok: true }, ...shuffle(c).slice(0, 3).map(x => ({ k: 'num', v: String(x) }))]), after: [pt(n)] };
  };
  const mDouble = () => () => { const a = 1 + rnd(5); const e = thing(); return { key: a, type: 'choose', say: [pt(`Qual é o dobro de ${a}? ${a} mais ${a}.`)], show: { k: 'groups', v: [{ e, n: a }, { op: '+' }, { e, n: a }] }, opts: numOpts(2 * a, 1, 12), after: [pt(`O dobro de ${a} é ${2 * a}`)] }; };
  const PROB = [['🍬', 'balas'], ['🍎', 'maçãs'], ['🍌', 'bananas'], ['⭐', 'estrelas']];
  const mProb = () => () => {
    const [e, it] = PROB[rnd(PROB.length)];
    if (rnd(2)) { const a = 1 + rnd(5), b = 1 + rnd(4); return { key: a * 100 + b, type: 'choose', say: [pt(`A Lila tinha ${a} ${it} e ganhou mais ${b}. Quantas ${it} ela tem agora?`)], show: { k: 'groups', v: [{ e, n: a }, { op: '+' }, { e, n: b }] }, opts: numOpts(a + b, 1, 10), after: [pt(`${a} mais ${b} é igual a ${a + b}`)] }; }
    const a = 3 + rnd(6), b = 1 + rnd(a - 1);
    return { key: a * 1000 + b, type: 'choose', say: [pt(`A Lila tinha ${a} ${it} e comeu ${b}. Quantas ${it} sobraram?`)], show: { k: 'groups', v: [{ e, n: a, fade: b }] }, opts: numOpts(a - b, 0, 9), after: [pt(`${a} menos ${b} é igual a ${a - b}`)] };
  };
  const mix = (...gens) => () => gens[rnd(gens.length)]();

  const MAT = [
    ['1-3', '🍎', mCount(1, 3)], ['1-5', '🖐️', mCount(1, 5)], ['dar até 5', '🐵', mFeed(1, 5)],
    ['6-10', '🔟', mCount(5, 10)], ['dar até 10', '🐰', mFeed(4, 10)], ['mais', '⚖️', mCompare(6, false)],
    ['menos', '🪶', mCompare(9, true)], ['números 0-10', '👂', mHear(0, 10)], ['depois', '➡️', mSeq(9, false)],
    ['antes', '⬅️', mSeq(10, true)], ['somar até 5', '➕', mAdd(5, true)], ['somar até 10', '➕', mAdd(10, true)],
    ['somar sem desenho', '🧠', mAdd(10, false)], ['tirar até 5', '➖', mSub(5, true)], ['tirar até 10', '➖', mSub(10, true)],
    ['tirar sem desenho', '🧠', mSub(10, false)], ['contar 11-20', '🧮', mCount(11, 20)], ['números 11-20', '👂', mHear(11, 20)],
    ['depois até 20', '➡️', mSeq(19, false)], ['dobro', '👯', mDouble()], ['historinhas', '🦉', mProb()],
    ['somar até 20', '➕', mAdd(20, false)], ['dezenas', '💯', mTens()], ['até 100', '🚀', mBig()],
    ['desafio', '🏆', mix(mAdd(10, false), mSub(10, false), mDouble(), mProb(), mSeq(19, false))],
  ];
  const mat = MAT.map(([label, icon, gen], i) => ({ id: `m${i}`, label, icon, build: () => distinct(gen, 8) }));

  /* ---------- INGLÊS ---------- */
  const themes = D.E.map((t, i) => ({ ...t, i, items: t.words.map(([e, p, v]) => ({ en: e, pt: p, k: t.kind || 'emoji', v })) }));
  const eOpt = (x, ok) => ({ k: x.k, v: x.v, ok, say: ok ? undefined : [en(x.en)] });
  function eQuiz(target, pool, k) {
    const ds = distract(target, pool.filter(x => x.k === target.k), k, x => x.v);
    return { type: 'choose', say: [en(target.en, 0.9)], show: { k: 'ear' }, opts: shuffle([eOpt(target, true), ...ds.map(x => eOpt(x, false))]), after: [en(target.en)] };
  }
  const eIntro = x => ({
    type: 'intro', big: x.k === 'num' ? x.v : '', emoji: x.k === 'emoji' ? x.v : '', swatch: x.k === 'swatch' ? x.v : '',
    say: [pt(`${x.pt}, em inglês, é`), en(x.en, 0.8), en(x.en)], taps: [{ label: '🔊', say: [en(x.en)] }],
  });
  function engTheme(t) {
    const steps = []; const known = [];
    for (let i = 0; i < t.items.length; i += 2) {
      const pair = t.items.slice(i, i + 2);
      pair.forEach(x => { steps.push(eIntro(x)); known.push(x); });
      const pool = known.length >= 3 ? known : t.items;
      pair.forEach(x => steps.push(eQuiz(x, pool, 3)));
    }
    sample(t.items, 4).forEach(x => steps.push(eQuiz(x, t.items, 4)));
    return steps;
  }
  function engReview(upTo) {
    const all = themes.slice(0, upTo + 1).flatMap(t => t.items);
    return sample(all, 10).map(x => eQuiz(x, all, 4));
  }
  const byEn = Object.fromEntries(themes.flatMap(t => t.items).map(x => [x.en, x]));
  const combo = (say, ok, d1, d2) => ({ type: 'choose', say: [en(say, 0.85)], show: { k: 'ear' }, opts: shuffle([{ k: 'emoji', v: ok, ok: true }, { k: 'emoji', v: d1 }, { k: 'emoji', v: d2 }]), after: [en(say)] });
  const NUMW = ['', 'one', 'two', 'three', 'four', 'five'];
  function engCount() {
    const an = ['dog', 'cat', 'bird', 'cow', 'pig', 'duck', 'frog', 'bear'];
    return range(1, 8).map(() => {
      const [a, b] = sample(an, 2); const n = 2 + rnd(4); const m = n === 5 ? 3 : n + 1;
      return combo(`${NUMW[n]} ${a}s`, byEn[a].v.repeat(n), byEn[a].v.repeat(m), byEn[b].v.repeat(n));
    });
  }
  function engEats() {
    const an = ['dog', 'cat', 'monkey', 'rabbit', 'bear', 'pig'], fo = ['apple', 'banana', 'bread', 'egg', 'cake', 'cheese'];
    return range(1, 8).map(() => { const [a, a2] = sample(an, 2), [f, f2] = sample(fo, 2); return combo(`The ${a} eats the ${f}`, byEn[a].v + byEn[f].v, byEn[a2].v + byEn[f].v, byEn[a].v + byEn[f2].v); });
  }
  function engHas() {
    const pe = ['boy', 'girl', 'mom', 'dad', 'baby', 'grandma'], th = ['ball', 'book', 'car', 'key', 'hat', 'flower'];
    return range(1, 8).map(() => { const [p, p2] = sample(pe, 2), [t, t2] = sample(th, 2); return combo(`The ${p} has a ${t}`, byEn[p].v + byEn[t].v, byEn[p2].v + byEn[t].v, byEn[p].v + byEn[t2].v); });
  }
  const eng = [];
  themes.forEach(t => {
    eng.push({ id: `e${t.i}`, label: t.t, icon: t.icon, build: () => engTheme(t) });
    if (t.i % 3 === 2) eng.push({ id: `er${t.i}`, label: 'review', icon: '🔁', build: () => engReview(t.i) });
    if (t.i === 5) eng.push({ id: 'ep0', label: 'three cats', icon: '🐱🐱', build: engCount });
    if (t.i === 8) eng.push({ id: 'ep1', label: 'the dog eats…', icon: '🐶🍎', build: engEats });
    if (t.i === 11) eng.push({ id: 'ep2', label: 'the girl has…', icon: '👧⚽', build: engHas });
  });
  eng.push({ id: 'erz', label: 'review', icon: '🏆', build: () => engReview(themes.length - 1) });

  G.ESCOLA_LESSONS = { ler, mat, eng, units, saySyl, plain };
})(typeof window !== 'undefined' ? window : globalThis);
