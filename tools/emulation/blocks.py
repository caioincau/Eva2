import os,re,sys
def indent(l):
    n=0
    for ch in l:
        if ch in ' \t' or ord(ch)<0x20: n+=1
        elif ch=='　': n+=2
        else: return n
    return n
def table(L):
    ent=[]; prev=0
    for i,l in enumerate(L):
        if len(l)==0: continue
        k=indent(l)
        if k!=prev: ent.append((k,prev,i)); prev=k
    return ent
def skip(ent,i):
    cur=0
    for k,(n,o,ln) in enumerate(ent):
        if ln>i:
            for n2,o2,ln2 in ent[k:]:
                if n2<=cur: return ln2
            return -1
        cur=n
    return -1
def loopback(ent,i):
    cur=0; idx=None
    for k in range(len(ent)-1,-1,-1):
        n,o,ln=ent[k]
        if ln<i: idx=k; break
        cur=n
    if idx is None: return -1
    for k in range(idx,-1,-1):
        if ent[k][1]<=cur: return ent[k][2]
    return 0
def real(l):
    s=l.split(';')[0]
    return s.strip()!=''
def word(l):
    s=l.split(';')[0].strip()
    return s.split()[0] if s else ''
if __name__=='__main__':
    d=sys.argv[1]; nif=0; nloop=0
    for f in sorted(os.listdir(d)):
        b=open(os.path.join(d,f),'rb').read()
        try: raw=b.decode('utf-8')
        except UnicodeDecodeError: raw=b.decode('latin-1')
        L=raw.split('\r')
        L=[l[1:] if l.startswith('\n') else l for l in L]
        ent=table(L)
        for i,l in enumerate(L):
            w=word(l)
            if w=='if':
                nif+=1
                ii=indent(l)
                # intended: first later real line with indent<=ii
                want=next((j for j in range(i+1,len(L)) if real(L[j]) and indent(L[j])<=ii),-1)
                got=skip(ent,i)
                if got==-1: print('EOFSKIP',f,i+1,'want',want)
                # compare: lines run between got and want? engine resumes at got; fine if no real line in [got,want) region differs
                if got!=want:
                    gap=[j for j in range(min(got,want) if got>=0 else want, max(got,want)) if real(L[j])] if got>=0 else ['EOF']
                    if gap: print('IF',f,i+1,'want',want+1,'got',got+1,'real lines between',[g+1 for g in gap][:6])
            elif w=='loop':
                nloop+=1
                ii=indent(l)
                j=i-1
                while j>=0 and (not real(L[j]) or indent(L[j])>ii): j-=1
                want=next(k for k in range(j+1,i) if real(L[k]))
                got=loopback(ent,i)
                gap=[k for k in range(min(got,want),max(got,want)) if real(L[k])]
                if gap: print('LOOP',f,i+1,'want',want+1,'got',got+1,gap)
    print('checked',nif,'if',nloop,'loop')
