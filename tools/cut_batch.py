"""Corta um áudio em lote (frases separadas por linha em branco) em um arquivo por frase.

Uso: python tools/cut_batch.py LOTE.mp3 LOTE.json SAIDA_DIR
  LOTE.json: lista de {"k": chave, "t": frase} na ordem em que foram faladas.
Imprime JSON {"ok": [...], "bad": [...]} com a verificação de cada trecho.

Como: o Whisper marca o tempo de cada palavra; alinhamos as palavras reconhecidas com o texto
esperado e cortamos no silêncio mais próximo da fronteira entre frases. Depois cada trecho é
transcrito de novo e comparado com a frase esperada.
"""
import json, re, subprocess, sys, unicodedata, hashlib, os
from difflib import SequenceMatcher
from faster_whisper import WhisperModel
import numpy as np

def load(path):  # decodifica com ffmpeg (evita incompatibilidade de versão do PyAV)
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-f', 's16le', '-ac', '1', '-ar', '16000', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.int16).astype(np.float32) / 32768.0

src, spec, out = sys.argv[1], sys.argv[2], sys.argv[3]
os.makedirs(out, exist_ok=True)
items = json.load(open(spec))

def norm(w):
    w = unicodedata.normalize('NFD', w.lower())
    w = ''.join(c for c in w if unicodedata.category(c) != 'Mn')
    return re.sub(r'[^a-z0-9]', '', w)

NUM = {'1': 'um', '2': 'dois', '3': 'tres'}
def toks(t):
    return [NUM.get(x, x) for x in (norm(w) for w in t.split()) if x]

model = WhisperModel(os.environ.get('WHISPER', 'small'), device='cpu', compute_type='int8')
cache = src + '.words.json'  # a transcrição do lote inteiro é lenta: guarda para reusar
if os.path.exists(cache):
    rec = [tuple(x) for x in json.load(open(cache))]
else:
    segs, _ = model.transcribe(load(src), language='pt', word_timestamps=True, beam_size=5, vad_filter=False,
                               initial_prompt=' '.join(i['t'] for i in items)[:800])
    rec = []
    for s_ in segs:
        for w in s_.words:
            n = norm(w.word)
            if n: rec.append((NUM.get(n, n), w.start, w.end))
    json.dump(rec, open(cache, 'w'))

exp = []  # (token, índice da frase)
for i, it in enumerate(items):
    for tk in toks(it['t']): exp.append((tk, i))

sm = SequenceMatcher(a=[e[0] for e in exp], b=[r[0] for r in rec], autojunk=False)
first = [None] * len(items); last = [None] * len(items)
owner = [None] * len(rec)  # a que frase pertence cada palavra reconhecida
for a, b, n in sm.get_matching_blocks():
    for k in range(n):
        i = exp[a + k][1]; _, st, en = rec[b + k]; owner[b + k] = i
        if first[i] is None or st < first[i]: first[i] = st
        if last[i] is None or en > last[i]: last[i] = en

dur = float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', src]).decode())
# silêncios
sd = subprocess.run(['ffmpeg', '-hide_banner', '-i', src, '-af', 'silencedetect=noise=-38dB:d=0.06', '-f', 'null', '-'], capture_output=True, text=True).stderr
starts = [float(x) for x in re.findall(r'silence_start: ([\d.]+)', sd)]
ends = [float(x) for x in re.findall(r'silence_end: ([\d.]+)', sd)]
sil = list(zip(starts, ends + [dur] * (len(starts) - len(ends))))

pcm = load(src); HOP = 160  # 10 ms
env = np.sqrt(np.convolve(pcm ** 2, np.ones(480) / 480, mode='same')[::HOP] + 1e-12)  # RMS em janelas de 30 ms
def quiet(lo, hi, g):
    i0, i1 = int(lo * 100), max(int(lo * 100) + 1, int(hi * 100))
    seg = env[i0:i1]
    if not len(seg): return g
    db = 20 * np.log10(seg)
    pen = np.abs(np.arange(i0, i0 + len(seg)) / 100 - g) * 4  # leve preferência pelo meio
    return (i0 + int(np.argmin(db + pen))) / 100

# trechos de silêncio (abaixo do pico - 30 dB): a pausa mais longa perto do palpite é a fronteira
qdb = 20 * np.log10(env); qpk = np.percentile(qdb, 95); qq = qdb < qpk - 30; qruns = []; _i = 0
while _i < len(qq):
    if qq[_i]:
        _j = _i
        while _j < len(qq) and qq[_j]: _j += 1
        qruns.append((_i / 100, _j / 100)); _i = _j
    else: _i += 1
