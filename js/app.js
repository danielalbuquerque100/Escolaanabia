/* Motor do jogo: estado, voz, sons e telas. */
(function () {
  'use strict';
  const D = window.ESCOLA_DATA, LES = window.ESCOLA_LESSONS;
  const Q = new URLSearchParams(location.search);
  const FAST = Q.has('fast'); // modo de teste: sem voz e sem esperas
  const app = document.getElementById('app');
  const wait = ms => new Promise(r => setTimeout(r, FAST ? 0 : ms));
  const rnd = n => Math.floor(Math.random() * n);

  /* ---------- estado ---------- */
  const KEY = 'escola.v1';
  const DEF = { name: '', upper: true, rate: 1, unlockAll: false, stars: {}, stickers: [], streak: { last: '', count: 0 }, today: { date: '', n: 0 }, greeted: false };
  /* Progresso guardado em vários lugares ao mesmo tempo (localStorage, IndexedDB, cookie e, dentro do
     Claude, o banco do artifact). Ao abrir, junta tudo: estrelas pelo máximo, figurinhas pela união.
     Assim, se o navegador apagar um dos lugares, o progresso volta pelos outros. */
  const fresh = () => JSON.parse(JSON.stringify(DEF));
  const parse = s => { try { const o = typeof s === 'string' ? JSON.parse(s) : s; return o && typeof o === 'object' ? o : null; } catch (e) { return null; } };
  function merge(a, b) {
    if (!b) return a; if (!a) return Object.assign(fresh(), b);
    let [old, neu] = (a.t || 0) >= (b.t || 0) ? [b, a] : [a, b];
    const out = Object.assign(fresh(), old, neu);
    const wiped = neu.reset && neu.reset >= (old.t || 0); // 'Apagar todo o progresso' vale sobre cópias antigas
    if (wiped) old = Object.assign({}, old, { stars: {}, stickers: [], streak: neu.streak, today: neu.today });
    out.stars = Object.assign({}, old.stars);
    for (const [k, v] of Object.entries(neu.stars || {})) out.stars[k] = Math.max(out.stars[k] || 0, v || 0);
    out.stickers = [...new Set([...(neu.stickers || []), ...(old.stickers || [])])];
    const sl = x => (x && x.streak && x.streak.last) || '';
    out.streak = Object.assign({}, sl(a) >= sl(b) ? a.streak : b.streak);
    out.today = Object.assign({}, ((a.today || {}).date || '') >= ((b.today || {}).date || '') ? a.today : b.today);
    if (out.today && b.today && a.today && a.today.date === b.today.date) out.today.n = Math.max(a.today.n || 0, b.today.n || 0);
    if (wiped) { out.streak = Object.assign({}, neu.streak); out.today = Object.assign({}, neu.today); }
    out.greeted = !!(a.greeted || b.greeted);
    out.t = Math.max(a.t || 0, b.t || 0);
    return out;
  }
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  /* código compacto (figurinhas viram números) para cookie e backup */
  function pack(s) {
    const o = Object.assign({}, s, { stickers: (s.stickers || []).map(x => D.STICKERS.indexOf(x)).filter(i => i >= 0) });
    return btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function unpack(code) {
    try {
      const b = String(code).trim().replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
      const o = JSON.parse(decodeURIComponent(escape(atob(b))));
      if (!o || typeof o !== 'object' || typeof o.stars !== 'object') return null;
      o.stickers = (o.stickers || []).map(i => typeof i === 'number' ? D.STICKERS[i] : i).filter(Boolean);
      return o;
    } catch (e) { return null; }
  }
  const Store = (() => {
    const CK = 'escola_bk';
    const ls = { get: () => { try { return parse(localStorage.getItem(KEY)); } catch (e) { return null; } },
      set: v => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { } } };
    const ck = { get: () => { const m = document.cookie.match(/(?:^|;\s*)escola_bk=([^;]*)/); return m ? unpack(m[1]) : null; },
      set: v => { try { const c = pack(v); if (c.length < 3900) document.cookie = `${CK}=${c};max-age=315360000;path=/;SameSite=Lax${location.protocol === 'https:' ? ';Secure' : ''}`; } catch (e) { } } };
    let dbp = null;
    const idb = () => dbp || (dbp = new Promise(res => {
      try { const r = indexedDB.open('escola', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv');
        r.onsuccess = () => res(r.result); r.onerror = () => res(null); r.onblocked = () => res(null); setTimeout(() => res(null), 3000);
      } catch (e) { res(null); } }));
    const ix = {
      get: () => idb().then(db => db && new Promise(res => { try { const q = db.transaction('kv').objectStore('kv').get(KEY); q.onsuccess = () => res(parse(q.result)); q.onerror = () => res(null); } catch (e) { res(null); } })),
      set: v => idb().then(db => { try { db && db.transaction('kv', 'readwrite').objectStore('kv').put(JSON.stringify(v), KEY); } catch (e) { } }),
    };
    /* banco do artifact (quando o app roda dentro do Claude): segue a conta, não o aparelho */
    let cloud = null;
    const cloudP = (async () => {
      try {
        if (!window.claude || typeof window.claude.use !== 'function') return null;
        const [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
        if (!db || !user) return null;
        const id = await user.id(); if (!id) return null;
        const doc = db.doc(`data/users/${id}/progress`);
        return cloud = { get: async () => { const s = await doc.get(); return s && s.exists && !(s.metadata && s.metadata.fromCache) ? parse((s.data() || {}).state) : null; },
          set: v => doc.set({ state: JSON.stringify(v), t: v.t || 0 }).catch(() => { }) };
      } catch (e) { return null; }
    })();
    let timer = 0;
    return {
      load: () => merge(ls.get(), ck.get()) || fresh(),
      save(v) {
        v.t = Date.now(); ls.set(v); ck.set(v);
        clearTimeout(timer); timer = setTimeout(() => { ix.set(v); cloud && cloud.set(v); }, 300);
      },
      /* fontes lentas: chama back(estado) se acharem progresso que não estava aqui */
      async sync(cur, back) {
        let m = cur;
        m = merge(m, await ix.get().catch(() => null));
        const c = await Promise.race([cloudP, new Promise(r => setTimeout(() => r(null), 15000))]);
        if (c) m = merge(m, await c.get().catch(() => null));
        if (!same(m, cur)) back(m);
        this.save(m);
      },
      persist: () => { try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) { } },
    };
  })();
  let S = Store.load();
  function save() { Store.save(S); }
  const dstr = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const todayStr = () => dstr(new Date());
  function todayN() { if (S.today.date !== todayStr()) S.today = { date: todayStr(), n: 0 }; return S.today.n; }
  const GOAL = 3; // lições por dia para abrir o baú

  const W = {
    ler: { name: 'LER', say: 'Ler', icon: '📖' },
    mat: { name: 'NÚMEROS', say: 'Números', icon: '🔢' },
    eng: { name: 'INGLÊS', say: 'Inglês', icon: '🌎' },
  };
  const starsOf = id => S.stars[id] || 0;
  const unlocked = (w, i) => S.unlockAll || i === 0 || starsOf(LES[w][i - 1].id) > 0;
  const nextIdx = w => { const i = LES[w].findIndex(L => !starsOf(L.id)); return i < 0 ? LES[w].length - 1 : i; };
  const doneCount = w => LES[w].filter(L => starsOf(L.id)).length;

  /* ---------- voz ---------- */
  const pt = (t, r) => ({ t: String(t), l: 'pt', r });
  const Voice = (() => {
    const synth = window.speechSynthesis; const v = { pt: null, en: null }; let tok = 0;
    function pickAll() {
      if (!synth) return;
      const all = synth.getVoices() || []; const norm = l => (l || '').replace('_', '-').toLowerCase();
      const best = (langs, chosen) => {
        let b = null, bs = -1;
        for (const x of all) {
          const l = norm(x.lang); let sc = -1;
          langs.forEach((p, i) => { if (l.startsWith(p)) sc = Math.max(sc, (langs.length - i) * 10); });
          if (sc < 0) continue;
          if (chosen && x.name === chosen) return x; // escolhida pelo adulto
          if (/natural|neural|online|premium|enhanced|aprimorad|melhorad/i.test(x.name)) sc += 8;
          if (/google/i.test(x.name)) sc += 5;
          if (/luciana|francisca|thalita|fernanda|samantha|jenny|aria|ava|allison/i.test(x.name)) sc += 4;
          if (x.localService === false) sc += 3;
          if (/espeak|compact|robot/i.test(x.name)) sc -= 15;
          if (sc > bs) { bs = sc; b = x; }
        }
        return b;
      };
      v.pt = best(['pt-br', 'pt'], S.vPt);
      v.en = best(['en-us', 'en-gb', 'en'], S.vEn);
      v.list = all;
    }
    if (synth) { pickAll(); if (synth.addEventListener) synth.addEventListener('voiceschanged', pickAll); else synth.onvoiceschanged = pickAll; }
    // Saúde da voz: se nenhuma fala começar de verdade, avisamos o adulto em vez de ficar mudo.
    let worked = false, tries = 0;
    function failed() { tries++; if (!worked && tries >= 2) document.dispatchEvent(new Event('novoice')); }
    if (!synth && !FAST) setTimeout(() => document.dispatchEvent(new Event('novoice')), 0);
    // Áudios gravados (voz humana sintética de alta qualidade): frase → arquivo. O que não tiver áudio usa a voz do aparelho.
    const CLIPS = window.ESCOLA_AUDIO || {};
    const audio = typeof Audio !== 'undefined' ? new Audio() : null;
    if (audio) audio.preload = 'auto';
    const keyOf = it => it.l + '|' + it.t.trim();
    // Cada frase vira um trecho: assim uma frase gravada pode ser reaproveitada em qualquer lugar.
    const split = seq => seq.flatMap(it => String(it.t).split(/(?<=[.!?])\s+/).filter(x => x.trim()).map(t => ({ ...it, t: t.trim() })));
    if (FAST) window.__said = [];
    function stop() {
      tok++;
      if (synth) try { synth.cancel(); } catch (e) { /* ignore */ }
      if (audio) try { audio.pause(); } catch (e) { /* ignore */ }
    }
    // iPhone/iPad só liberam som e voz se começarem dentro do toque: chamar no clique, sem esperar nada.
    const SILENT = 'data:audio/mpeg;base64,SUQzBAAAAAAAI1RTU0UAAAAPAAADTGF2ZjYwLjE2LjEwMAAAAAAAAAAAAAAA//NwwAAAAAAAAAAAAEluZm8AAAAPAAAABgAAAykAWlpaWlpaWlpaWlpaWlpaWnt7e3t7e3t7e3t7e3t7e3t7nJycnJycnJycnJycnJycnL29vb29vb29vb29vb29vb293t7e3t7e3t7e3t7e3t7e3t7/////////////////////AAAAAExhdmM2MC4zMQAAAAAAAAAAAAAAACQCowAAAAAAAAMpso+sIAAAAAAAAAAAAAAAAAD/80DEAAAAA0gAAAAATEFNRTMuMTAwVVVVVVVVVVVVVUxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zQsRbAAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVVUxBTUUzLjEwMFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zQMSkAAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NCxKMAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//NAxKQAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/80LEowAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVU=';
    function unlock() {
      if (FAST) return;
      if (audio) try { audio.src = SILENT; const p = audio.play(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* ignore */ }
      if (synth) try { synth.cancel(); synth.resume(); const u = new SpeechSynthesisUtterance(' '); u.volume = 0; u.lang = 'pt-BR'; synth.speak(u); } catch (e) { /* ignore */ }
    }
    function clip(file) {
      return new Promise(res => {
        let done = false; const fin = ok => { if (done) return; done = true; clearTimeout(t); audio.onended = audio.onerror = null; res(ok); };
        const t = setTimeout(() => fin(true), 15000);
        audio.onended = () => fin(true); audio.onerror = () => fin(false);
        try { audio.src = file; audio.playbackRate = S.rate || 1; const p = audio.play(); if (p && p.catch) p.catch(() => fin(false)); } catch (e) { fin(false); }
      });
    }
    function tts(it) {
      if (!synth) return Promise.resolve();
      return new Promise(res => {
        const u = new SpeechSynthesisUtterance(it.t); const isEn = it.l === 'en';
        u.lang = isEn ? 'en-US' : 'pt-BR'; const vo = isEn ? v.en : v.pt; if (vo) u.voice = vo;
        u.rate = Math.max(0.5, (it.r || 1) * (isEn ? 0.9 : 1) * S.rate); u.pitch = 1; u.volume = 1;
        let done = false, began = false;
        const fin = ok => { if (done) return; done = true; clearTimeout(t); clearTimeout(t0); if (!ok && !began) failed(); res(); };
        u.onstart = () => { began = true; worked = true; tries = 0; document.dispatchEvent(new Event('voiceok')); };
        u.onend = () => fin(true); u.onerror = () => fin(false);
        const t0 = setTimeout(() => { if (!began) fin(false); }, 4000); // não começou em 4 s: algo bloqueou
        const t = setTimeout(() => fin(true), 4000 + it.t.length * 120 / u.rate); // nunca trava se o navegador não avisar o fim
        try { if (synth.paused) synth.resume(); synth.speak(u); } catch (e) { fin(false); }
      });
    }
    async function one(it) {
      const f = CLIPS[keyOf(it)];
      if (f && audio && await clip(f)) return;
      await tts(it);
    }
    async function speak(seq) {
      const was = synth && (synth.speaking || synth.pending);
      stop(); const my = tok;
      if (!seq || !seq.length) return;
      const items = split(seq);
      if (FAST) { items.forEach(it => window.__said.push(keyOf(it))); return; }
      if (was) { await wait(80); if (my !== tok) return; } // Chrome às vezes descarta a fala logo após cancelar
      for (const it of items) { if (my !== tok) return; await one(it); }
    }
    return { speak, stop, unlock, repick: pickAll, voices: lang => (v.list || []).filter(x => (x.lang || '').toLowerCase().replace('_', '-').startsWith(lang)), ok: () => worked, info: () => ({ any: !!synth, pt: v.pt && v.pt.name, en: v.en && v.en.name, all: synth ? synth.getVoices().length : 0 }) };
  })();

  // Aviso para o adulto quando a voz não funciona (a criança não lê, então sem voz o app não serve).
  document.addEventListener('novoice', () => {
    if (document.getElementById('novoice')) return;
    const b = document.createElement('button'); b.id = 'novoice'; b.textContent = '🔇 Sem voz? Toque aqui (adulto)';
    b.onclick = () => { b.remove(); parents(); }; document.body.appendChild(b);
  });
  document.addEventListener('voiceok', () => { const b = document.getElementById('novoice'); if (b) b.remove(); });

  /* ---------- sons ---------- */
  const Sfx = (() => {
    let ctx = null;
    function tone(f, t0, dur, type = 'sine', vol = 0.18) {
      if (FAST) return;
      try {
        ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
        if (ctx.state === 'suspended') ctx.resume();
        const o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.value = f;
        const t = ctx.currentTime + t0; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + dur + 0.05);
      } catch (e) { /* sem áudio */ }
    }
    return {
      tap: () => tone(520, 0, 0.08, 'triangle', 0.1),
      ok: () => { tone(660, 0, 0.14); tone(990, 0.1, 0.22); },
      no: () => tone(196, 0, 0.25, 'triangle', 0.14),
      win: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.11, 0.3)),
    };
  })();

  /* ---------- util de tela ---------- */
  let screenTok = 0;
  function screen(cls, html) {
    screenTok++; Voice.stop();
    app.className = 'scr ' + cls + (S.upper ? ' upper' : '');
    app.innerHTML = html; window.scrollTo(0, 0);
    return app;
  }
  const on = (sel, fn, root = app) => root.querySelectorAll(sel).forEach(el => el.addEventListener('click', e => fn(el, e)));
  function confetti() {
    const box = document.createElement('div'); box.className = 'confetti';
    const bits = ['⭐', '🎉', '✨', '🌟', '🎊', '💛', '💜'];
    for (let i = 0; i < 28; i++) { const s = document.createElement('span'); s.textContent = bits[rnd(bits.length)]; s.style.left = rnd(100) + '%'; s.style.animationDelay = (rnd(80) / 100) + 's'; s.style.fontSize = (18 + rnd(26)) + 'px'; box.appendChild(s); }
    document.body.appendChild(box); setTimeout(() => box.remove(), 3200);
  }
  const hi = () => ''; // o nome não entra na fala: misturaria a voz gravada com a do aparelho

  /* ---------- início ---------- */
  function start() {
    screen('start', `
      <div class="owl big">🦉</div>
      <button class="go" data-go aria-label="Começar">▶</button>`);
    on('[data-go]', () => { Voice.unlock(); Store.persist(); Sfx.ok(); home(true); });
  }

  /* ---------- casa ---------- */
  function home(greet) {
    const n = todayN();
    const dots = Array.from({ length: GOAL }, (_, i) => `<span class="${i < n ? 'on' : ''}">⭐</span>`).join('');
    const least = Object.keys(W).sort((a, b) => doneCount(a) / LES[a].length - doneCount(b) / LES[b].length)[0];
    screen('home', `
      <header class="hud">
        <div class="pill streak" title="dias seguidos">🔥 <b>${S.streak.count}</b></div>
        <div class="pill mission" title="missão do dia">${dots}<span class="chest">${n >= GOAL ? '🎁' : '🔒'}</span></div>
        <button class="ic" data-album aria-label="Figurinhas">🏆<small>${S.stickers.length}</small></button>
        <button class="ic gear" data-gear aria-label="Área dos pais (segure)">⚙️</button>
      </header>
      <button class="owl" data-owl aria-label="Lila">🦉</button>
      <main class="worlds">
        ${Object.entries(W).map(([k, w]) => `
          <button class="world w-${k} ${n < GOAL && k === least ? 'pulse' : ''}" data-w="${k}">
            <span class="wi">${w.icon}</span><span class="wn">${w.name}</span>
            <span class="wp"><i style="width:${Math.round(100 * doneCount(k) / LES[k].length)}%"></i></span>
          </button>`).join('')}
      </main>`);
    const greeting = () => {
      const first = !S.greeted; S.greeted = true; save();
      if (first) return [pt(`Oi${hi()}! Eu sou a Lila, a coruja. Vamos aprender brincando?`), pt('Toque em um mundo para começar!')];
      if (n >= GOAL) return [pt(`Oi${hi()}! Você já cumpriu a missão de hoje. Pode brincar mais um pouco ou voltar amanhã!`)];
      return [pt(`Oi${hi()}! Que bom te ver! Escolha um mundo.`)];
    };
    if (greet) Voice.speak(greeting());
    on('[data-owl]', () => Voice.speak(greeting()));
    on('[data-w]', el => { Sfx.tap(); map(el.dataset.w, true); });
    on('[data-album]', () => { Sfx.tap(); album(); });
    const gear = app.querySelector('[data-gear]'); let t = null;
    const down = () => { gear.classList.add('hold'); t = setTimeout(parents, 1500); };
    const up = () => { gear.classList.remove('hold'); clearTimeout(t); };
    gear.addEventListener('pointerdown', down); ['pointerup', 'pointerleave', 'pointercancel'].forEach(e => gear.addEventListener(e, up));
    gear.addEventListener('contextmenu', e => e.preventDefault());
  }

  /* ---------- mapa ---------- */
  function node(w, L, i, cur) {
    const st = starsOf(L.id), open = unlocked(w, i);
    return `<button class="node ${open ? '' : 'locked'} ${i === cur && open ? 'cur' : ''}" data-i="${i}" aria-label="${L.label}">
      <span class="ni">${open ? L.icon : '🔒'}</span>
      <span class="ns">${'★'.repeat(st)}<em>${'★'.repeat(3 - st)}</em></span></button>`;
  }
  function map(w, announce) {
    const list = LES[w], cur = nextIdx(w);
    let body = '';
    if (w === 'ler') {
      const groups = [];
      list.forEach((L, i) => { (groups[L.group] = groups[L.group] || { label: L.label, items: [] }).items.push([L, i]); });
      body = groups.map(g => `<section class="unit"><h2 class="wd">${g.label}</h2><div class="row">${g.items.map(([L, i]) => node(w, L, i, cur)).join('')}</div></section>`).join('');
    } else body = `<div class="grid">${list.map((L, i) => node(w, L, i, cur)).join('')}</div>`;
    screen('map w-' + w, `
      <header class="hud"><button class="ic" data-home aria-label="Voltar">🏠</button><h1>${W[w].icon} ${W[w].name}</h1><div class="pill">⭐ <b>${list.reduce((a, L) => a + starsOf(L.id), 0)}</b></div></header>
      <main class="path">${body}</main>`);
    const c = app.querySelector('.node.cur'); if (c && c.scrollIntoView) c.scrollIntoView({ block: 'center' });
    if (announce) Voice.speak([pt(W[w].say + '!'), pt('Toque na bolinha que está pulando.')]);
    on('[data-home]', () => { Sfx.tap(); home(); });
    on('.node', el => {
      const i = +el.dataset.i;
      if (!unlocked(w, i)) { Sfx.no(); el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); Voice.speak([pt('Esse ainda está fechado. Termine o anterior primeiro!')]); return; }
      Sfx.tap(); play(w, i);
    });
  }

  /* ---------- lição ---------- */
  const PRAISE = ['Muito bem!', 'Isso mesmo!', 'Você é fera!', 'Arrasou!', 'Que demais!', 'Perfeito!'];
  const PRAISE_EN = ['Good job!', 'Great!', 'Awesome!', 'Well done!'];
  function itemsHTML(g) { let h = ''; for (let i = 0; i < g.n; i++) h += `<span class="${g.fade && i >= g.n - g.fade ? 'gone' : ''}">${g.e}</span>`; return `<span class="items ${g.n > 10 ? 'ten' : ''}">${h}</span>`; }
  function showHTML(s, step) {
    if (!s) return '';
    if (s.k === 'word') return `<div class="bigword wd" style="--len:${s.parts.join('').length}">${s.parts.map((p, i) => `<span class="sy${i % 2}">${p}</span>`).join('')}</div>`;
    if (s.k === 'text') return `<div class="bigtext ${s.cls || ''} ${s.cls ? 'wd' : ''}">${s.v}</div>` + (step.dots ? `<div class="dots">${step.dots.map(n => `<span>${'●'.repeat(n)}</span>`).join('<b>+</b>')}</div>` : '');
    if (s.k === 'emoji') return `<div class="bigem">${s.v}</div>`;
    if (s.k === 'groups') return `<div class="groups">${s.v.map(g => (g.op ? `<span class="op">${g.op}</span>` : itemsHTML(g))).join('')}</div>`;
    if (s.k === 'ear') return `<button class="ear" data-act="rep" aria-label="Ouvir de novo">🔊</button>`;
    return '';
  }
  const graphemes = v => { try { return [...new Intl.Segmenter().segment(v)].length; } catch (e) { return [...v].length; } };
  function optHTML(o, i) {
    const inner = o.k === 'emoji' ? `<span class="em ${graphemes(o.v) > 1 ? 'multi' : ''}">${o.v}</span>` : o.k === 'swatch' ? `<span class="sw" style="background:${o.v}"></span>`
      : o.k === 'items' ? itemsHTML(o.v) : `<span class="tx ${o.k === 'num' ? 'num' : 'wd'}" style="--len:${Math.max(3, o.v.length)}">${o.v}</span>`;
    return `<button class="opt k-${o.k}" data-i="${i}" ${o.ok ? 'data-ok="1"' : ''}>${inner}</button>`;
  }

  function play(w, idx) {
    const L = LES[w][idx];
    let queue = L.build(), cur = null, errors = 0, done = 0, combo = 0, busy = false, curErr = false;
    const my = screenTok + 1; // o screen() abaixo incrementa; se mudar de tela, a lição morre
    const alive = () => screenTok === my;

    screen('lesson w-' + w, `
      <header class="hud"><button class="ic" data-act="quit" aria-label="Sair">✖</button>
        <div class="bar"><i></i></div>
        <button class="ic" data-act="hint" aria-label="Dica" hidden>💡</button>
        <button class="ic" data-act="rep" aria-label="Ouvir de novo">🔊</button></header>
      <main class="stage"></main>`);
    const stage = app.querySelector('.stage'), bar = app.querySelector('.bar i'), hintBtn = app.querySelector('[data-act="hint"]');
    app.addEventListener('click', onAct);
    function onAct(e) {
      if (!alive()) { app.removeEventListener('click', onAct); return; }
      const b = e.target.closest('[data-act]'); if (!b) return;
      const a = b.dataset.act;
      if (a === 'quit') { app.removeEventListener('click', onAct); Sfx.tap(); map(w); }
      else if (a === 'rep') { if (!busy) Voice.speak(cur.say); }
      else if (a === 'hint') hint();
    }
    async function hint() {
      if (busy || !cur.hint) return;
      const spans = stage.querySelectorAll('.bigword span'); const tk = cur;
      for (let i = 0; i < cur.hint.parts.length; i++) {
        if (!alive() || cur !== tk || busy) return;
        spans.forEach((s, k) => s.classList.toggle('lit', k === i));
        await Voice.speak([pt(cur.hint.parts[i], 0.8)]); await wait(250);
      }
      spans.forEach(s => s.classList.remove('lit'));
    }
    function progress() { bar.style.width = Math.round(100 * done / (done + queue.length + (cur ? 1 : 0))) + '%'; }

    function next() {
      if (!alive()) return;
      if (!queue.length) { cur = null; return finish(); }
      cur = queue.shift(); curErr = false; busy = false;
      hintBtn.hidden = !cur.hint; progress();
      ({ choose: rChoose, build: rBuild, intro: rIntro, feed: rFeed })[cur.type]();
      Voice.speak(cur.say);
    }
    function miss() { errors++; combo = 0; Sfx.no(); if (!curErr) { curErr = true; if (!cur.retry) queue.push(Object.assign({}, cur, { retry: true })); } }
    async function hit(extra) {
      busy = true; done++; combo++; Sfx.ok(); progress();
      const seq = (cur.after || []).concat(extra || []);
      if (combo > 0 && combo % 4 === 0) seq.push(w === 'eng' ? { t: PRAISE_EN[rnd(PRAISE_EN.length)], l: 'en' } : pt(PRAISE[rnd(PRAISE.length)]));
      await Voice.speak(seq); await wait(350);
      next();
    }

    function rChoose() {
      const cols = cur.cols || (cur.opts.length === 4 ? 2 : cur.opts.length);
      stage.innerHTML = `<div class="show">${showHTML(cur.show, cur)}</div><div class="opts c${cols} n${cur.opts.length}">${cur.opts.map(optHTML).join('')}</div>`;
      on('.opt', el => {
        if (busy || el.disabled) return;
        const o = cur.opts[+el.dataset.i];
        if (o.ok) { el.classList.add('yes'); stage.querySelectorAll('.bigword span').forEach(s => s.classList.add('lit')); hit(); }
        else { el.classList.add('no'); el.disabled = true; miss(); if (o.say) Voice.speak(o.say); }
      }, stage);
    }
    function rBuild() {
      let pos = 0;
      stage.innerHTML = `<div class="show"><button class="bigem" data-act="rep">${cur.emoji}</button>
        <div class="slots wd">${cur.parts.map(() => '<span class="slot"></span>').join('')}</div></div>
        <div class="opts pieces">${cur.pool.map((p, i) => `<button class="opt k-word" data-i="${i}" data-p="${p}"><span class="tx wd">${p}</span></button>`).join('')}</div>`;
      const slots = stage.querySelectorAll('.slot');
      // marca qual peça é a próxima (só no modo de teste automático)
      const mark = () => {
        if (!FAST) return;
        let marked = false;
        stage.querySelectorAll('.opt').forEach(b => { delete b.dataset.ok; if (!marked && !b.disabled && b.dataset.p === cur.parts[pos]) { b.dataset.ok = '1'; marked = true; } });
      };
      on('.opt', el => {
        if (busy || el.disabled) return;
        const p = el.dataset.p;
        if (p === cur.parts[pos]) {
          el.disabled = true; el.classList.add('used'); slots[pos].textContent = p; slots[pos].classList.add('full'); pos++;
          mark();
          if (pos === cur.parts.length) hit(); else { Sfx.tap(); Voice.speak([pt(LES.saySyl(p))]); }
        } else { el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake'); miss(); Voice.speak([pt(LES.saySyl(p))]); }
      }, stage);
      mark();
    }
    function rIntro() {
      const vis = cur.swatch ? `<div class="sw bigsw" style="background:${cur.swatch}"></div>` : (cur.emoji ? `<div class="bigem">${cur.emoji}</div>` : '');
      stage.innerHTML = `<div class="show intro">${cur.big ? `<div class="bigletter" style="--len:${Math.max(3, cur.big.length)}">${cur.big}</div>` : ''}${vis}
        <div class="taps">${(cur.taps || []).map((t, i) => `<button class="chip ${t.word ? 'wd' : ''}" data-t="${i}">${t.label}</button>`).join('')}</div></div>
        <div class="opts"><button class="opt nextbtn" data-ok="1" aria-label="Continuar">➡️</button></div>`;
      on('.chip', el => { Sfx.tap(); Voice.speak(cur.taps[+el.dataset.t].say); }, stage);
      on('.nextbtn', () => { if (busy) return; busy = true; done++; Sfx.tap(); next(); }, stage);
    }
    function rFeed() {
      let c = 0; const total = Math.min(cur.n + 3, 12);
      stage.innerHTML = `<div class="show feed"><div class="who">${cur.who}<span class="want num">${cur.n}</span></div><div class="cnt num">0</div></div>
        <div class="tray">${Array.from({ length: total }, () => `<button class="food">${cur.e}</button>`).join('')}</div>
        <div class="opts"><button class="opt okbtn" aria-label="Pronto">✅</button></div>`;
      const cnt = stage.querySelector('.cnt');
      on('.food', el => { if (busy || el.disabled) return; el.disabled = true; el.classList.add('eaten'); c++; cnt.textContent = c; Sfx.tap(); Voice.speak([pt(c)]); }, stage);
      on('.okbtn', el => {
        if (busy) return;
        if (c === cur.n) { el.classList.add('yes'); hit(); }
        else {
          miss(); Voice.speak([pt(`Você deu ${c}. Ele quer ${cur.n}. Vamos tentar de novo!`)]);
          c = 0; cnt.textContent = 0; stage.querySelectorAll('.food').forEach(f => { f.disabled = false; f.classList.remove('eaten'); });
        }
      }, stage);
    }

    function finish() {
      app.removeEventListener('click', onAct);
      const stars = errors <= 1 ? 3 : errors <= 3 ? 2 : 1;
      const firstTime = !starsOf(L.id);
      S.stars[L.id] = Math.max(starsOf(L.id), stars);
      const before = todayN(); S.today.n = before + 1;
      const t = todayStr();
      if (S.streak.last !== t) { const y = new Date(); y.setDate(y.getDate() - 1); S.streak.count = S.streak.last === dstr(y) ? S.streak.count + 1 : 1; S.streak.last = t; }
      const got = [];
      const give = () => { const left = D.STICKERS.filter(x => !S.stickers.includes(x)); if (left.length) { const s = left[rnd(left.length)]; S.stickers.push(s); got.push(s); } };
      if (firstTime || stars === 3) give();
      const chest = before + 1 === GOAL; if (chest) give();
      save();
      end(w, idx, stars, got, chest);
    }
    next();
  }

  /* ---------- fim da lição ---------- */
  function end(w, idx, stars, got, chest) {
    const hasNext = idx + 1 < LES[w].length;
    screen('end w-' + w, `
      <div class="stars">${[1, 2, 3].map(i => `<span class="${i <= stars ? 'on' : ''}" style="animation-delay:${i * 0.25}s">★</span>`).join('')}</div>
      <div class="owl">🦉</div>
      ${got.length ? `<div class="prize">${got.map(s => `<span class="sticker new">${s}</span>`).join('')}</div>` : ''}
      ${chest ? '<div class="chestmsg">🎁 ⭐⭐⭐</div>' : ''}
      <div class="opts c2">
        <button class="opt" data-map aria-label="Mapa">🗺️</button>
        ${hasNext ? '<button class="opt nextbtn" data-next aria-label="Próxima">➡️</button>' : ''}
      </div>`);
    Sfx.win(); confetti();
    const seq = [pt(`Parabéns${hi()}! Você ganhou ${stars} ${stars === 1 ? 'estrela' : 'estrelas'}!`)];
    if (got.length) seq.push(pt(got.length > 1 ? 'E figurinhas novas!' : 'E uma figurinha nova!'));
    if (chest) seq.push(pt('Missão do dia cumprida! Você abriu o baú! Agora pode descansar e voltar amanhã.'));
    Voice.speak(seq);
    on('[data-map]', () => { Sfx.tap(); chest ? home() : map(w); });
    on('[data-next]', () => { Sfx.tap(); play(w, idx + 1); });
  }

  /* ---------- álbum ---------- */
  function album() {
    screen('album', `
      <header class="hud"><button class="ic" data-home aria-label="Voltar">🏠</button><h1>🏆 ${S.stickers.length} / ${D.STICKERS.length}</h1><span></span></header>
      <main class="stickers">${D.STICKERS.map(s => `<span class="sticker ${S.stickers.includes(s) ? '' : 'off'}">${S.stickers.includes(s) ? s : '?'}</span>`).join('')}</main>`);
    Voice.speak([pt(S.stickers.length ? `Você já tem ${S.stickers.length} figurinhas! Cada lição dá uma nova.` : 'Aqui ficam as suas figurinhas. Termine uma lição para ganhar a primeira!')]);
    on('[data-home]', () => { Sfx.tap(); home(); });
  }

  /* ---------- área dos pais ---------- */
  function parents() {
    const vi = Voice.info();
    const prog = Object.entries(W).map(([k, w]) => {
      const i = nextIdx(k), L = LES[k][i];
      return `<li><b>${w.icon} ${w.name}</b>: ${doneCount(k)} de ${LES[k].length} lições · próxima: ${L.label}</li>`;
    }).join('');
    screen('parents', `
      <header class="hud"><button class="ic" data-home aria-label="Voltar">🏠</button><h1>Área do adulto</h1><span></span></header>
      <main class="pbox">
        <section><h2>Progresso</h2><ul>${prog}</ul>
          <p>Sequência: ${S.streak.count} dia(s) · Hoje: ${todayN()} lição(ões) · Figurinhas: ${S.stickers.length}</p></section>
        <section><h2>Ajustes</h2>
          <label>Velocidade da voz <input id="p-rate" type="range" min="0.7" max="1.2" step="0.05" value="${S.rate}"></label>
          <label class="chk"><input id="p-upper" type="checkbox" ${S.upper ? 'checked' : ''}> Palavras em LETRA MAIÚSCULA (desmarque quando ela já ler bem)</label>
          <label class="chk"><input id="p-unlock" type="checkbox" ${S.unlockAll ? 'checked' : ''}> Liberar todas as lições (pular o que ela já sabe)</label>
          <label>Voz em português <select id="p-vpt"><option value="">Automática (a melhor encontrada)</option>${Voice.voices('pt').map(x => `<option ${S.vPt === x.name ? 'selected' : ''}>${x.name.replace(/</g, '&lt;')}</option>`).join('')}</select></label>
          <label>Voz em inglês <select id="p-ven"><option value="">Automática (a melhor encontrada)</option>${Voice.voices('en').map(x => `<option ${S.vEn === x.name ? 'selected' : ''}>${x.name.replace(/</g, '&lt;')}</option>`).join('')}</select></label>
          <p><button class="btn" id="p-test">🔊 Testar vozes</button>
          <small>Português: ${vi.pt || '<b>não encontrada</b>'} · Inglês: ${vi.en || '<b>não encontrada</b>'} · vozes no aparelho: ${vi.all}${vi.any ? '' : ' · <b>este navegador não tem voz</b>'}</small></p>
          <details ${Voice.ok() ? '' : 'open'}><summary><b>Não ouço a voz?</b></summary><ol>
            <li>Abra o app no <b>Chrome</b> (Android) ou no <b>Safari</b> (iPhone/iPad). Dentro de outros apps (Claude, WhatsApp, Instagram) a voz costuma não funcionar.</li>
            <li>Suba o volume de <b>mídia</b>. No iPhone, tire do modo silencioso (chave lateral).</li>
            <li>Android: Configurações → Sistema → Idiomas → <b>Saída de texto para fala</b> → mecanismo <b>Google</b> → instalar dados de voz <b>Português (Brasil)</b> e <b>Inglês (EUA)</b>. Se não tiver, instale "Serviços de fala do Google" na Play Store.</li>
            <li>iPhone/iPad: Ajustes → Acessibilidade → Conteúdo Falado → Vozes → baixe <b>Português (Brasil)</b> e <b>Inglês</b>.</li>
            <li>Volte e toque em "Testar vozes". Se o número de vozes no aparelho for 0, o passo 3 ou 4 resolve.</li>
          </ol></details>
        </section>
        <section><h2>Como usar</h2><ul>
          <li><b>Todo dia, pouco tempo.</b> A missão do dia são ${GOAL} lições (10 a 15 minutos). Constância vale mais que sessão longa.</li>
          <li><b>Ler</b> segue o método fônico: som → sílaba → palavra → frase. 👂 ouvir, 🧩 montar, 📖 ler sozinha. No 📖 a palavra não é falada antes: ela precisa decodificar. A 💡 soletra as sílabas.</li>
          <li><b>Inglês</b> é só de ouvido (sem texto), para não confundir com as letras do português.</li>
          <li>Errar não tem punição: a pergunta volta no fim da lição até acertar.</li>
          <li>O que mais acelera: sentar 5 minutos com ela, pedir para ela ler em voz alta e comemorar junto.</li>
          <li>Abra sempre pelo mesmo endereço e, se puder, use "Adicionar à tela de início": assim o navegador não apaga o progresso.</li></ul></section>
        <section><h2>Guardar o progresso</h2>
          <p>O progresso fica salvo sozinho neste aparelho. Para garantir (ou levar para outro aparelho), copie este código e guarde numa mensagem para você mesmo:</p>
          <textarea id="p-code" readonly rows="3"></textarea>
          <p><button class="btn" id="p-copy">📋 Copiar código</button></p>
          <p>Para recuperar, cole um código aqui (o progresso é somado, nada se perde):</p>
          <textarea id="p-in" rows="3" placeholder="cole o código aqui"></textarea>
          <p><button class="btn" id="p-restore">♻️ Recuperar progresso</button> <small id="p-msg"></small></p></section>
        <section><button class="btn danger" id="p-reset">Apagar todo o progresso</button></section>
      </main>`);
    const $ = id => app.querySelector(id);
    $('#p-rate').oninput = e => { S.rate = +e.target.value; save(); };
    $('#p-upper').onchange = e => { S.upper = e.target.checked; save(); };
    $('#p-unlock').onchange = e => { S.unlockAll = e.target.checked; save(); };
    $('#p-vpt').onchange = e => { S.vPt = e.target.value; save(); Voice.repick(); Voice.speak([pt('Oi! Eu sou a Lila. Má, mê, mi, mô, mu. Macaco.')]); };
    $('#p-ven').onchange = e => { S.vEn = e.target.value; save(); Voice.repick(); Voice.speak([{ t: 'Hello! The cat is happy.', l: 'en' }]); };
    $('#p-code').value = pack(S);
    $('#p-copy').onclick = () => { const t = $('#p-code'); t.select(); const ok = () => { $('#p-copy').textContent = '✅ Copiado'; };
      (navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(t.value).then(ok, () => { try { document.execCommand('copy'); ok(); } catch (e) { } }) : (document.execCommand('copy'), ok())); };
    $('#p-restore').onclick = () => { const o = unpack($('#p-in').value); const m = $('#p-msg');
      if (!o) { m.textContent = 'Código inválido. Confira se copiou ele inteiro.'; return; }
      o.t = Date.now() + 1; delete o.reset; // o código colado vale mais que um 'apagar' anterior
      S = merge(S, o); delete S.reset; save(); m.textContent = `✅ Recuperado: ${Object.keys(S.stars).length} lições com estrela, ${S.stickers.length} figurinhas.`; $('#p-code').value = pack(S); };
    $('#p-test').onclick = () => Voice.speak([pt('Oi! Eu sou a Lila. Má, mê, mi, mô, mu.'), { t: 'Hello! The cat is happy.', l: 'en' }]);
    $('#p-reset').onclick = e => { if (!e.target.dataset.sure) { e.target.dataset.sure = '1'; e.target.textContent = 'Tem certeza? Toque de novo para apagar'; return; } { S = Object.assign({}, DEF, { name: S.name, stars: {}, stickers: [], streak: { last: '', count: 0 }, today: { date: '', n: 0 }, reset: Date.now() }); save(); home(); } };
    on('[data-home]', () => home());
  }

  Store.sync(S, m => { S = m; if (/\bhome\b/.test(app.className)) home(); });
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol) && !FAST) navigator.serviceWorker.register('sw.js').catch(() => {});
  window.ESCOLA_APP = { parents, state: () => S, save: () => save(), pack, unpack, merge };
  start();
})();
