"""Emulates test03.exe's line tokenizer (0x4237e0, classes 0x423320) and the
main dispatcher's routing (0x41a560). Reads script files given as arguments.
Usage: python3 -I tok.py en|ru <dir>  -> writes a JSON summary to stdout."""
import sys, os, json, re
from collections import Counter, defaultdict

def cls(b):
    if 0x80 < b < 0xa0 or 0xdf < b < 0xfd: return 0xd
    return {0: 3, 9: 0xc, 0x20: 0xc, 0x21: 10, 0x26: 10, 0x3c: 10, 0x3d: 10, 0x3e: 10, 0x7c: 10,
            0x22: 5, 0x27: 5, 0x25: 0xb, 0x2a: 0xb, 0x2b: 0xb, 0x2d: 0xb, 0x2f: 0xb,
            0x28: 6, 0x29: 7, 0x2c: 1, 0x3b: 4, 0x5b: 8, 0x5d: 9}.get(b, 0)

def lead(b): return 0x81 <= b <= 0x9f or 0xe0 <= b <= 0xfc

def tokenize(line):
    """Returns (tokens, flags). tokens: list of (bytes, type). flags: set of notes."""
    s = line; n = len(s); toks = []; flags = set()
    def skipsep(i):
        while i < n and cls(s[i]) in (1, 0xc): i += 1
        return i
    i = skipsep(0); start = i; prev = -1
    while i < n:
        c = cls(s[i])
        if c in (1, 0xc):
            toks.append([s[start:i], 1]); i = skipsep(i + 1); start = i; prev = c; continue
        if c == 3: break
        if c == 4: break
        if c == 5:
            q = s[i]
            if i > start: toks.append([s[start:i], 1])
            j = i + 1; closed = False
            while j < n:
                if lead(s[j]): j += 2; continue
                if s[j] == q: closed = True; break
                j += 1
            if closed:
                toks.append([s[i + 1:j], 2])
                # the engine resumes two bytes after the closing quote (0x423943), dropping the next byte
                if j + 1 < n and cls(s[j + 1]) not in (1, 0xc):
                    flags.add('dropped-after-quote:' + chr(s[j + 1]) if s[j + 1] < 0x80 else 'dropped-after-quote:0x%02x' % s[j + 1])
                i = skipsep(j + 2); start = i; prev = 5; continue
            flags.add('unterminated-string')
            toks.append([s[i + 1:], 1]); start = i = n; break
        if c == 6:
            if prev != 0xb:
                if i > start: toks.append([s[start:i], 1])
                start = i
            depth = 0; j = i
            while j < n:
                if lead(s[j]): j += 2; continue
                cj = cls(s[j])
                if cj == 6: depth += 1
                elif cj == 7:
                    depth -= 1
                    if depth < 1: j += 1; break
                j += 1
            i = j; prev = 6; continue
        if c == 8:
            depth = 0; j = i
            while j < n:
                if lead(s[j]): j += 2; continue
                cj = cls(s[j])
                if cj == 8: depth += 1
                elif cj == 9:
                    depth -= 1
                    if depth < 1: j += 1; break
                j += 1
            i = j; prev = 8; continue
        if c == 10:
            if i == start and toks:
                last = toks.pop(); start = start - len(last[0]) - 1
                # the engine joins the previous token and the rest with one space
                rest = s[i:].split(b'\0')[0]
                toks.append([last[0] + b' ' + rest, 3]); flags.add('expr-joined')
            else:
                toks.append([s[start:].split(b'\0')[0], 3])
            start = i = n; break
        if c == 0xd: i += 2; prev = c; continue
        i += 1; prev = c
    if i > start and start < n:
        toks.append([s[start:min(i, n)], 1])
    return [(bytes(t), ty) for t, ty in toks if True], flags

EXACT_TOP = ['end', 'stop']
PREFIX_ORDER = ['text.', 'print*', 'event2.', 'event3.', 'bmp.', 'anime.', 'timer.', 'bgfunction*', 'wait*', 'load*',
                'loadMerge*', 'sleep*', 'userwait*', 'select', 'goto*', 'jump*', 'call*', 'return*', 'on.goto*',
                'on.call*', 'if*', 'loop*', 'face', 'album', 'command', 'startpanel', 'systempanel', 'sound', 'voice',
                'se2', 'se', 'music', 'saveload', 'savepoint', 'on.skip*', 'off.skip*', 'random*',
                'memory_check_point*', 'memory_check_dump*']

def route(w):
    if w.startswith(';') or w.startswith('#') or w.startswith('.'): return 'skip'
    if w in EXACT_TOP: return 'end/stop'
    for p in PREFIX_ORDER:
        if p.endswith('*'):
            if w == p[:-1]: return p[:-1]
        elif w.startswith(p):
            return 'family:' + p.rstrip('.')
    return 'bare'

def main():
    lang, d = sys.argv[1], sys.argv[2]
    exe = set(l.split('\t')[0] for l in open(os.path.join(os.path.dirname(__file__), 'exe-commands.txt'))
              if not l.startswith(('PREFIX', 'ARG1')))
    uses = Counter(); argn = defaultdict(Counter); where = defaultdict(set)
    unknown = defaultdict(list); bare = Counter(); bareex = {}; flags = Counter(); flagex = defaultdict(list)
    labels = set()
    files = sorted(f for f in os.listdir(d) if f.endswith('.txt'))
    raw = {}
    for f in files:
        b = open(os.path.join(d, f), 'rb').read()
        if lang == 'en': b = b.decode('utf-8').encode('cp932', errors='replace')  # 'enraw' reads raw bytes
        raw[f] = b.split(b'\n')
        for l in raw[f]:
            t = l.strip(b'\r').lstrip(b' \t')
            if t.startswith(b'#'): labels.add(t[1:].split(b';')[0].strip().lower())
    for f in files:
        for ln, l in enumerate(raw[f], 1):
            l = l.rstrip(b'\r')
            toks, fl = tokenize(l)
            if not toks: continue
            w0 = toks[0][0].decode('latin-1')
            r = route(w0)
            for x in fl:
                flags[x] += 1
                if len(flagex[x]) < 8: flagex[x].append(f'{f}:{ln}: {l.decode("cp1251" if lang=="ru" else "cp932", "replace").strip()[:120]}')
            if r == 'skip': continue
            if toks[0][1] == 3 or r == 'bare':
                kind = 'assign' if toks[0][1] == 3 else ('labelcall' if w0.lower() in labels else 'bare-other')
                if r.startswith('family:') and toks[0][1] == 3:
                    unknown[w0].append(f'{f}:{ln}')
                    continue
                bare[kind] += 1
                if kind != 'assign': bareex.setdefault(w0, f'{f}:{ln}')
                continue
            if r.startswith('family:') and w0 not in exe:
                unknown[w0].append(f'{f}:{ln}'); continue
            uses[w0] += 1; argn[w0][len(toks) - 1] += 1; where[w0].add(f)
    out = {'uses': uses, 'argn': {k: dict(v) for k, v in argn.items()}, 'files': {k: len(v) for k, v in where.items()},
           'unknown': {k: v[:6] + [f'(+{len(v)-6})'] if len(v) > 6 else v for k, v in unknown.items()},
           'bare': bare, 'bareex': bareex, 'flags': flags, 'flagex': flagex}
    json.dump(out, sys.stdout, ensure_ascii=False, indent=1, default=dict)

if __name__ == '__main__':
    main()
