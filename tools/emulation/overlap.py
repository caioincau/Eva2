import sys, os, re
d = sys.argv[1]
hits = {}
for fn in sorted(os.listdir(d)):
    if not fn.endswith('.txt'): continue
    ev = {2: False, 3: False}; faces = set()
    for i, raw in enumerate(open(os.path.join(d, fn), encoding='utf-8', errors='replace'), 1):
        l = raw.strip()
        if l.startswith(';'): continue
        m = re.match(r'event([23])\.(open|close)\b', l)
        if m: ev[int(m.group(1))] = m.group(2) == 'open'
        m = re.match(r'face\.open\s+(\d)', l)
        if m: faces.add(m.group(1))
        m = re.match(r'face\.close\s+(\d)', l)
        if m: faces.discard(m.group(1))
        if l.startswith('face.close.all'): faces.clear()
        if (ev[2] or ev[3]) and faces and re.match(r'(face\.open|event[23]\.open)', l):
            hits.setdefault(fn, []).append((i, l, sorted(faces), [k for k in ev if ev[k]]))
for fn, h in hits.items():
    print(fn, len(h), h[:3])
