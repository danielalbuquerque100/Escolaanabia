"""Junta os trechos aprovados dos lotes em audio/pt/ e gera js/audio-index.js.

Uso: python3 tools/build_audio_index.py CLIPS_DIR RES1.json [RES2.json ...]
  RESn.json: saída de tools/cut_batch.py ({"ok": [...], "bad": [...]}). Só entra o que está em "ok".
Mantém os áudios que já estavam no índice e não aparecem nos lotes passados.
"""
import json, os, re, shutil, sys

root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
clips, results = sys.argv[1], sys.argv[2:]
dst = os.path.join(root, 'audio', 'pt')
os.makedirs(dst, exist_ok=True)
idx_path = os.path.join(root, 'js', 'audio-index.js')

index = {}
m = re.search(r'window\.ESCOLA_AUDIO\s*=\s*(\{.*\});', open(idx_path, encoding='utf-8').read(), re.S)
if m: index = json.loads(m.group(1))

added = bad = 0
for r in results:
    res = json.load(open(r, encoding='utf-8'))
    for e in res['ok']:
        shutil.copyfile(os.path.join(clips, e['file']), os.path.join(dst, e['file']))
        index[e['k']] = 'audio/pt/' + e['file']; added += 1
    for e in res['bad']:
        bad += 1
        if e['k'] in index and not os.path.exists(os.path.join(root, index[e['k']])): del index[e['k']]

with open(idx_path, 'w', encoding='utf-8') as f:
    f.write('// Gerado por tools/build_audio_index.py: frase falada → áudio gravado (voz humana sintética de alta qualidade).\n')
    f.write('// O que não está aqui usa a voz do aparelho.\n')
    f.write('window.ESCOLA_AUDIO = ' + json.dumps(dict(sorted(index.items())), ensure_ascii=False, indent=0) + ';\n')
print(json.dumps({'entries': len(index), 'added': added, 'bad': bad}))
