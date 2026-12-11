# Replays the English scripts' text through the engine's layout rules (0x412e50, 0x4133e0, 0x4132c0, 0x4131f0).
import sys, os, importlib.util, collections
spec = importlib.util.spec_from_file_location('tok', sys.argv[1]); tok = importlib.util.module_from_spec(spec); spec.loader.exec_module(tok)
d = sys.argv[2]
KIN = ['、'.encode('cp932'), '。'.encode('cp932'), '」'.encode('cp932')]
COLS, ROWS = 41, 4
def lead(b): return 0x81 <= b <= 0x9f or 0xe0 <= b <= 0xfc
class Win:
    def __init__(s): s.clear()
    def clear(s): s.row = 0; s.col = 0; s.pend = 0; s.skip = 1; s.prev = b''
    def nl(s, st):
        if s.row + 1 < ROWS: s.row += 1
        else: st['scroll'] += 1
        s.col = 0
    def cell(s, kind, ch, st, where):
        if kind == 'c': s.clear(); return
        if kind == 'n':
            if not s.pend: s.pend = 1
            else: s.nl(st)
            return
        w = len(ch)
        prevch = s.prev; s.prev = ch
        if s.pend: s.pend = 0; s.nl(st)
        elif s.skip: s.skip = 0
        elif s.col + w > COLS:
            if w == 2 and s.col + 2 < COLS + 2 and ch in KIN: st['hang'] += 1
            else:
                s.nl(st); st['wrap'] += 1; st['wrapat'].append(where)
                if len(prevch) == 1 and len(ch) == 1 and (prevch.isalnum() or prevch in b"'-") and (ch.isalnum() or ch in b"'-"): st['midword'] += 1; st['midat'].append((prevch + ch).decode('cp932', 'replace') + '  ' + where)
        s.col += w
def cells(b):
    out = []; i = 0
    while i < len(b):
        c = b[i]
        if lead(c): out.append(('ch', b[i:i+2])); i += 2; continue
        if c == 0x40:
            nx = b[i+1:i+2]; i += 2
            if nx == b'c': out.append(('c', b''))
            elif nx == b'n': out.append(('n', b''))
            else: out.append(('drop', nx))
            continue
        out.append(('ch', b[i:i+1])); i += 1
    return out
st = collections.Counter(); st['wrapat'] = []; st['midat'] = []; tokkinds = collections.Counter(); maxcells = (0, '')
sel = collections.Counter(); selmax = (0, ''); selbytes = (0, ''); oddprint = []; drops = []
for f in sorted(os.listdir(d)):
    w = Win()
    for ln in open(os.path.join(d, f), encoding='utf-8'):
        raw = ln.rstrip('\r\n').encode('cp932', errors='replace')
        t, _ = tok.tokenize(raw)
        if not t: continue
        cmd = t[0][0]
        if cmd in (b'text.open', b'text.clear'): w.clear(); continue
        if cmd == b'print':
            text = b''
            for v, k in t[1:]:
                tokkinds[k] += 1
                if k == 2: text += v
                elif k == 1: text += b'1'
                else: text += b'1 '; oddprint.append((f, ln.strip()))
            cs = cells(text)
            if len(cs) > maxcells[0]: maxcells = (len(cs), f + ': ' + ln.strip()[:70])
            for kind, ch in cs:
                if kind == 'drop': drops.append((f, ch, ln.strip()[:60])); continue
                w.cell(kind, ch, st, f + ': ' + ln.strip()[:60])
        if cmd in (b'select', b'select.ic'):
            items = t[1:]
            kinds = collections.Counter(k for _, k in items); sel[str(dict(kinds))] += 1
            if len(items) > selmax[0]: selmax = (len(items), f + ': ' + ln.strip()[:80])
            for v, k in items:
                if len(v) > selbytes[0]: selbytes = (len(v), f + ': ' + v.decode('cp932'))
print('wraps', st['wrap'], 'scrolls', st['scroll'], 'hangs', st['hang'])
print('mid-word', st['midword']); [print('  ', x) for x in st['midat'][:8]]
print('first wraps:'); [print('  ', x) for x in st['wrapat'][:12]]
print('print token kinds', dict(tokkinds), 'expr prints', oddprint[:5])
print('most cells in one print', maxcells)
print('dropped @x', drops[:5], len(drops))
print('select token kinds', dict(sel)); print('most items', selmax); print('longest item bytes', selbytes)