def longest(g, floor, win=0.6):
    best = None
    for a_, b_ in qruns:
        m = (a_ + b_) / 2
        if m <= floor or abs(m - g) > win or b_ - a_ < 0.04: continue
        sc = (b_ - a_) - 0.3 * abs(m - g)
        if best is None or sc > best[0]: best = (sc, m)
    return best[1] if best else None
def pause_at(t):
    for a_, b_ in qruns:
        if a_ - 0.01 <= t <= b_ + 0.01: return b_ - a_
    return 0.0

# fronteira entre frase i e i+1
def guess(i):
    a = last[i]; b = first[i + 1]
    if a is not None and b is not None: return (a + b) / 2, a, b
    return None, a, b

cuts = [0.0]
for i in range(len(items) - 1):
    g, a, b = guess(i)
    if g is None:
        # interpola pelo tamanho do texto entre vizinhos conhecidos
        prev = cuts[-1]
        j = i + 1
        while j < len(items) and first[j] is None: j += 1
        nxt = first[j] if j < len(items) else dur
        span = sum(len(items[k]['t']) for k in range(i + 1 - (i + 1 - len(cuts)) , j)) or 1
        g = prev + (nxt - prev) * len(items[i]['t']) / max(1, sum(len(items[k]['t']) for k in range(len(cuts) - 1, j)))
        a = b = None
    # ponto de menor energia entre o fim de uma frase e o começo da próxima
    lo, hi = (min(a, b), max(a, b)) if a is not None and b is not None else (g - 0.25, g + 0.25)
    lo, hi = max(lo - 0.12, cuts[-1] + 0.05), hi + 0.12
    c = longest(g, cuts[-1] + 0.05)
    if c is None: c = quiet(lo, hi, g)
    cuts.append(max(c, cuts[-1] + 0.05))
cuts.append(dur)

res = {'ok': [], 'bad': []}
for i, it in enumerate(items):
    f = hashlib.sha1(it['k'].encode()).hexdigest()[:12] + '.mp3'
    path = os.path.join(out, f)
    s, e = cuts[i], cuts[i + 1]
    # corta, tira silêncio das pontas e normaliza volume
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{s:.3f}', '-to', f'{e:.3f}', '-i', src,
                    '-af', 'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.03,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.08,areverse,loudnorm=I=-16:TP=-1.5,apad=pad_dur=0.05',
                    '-ar', '44100', '-ac', '1', '-b:a', '64k', path], check=True)
    got = ' '.join(sg.text for sg in model.transcribe(load(path), language='pt', beam_size=5, vad_filter=False)[0])
    ratio = SequenceMatcher(a=''.join(toks(it['t'])), b=''.join(toks(got))).ratio()
    # verificação estrutural: as palavras desta frase cabem inteiras no trecho e nenhuma de outra frase entra
    mine = [(st, en) for (tk, st, en), o in zip(rec, owner) if o == i]
    intrude = [str(tk) for (tk, st, en), o in zip(rec, owner) if o is not None and o != i and (st + en) / 2 > s + 0.03 and (st + en) / 2 < e - 0.03]
    whole = bool(mine) and min(st for st, _ in mine) >= s - 0.08 and max(en for _, en in mine) <= e + 0.08
    entry = {'k': it['k'], 't': it['t'], 'file': f, 'got': got.strip(), 'ratio': round(ratio, 2), 'dur': round(e - s, 2),
             'aligned': first[i] is not None, 'whole': bool(whole), 'intrude': intrude}
    # o trecho parece mais com esta frase do que com as vizinhas? (pega corte deslocado)
    nb = max([SequenceMatcher(a=''.join(toks(items[j]['t'])), b=''.join(toks(got))).ratio() for j in (i - 1, i + 1) if 0 <= j < len(items)] or [0])
    pl = min(pause_at(s) if i > 0 else 9, pause_at(e) if i + 1 < len(items) else 9)
    entry['pause'] = round(pl, 2); entry['nb'] = round(nb, 2)
    short = len(''.join(toks(it['t']))) <= 4
    good = ratio >= 0.8 or (ratio >= 0.5 and ratio >= nb) or (pl >= 0.2 and ratio >= nb and (ratio >= 0.3 or short))
    (res['ok'] if good else res['bad']).append(entry)
print(json.dumps(res, ensure_ascii=False))
