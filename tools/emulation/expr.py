import re,os,sys,random
OPS2=['<=','>=','==','!=','&&','||']
OPS1=['<','>','+','-','*','/','%','(',')','=']
def tok(s):
    s=s.split(';')[0]; out=[]; i=0; cur=''
    while i<len(s):
        two=s[i:i+2]
        if two in OPS2: 
            if cur.strip(): out.append(('v',cur.strip()))
            cur=''; out.append(('o',two)); i+=2; continue
        c=s[i]
        if c in OPS1:
            if cur.strip(): out.append(('v',cur.strip()))
            cur=''; out.append(('o',c)); i+=1; continue
        if c=='[':
            j=s.index(']',i); cur+=s[i:j+1]; i=j+1; continue
        cur+=c; i+=1
    if cur.strip(): out.append(('v',cur.strip()))
    return out
def cdiv(a,b): 
    if b==0: return None
    q=abs(a)//abs(b); return q if (a>=0)==(b>=0) else -q
def cmod(a,b):
    if b==0: raise ZeroDivisionError
    return a-cdiv(a,b)*b
def apply(op,a,b):
    if op=='+': return a+b
    if op=='-': return a-b
    if op=='*': return a*b
    if op=='/': 
        q=cdiv(a,b); return a if q is None else q
    if op=='%': return cmod(a,b)
    if op=='<=': return int(a<=b)
    if op=='>=': return int(a>=b)
    if op=='<': return int(a<b)
    if op=='>': return int(a>b)
    if op=='==': return int(a==b)
    if op=='!=': return int(a!=b)
    if op=='&&': return int(bool(a) and bool(b))
    if op=='||': return int(bool(a) or bool(b))
PREC_C={'*':5,'/':5,'%':5,'+':4,'-':4,'<':3,'<=':3,'>':3,'>=':3,'==':2,'!=':2,'&&':1,'||':0}
PREC_E={'*':1,'/':1,'%':1}
def parse(toks,prec,env):
    pos=[0]
    def atom():
        t=toks[pos[0]]
        if t==('o','('):
            pos[0]+=1; v=expr(-1); pos[0]+=1; return v
        if t==('o','-'):
            pos[0]+=1; return -atom()
        pos[0]+=1; return val(t[1],env)
    def expr(minp):
        lhs=atom()
        while pos[0]<len(toks) and toks[pos[0]][0]=='o' and toks[pos[0]][1] not in '()':
            op=toks[pos[0]][1]; p=prec.get(op,0)
            if p<=minp: break
            pos[0]+=1
            rhs=expr(p)
            lhs=apply(op,lhs,rhs)
        return lhs
    return expr(-1)
def val(name,env):
    if re.match(r'^-?\d+$',name): return int(name)
    return env.setdefault(name,random.choice([0,1,2,3,4,5,10,-1,random.randint(0,40)]))
