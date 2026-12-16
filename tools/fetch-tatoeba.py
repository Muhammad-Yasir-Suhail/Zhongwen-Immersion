# Downloads Tatoeba Japanese + English sentences and jpn-eng links (CC BY 2.0 FR) into tools/raw/tatoeba/.
# Run: python tools/fetch-tatoeba.py
import bz2, os, urllib.request

base = 'https://downloads.tatoeba.org/exports/per_language/'
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'raw', 'tatoeba')
os.makedirs(out, exist_ok=True)
for path in ['jpn/jpn_sentences.tsv.bz2', 'eng/eng_sentences.tsv.bz2', 'jpn/jpn-eng_links.tsv.bz2']:
    dest = os.path.join(out, os.path.basename(path)[:-4])
    if os.path.exists(dest):
        print('have', dest); continue
    print('downloading', path)
    req = urllib.request.Request(base + path, headers={'User-Agent': 'jp-immersion-builder'})
    with urllib.request.urlopen(req) as r:
        data = bz2.decompress(r.read())
    with open(dest, 'wb') as f:
        f.write(data)
print('done')
