"""Corta um lote gravado com [pause] entre as frases, usando só as pausas (bom para sílabas soltas,
que o Whisper não reconhece bem).

Uso: python tools/cut_pauses.py LOTE.mp3 LOTE.json SAIDA_DIR
Escolhe as N-1 pausas mais longas como fronteiras. Só confia no resultado se houver folga clara entre
a menor pausa escolhida e a maior pausa descartada (senão o lote inteiro vai para "bad").
Cada trecho ainda é transcrito pelo Whisper e o resultado fica no relatório.
"""
import json, os, re, subprocess, sys, hashlib, unicodedata
from difflib import SequenceMatcher
import numpy as np

src, spec, out = sys.argv[1], sys.argv[2], sys.argv[3]
os.makedirs(out, exist_ok=True)
items = json.load(open(spec))
N = len(items)

raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', src, '-f', 's16le', '-ac', '1', '-ar', '16000', '-'], capture_output=True, check=True).stdout
pcm = np.frombuffer(raw, np.int16).astype(np.float32) / 32768.0
env = np.sqrt(np.convolve(pcm ** 2, np.ones(320) / 320, mode='same')[::160] + 1e-12)  # 10 ms
db = 20 * np.log10(env)
peak = np.percentile(db, 95)
quiet = db < peak - 30
runs = []; i = 0
while i < len(quiet):
    if quiet[i]:
        j = i
        while j < len(quiet) and quiet[j]: j += 1
        if i > 0 and j < len(quiet): runs.append((j - i, i, j))  # ignora silêncio do começo e do fim
        i = j
    else: i += 1
runs.sort(reverse=True)
chosen, rest = runs[:N - 1], runs[N - 1:]
margin = (chosen[-1][0] / max(1, rest[0][0])) if rest and chosen else 99
trust = len(chosen) == N - 1 and margin >= 1.3
cuts = [0.0] + sorted((a + b) / 200 for _, a, b in chosen) + [len(db) / 100]

def norm(w):
    w = unicodedata.normalize('NFD', w.lower())
    return re.sub(r'[^a-z0-9]', '', ''.join(c for c in w if unicodedata.category(c) != 'Mn'))

model = None
try:
    from faster_whisper import WhisperModel
    model = WhisperModel(os.environ.get('WHISPER', 'small'), device='cpu', compute_type='int8')
except Exception: pass

res = {'ok': [], 'bad': [], 'margin': round(float(margin), 2), 'pauses': len(runs)}
for k, it in enumerate(items):
    f = hashlib.sha1(it['k'].encode()).hexdigest()[:12] + '.mp3'
    s, e = cuts[k], cuts[k + 1] if k + 1 < len(cuts) else cuts[-1]
    path = os.path.join(out, f)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{s:.3f}', '-to', f'{e:.3f}', '-i', src,
                    '-af', 'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.03,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.08,areverse,loudnorm=I=-16:TP=-1.5,apad=pad_dur=0.05',
                    '-ar', '44100', '-ac', '1', '-b:a', '64k', path], check=True)
    d = float(subprocess.check_output(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path]).decode())
    got = ''
    if model:
        pc = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-f', 's16le', '-ac', '1', '-ar', '16000', '-'], capture_output=True).stdout, np.int16).astype(np.float32) / 32768.0
        got = ' '.join(sg.text for sg in model.transcribe(pc, language='pt', beam_size=5, vad_filter=False)[0]).strip()
    ratio = SequenceMatcher(a=norm(it['t']), b=norm(got)).ratio()
    words = len(it['t'].split())
    plaus = 0.15 <= d <= 0.9 + 0.55 * words
    entry = {'k': it['k'], 't': it['t'], 'file': f, 'got': got, 'ratio': round(ratio, 2), 'dur': round(d, 2)}
    (res['ok'] if trust and plaus else res['bad']).append(entry)
print(json.dumps(res, ensure_ascii=False))
