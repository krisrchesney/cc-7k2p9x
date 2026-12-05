"""Check that sw.js saves every file the app loads. Run from the repo root: py -3 tools/check_precache.py"""
import os, re, sys

src = open('sw.js', encoding='utf8').read()
listed = set(re.findall(r"'([^']+\.(?:js|css|html|json|txt|png|wasm|webmanifest))'", src))
SKIP_DIRS = {'.git', 'PLANS', 'tools'}
SKIP_FILES = {'README.md', 'LICENSE', 'serve.py', 'robots.txt', 'sw.js', 'icon-maskable-512.png', '.gitignore', '.nojekyll'}
need = set()
for root, dirs, files in os.walk('.'):
    dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
    for f in files:
        p = os.path.relpath(os.path.join(root, f), '.').replace(os.sep, '/')
        if f in SKIP_FILES or f.endswith(('.md', '.py')):
            continue
        need.add(p)
missing = sorted(need - listed)
extra = sorted(listed - need)
print('files not saved for offline use:', missing or 'none')
print('listed but not found:', extra or 'none')
sys.exit(1 if missing or extra else 0)
