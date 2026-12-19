"""Cherche des titres dans l'index PDMX (sous-ensemble no_license_conflict uniquement)."""
import csv, json, re, sys, unicodedata

def norm(s):
    s = unicodedata.normalize('NFKD', s or '').encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9]+', ' ', s).strip()

csv.field_size_limit(10**9)
path, queries_file = sys.argv[1], sys.argv[2]
queries = json.load(open(queries_file))  # {id: [motifs...]} ; un motif commençant par « - » exclut
def rx(p): return re.compile(r'\b' + norm(p).replace(' ', r'\s+') + r'\b')
pats = {k: [rx(p) for p in v if not p.startswith('-')] for k, v in queries.items()}
excl = {k: [rx(p[1:]) for p in v if p.startswith('-')] for k, v in queries.items()}
hits = {k: [] for k in queries}
with open(path, newline='') as f:
    for row in csv.DictReader(f):
        if row['subset:no_license_conflict'] != 'True':
            continue
        t = norm(row['title'] + ' ' + row['song_name'])
        for k, ps in pats.items():
            if any(p.search(t) for p in ps) and not any(p.search(t) for p in excl[k]):
                hits[k].append({
                    'mxl': row['mxl'], 'title': row['title'], 'license': row['license'],
                    'license_url': row['license_url'], 'tracks': row['n_tracks'], 'notes': row['n_notes'],
                    'bars': row['song_length.bars'], 'rating': row['rating'], 'n_ratings': row['n_ratings'],
                    'complexity': row['complexity'], 'metadata': row['metadata'],
                })
json.dump(hits, sys.stdout, ensure_ascii=False, indent=1)
