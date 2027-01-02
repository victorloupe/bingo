import numpy as np, cv2, random, subprocess, math, sys, os
from PIL import Image, ImageDraw, ImageFont
from functools import lru_cache
cv2.setNumThreads(1)
BAD=('Math','Symbol','Emoji','Icon','Dingbat','Noto Color','Cursor','Awesome','Fallback','Chorus','D05','Z003','Standard Symbols','Braille')
def fonts():
    out=subprocess.check_output(['fc-list','--format','%{file}|%{family}|%{style}\n'],text=True).split('\n')
    fs=[]
    for l in sorted(out):
        p=l.split('|')
        if len(p)<3 or not p[0].lower().endswith(('.ttf','.otf')): continue
        if any(b.lower() in (p[1]+p[0]).lower() for b in BAD): continue
        try:
            f=ImageFont.truetype(p[0],40)
            a=[f.getbbox(str(i)) for i in range(10)]
            m=[bytes(f.getmask(str(i))) for i in range(10)]
            if len(set(m))<10 or min(b[3]-b[1] for b in a)<14: continue
        except Exception: continue
        fs.append(p[0])
    return sorted(set(fs))
FONTS=fonts()
SERIF=[f for f in FONTS if any(k in f.lower() for k in('pagella','serif','tinos','garamond','caladea','bonum','schola','termes','p052','times','roman'))]
@lru_cache(3000)
def font(p,s): return ImageFont.truetype(p,s)
R=random
def blob(w,h,cells,lo,hi):
    n=np.random.uniform(lo,hi,(max(2,cells),max(2,cells),3 if R.random()<.7 else 1)).astype(np.float32)
    n=cv2.resize(n,(w,h),interpolation=R.choice([cv2.INTER_CUBIC,cv2.INTER_LINEAR,cv2.INTER_NEAREST]))
    return n if n.ndim==3 else np.repeat(n[...,None],3,2)
def bg(W,H):
    b=blob(W,H,R.randint(2,7),10,245)
    if R.random()<.5: b=b*.6+blob(W,H,R.randint(8,60),10,245)*.4
    if R.random()<.3: b+=np.random.normal(0,20,(H//4+1,W//4+1,1)).repeat(4,0).repeat(4,1)[:H,:W]
    b=np.clip(b,0,255).astype(np.uint8).copy()
    for _ in range(R.randint(0,6)):
        cv2.line(b,(R.randint(0,W),R.randint(0,H)),(R.randint(0,W),R.randint(0,H)),tuple(R.randint(0,255) for _ in range(3)),R.randint(1,60))
    return b
def poly(pts,d,col,w):
    pts=[tuple(map(float,p)) for p in pts]
    d.line(pts,fill=col,width=int(w),joint='curve')
    for p in (pts[0],pts[-1]): d.ellipse([p[0]-w/2,p[1]-w/2,p[0]+w/2,p[1]+w/2],fill=col)
def mark(d,kind,x,y,cw,ch,col,w):
    j=lambda s:R.gauss(0,s)
    if kind=='x':
        sx=R.uniform(.28,.56)*cw; sy=R.uniform(.28,.56)*ch; ox=j(.06*cw);oy=j(.06*ch)
        for s in(1,-1):
            a=(x+ox-sx+j(.05*cw),y+oy-s*sy+j(.05*ch));b=(x+ox+sx+j(.07*cw),y+oy+s*sy+j(.07*ch))
            m=((a[0]+b[0])/2+j(.03*cw),(a[1]+b[1])/2+j(.03*ch)); poly([a,m,b],d,col,w)
    elif kind=='slash':
        s=R.choice([1,-1]);sx=R.uniform(.25,.5)*cw;sy=R.uniform(.25,.5)*ch
        poly([(x-sx,y-s*sy),(x+j(.04*cw),y+j(.04*ch)),(x+sx,y+s*sy)],d,col,w)
    elif kind=='circle':
        rx=R.uniform(.3,.52)*cw;ry=R.uniform(.3,.52)*ch;a0=R.uniform(0,6.3);n=R.uniform(.9,2.1);ox=j(.05*cw);oy=j(.05*ch)
        pts=[(x+ox+rx*(1+.06*math.sin(2.3*t))*math.cos(a0+t)+j(.01*cw),y+oy+ry*(1+.06*math.cos(1.7*t))*math.sin(a0+t)) for t in np.arange(0,6.3*n,.25)]
        poly(pts,d,col,w)
    elif kind=='check':
        poly([(x-.3*cw,y+j(.05*ch)),(x-.08*cw,y+.3*ch),(x+.4*cw,y-.35*ch)],d,col,w)
    elif kind=='scribble':
        n=R.randint(4,8);rx=R.uniform(.2,.4)*cw;ry=R.uniform(.2,.4)*ch
        poly([(x+(rx if i%2 else -rx)+j(.05*cw),y-ry+2*ry*i/n+j(.03*ch)) for i in range(n+1)],d,col,w)
    elif kind=='dot':
        r=R.uniform(.08,.3)*min(cw,ch);ox=j(.12*cw);oy=j(.12*ch);d.ellipse([x+ox-r,y+oy-r,x+ox+r,y+oy+r],fill=col)
def card():
    """desenha a cartela plana; devolve imagem, mapa de ids das células e números"""
    cw=R.randint(84,104);ch=int(cw*R.uniform(.72,1.15));gap=R.choice([0,0,3,5,7,9]);px=cw+gap;py=ch+gap
    ml,mr=R.randint(6,60),R.randint(6,60);mt=R.randint(20,150);mb=R.randint(6,140)
    W=ml+mr+5*px;H=mt+mb+5*py
    paper=np.array([R.randint(165,255)]*3)+np.array([R.randint(-22,6) for _ in range(3)]);paper=np.clip(paper,90,255)
    if R.random()<.15: paper=np.array([R.randint(140,255) for _ in range(3)])
    im=Image.new('RGB',(W,H),tuple(int(v) for v in paper));d=ImageDraw.Draw(im)
    ink=tuple(R.randint(5,70) for _ in range(3)) if R.random()<.85 else tuple(R.choice([R.randint(0,60),R.randint(60,170)]) for _ in range(3))
    F=R.choice(SERIF) if R.random()<.6 and SERIF else R.choice(FONTS)
    HF=R.choice(FONTS)
    lw=R.choice([1,1,2,2,3,4]);rad=R.choice([0,0,6,10,14])
    def text(s,f,x,y,mw,mh,fill):
        size=int(mh/.72);ft=font(f,max(8,size))
        b=d.textbbox((0,0),s,font=ft)
        if b[2]-b[0]>mw: ft=font(f,max(8,int(size*mw/(b[2]-b[0]))));b=d.textbbox((0,0),s,font=ft)
        d.text((x-(b[0]+b[2])/2,y-(b[1]+b[3])/2),s,font=ft,fill=fill)
    if mt>45:
        hb=R.random()<.3
        for i,l in enumerate('BINGO'):
            x=ml+i*px+cw/2
            if hb: d.rectangle([ml+i*px,mt-44,ml+i*px+cw,mt-4],fill=tuple(R.randint(0,200) for _ in range(3)))
            text(l,HF,x,mt-24,cw*.8,R.randint(20,36),(255,255,255) if hb else ink)
    nums=[]
    for c in range(5): nums.append(R.sample(range(1+15*c,16+15*c),5))
    if R.random()<.5: nums=[sorted(n) for n in nums]
    nh=ch*R.uniform(.36,.68)
    lab=np.zeros((H,W),np.uint8);grid=np.zeros((5,5),int)
    for r in range(5):
        for c in range(5):
            x0=ml+c*px;y0=mt+r*py;x=x0+cw/2;y=y0+ch/2
            free=r==2 and c==2
            if not(free and R.random()<.5) : 
                if rad: d.rounded_rectangle([x0,y0,x0+cw,y0+ch],rad,outline=ink,width=lw)
                else: d.rectangle([x0,y0,x0+cw,y0+ch],outline=ink,width=lw)
            if free:
                k=R.random()
                if k<.6: text(R.choice(['FREE','LIVRE','BINGO','75']),HF,x,y+R.randint(-15,10),cw*.85,ch*.25,ink)
                if k>.4:
                    for _ in range(R.randint(3,14)): d.line([x+R.uniform(-.4,.4)*cw,y+R.uniform(-.4,.4)*ch,x+R.uniform(-.4,.4)*cw,y+R.uniform(-.4,.4)*ch],fill=ink,width=R.randint(1,3))
            else:
                n=nums[c][r];grid[r][c]=n;s=str(n)
                if R.random()<.03 and n<10: s='0'+s
                text(s,F,x+R.gauss(0,1.5),y+R.gauss(0,1.5),cw*.84,nh,ink)
            cv2.circle(lab,(int(x),int(y)),8,int(1+r*5+c),-1)
    if mb>35:
        for _ in range(R.randint(0,3)): text(R.choice(['Série','857','1203','PRÊMIO','Nº 42']),F,R.uniform(.2,.8)*W,H-mb/2,120,R.randint(12,24),ink)
    # marcas
    style=R.choices(['none','x','circle','slash','check','scribble','dot','mix'],[1,4,4,1.2,.5,.8,.8,1.5])[0]
    if style!='none':
        hi=R.random()<(.3 if style=='x' else .5);w=R.uniform(2,10) if not hi else R.uniform(8,26)
        base=tuple(R.randint(0,45) for _ in range(3)) if R.random()<.6 else R.choice([(R.randint(0,70),R.randint(0,90),R.randint(110,220)),(R.randint(130,230),R.randint(0,50),R.randint(0,60)),(20,R.randint(80,150),40)])
        if hi: base=R.choice([(250,R.randint(140,190),30),(250,240,40),(90,240,90),(250,110,190),(70,190,250),(250,120,40)])
        L=Image.new('RGB',(W,H),(255,255,255)) if hi else None;dd=ImageDraw.Draw(L) if hi else d
        p=R.choice([.3,.6,.85,1])
        for r in range(5):
            for c in range(5):
                if R.random()<p and (r,c)!=(2,2):
                    k=style if style!='mix' else R.choice(['x','circle','slash','scribble','dot'])
                    mark(dd,k,ml+c*px+cw/2,mt+r*py+ch/2,cw,ch,base,w*R.uniform(.85,1.15))
        if R.random()<.3:
            for _ in range(R.randint(1,10)): mark(dd,'dot',R.uniform(0,W),R.choice([R.uniform(0,mt),H-R.uniform(0,mb)]),40,40,base,w)
        if hi: im=Image.fromarray((np.asarray(im).astype(np.float32)*np.asarray(L).astype(np.float32)/255).astype(np.uint8))
    return np.asarray(im).copy(),lab,grid
def scene(S=640):
    im,lab,grid=card();H,W=im.shape[:2]
    out=bg(S,S)
    def warp(im,lab,strong):
        H,W=im.shape[:2];sc=S*(R.uniform(.55,1.0) if R.random()<.8 else R.uniform(.4,1.1))/max(H,W)
        a=math.radians(R.gauss(0,7) if R.random()<.85 else R.uniform(-28,28))
        if strong: a+=R.uniform(-1,1)
        q=np.array([[-W/2,-H/2],[W/2,-H/2],[W/2,H/2],[-W/2,H/2]])*sc
        q=q+np.random.uniform(-.06,.06,(4,2))*max(H,W)*sc
        q=q@np.array([[math.cos(a),math.sin(a)],[-math.sin(a),math.cos(a)]])
        span=q.max(0)-q.min(0);free=np.maximum(S-span,0)
        ctr=S/2+np.random.uniform(-.5,.5,2)*(free+ (S*.5 if strong else S*.0))
        q=(q-(q.max(0)+q.min(0))/2+ctr).astype(np.float32)
        M=cv2.getPerspectiveTransform(np.array([[0,0],[W,0],[W,H],[0,H]],np.float32),q)
        yy,xx=np.mgrid[0:S,0:S].astype(np.float32)
        amp=R.choice([0,0,1,2,4,6])
        if amp:
            n=cv2.resize(np.random.uniform(-amp,amp,(R.randint(3,7),R.randint(3,7),2)).astype(np.float32),(S,S),interpolation=cv2.INTER_CUBIC);xx+=n[...,0];yy+=n[...,1]
        Mi=np.linalg.inv(M);D=Mi[2,0]*xx+Mi[2,1]*yy+Mi[2,2]
        mx=((Mi[0,0]*xx+Mi[0,1]*yy+Mi[0,2])/D).astype(np.float32);my=((Mi[1,0]*xx+Mi[1,1]*yy+Mi[1,2])/D).astype(np.float32)
        src=im
        if sc<.8: src=cv2.GaussianBlur(im,(0,0),.45/sc)
        w=cv2.remap(src,mx,my,cv2.INTER_LINEAR);m=((mx>0)&(mx<W-1)&(my>0)&(my<H-1))
        l=cv2.remap(lab,mx,my,cv2.INTER_NEAREST)*m if lab is not None else None
        return w,m,l
    if R.random()<.25:
        i2,_,_=card();w,m,_=warp(i2,None,True);out[m]=w[m]
    w,m,l=warp(im,lab,False);out[m]=w[m]
    if R.random()<.35: # dedo
        col=(R.randint(120,240),R.randint(80,180),R.randint(60,150));ys,xs=np.nonzero(m);y=R.choice(ys);e=R.choice([xs.min()-15,xs.max()+15])
        cv2.ellipse(out,(int(e),int(y)),(R.randint(30,55),R.randint(25,45)),R.randint(-20,20),0,360,col,-1)
    f=out.astype(np.float32)
    # luz e sombras
    f*=blob(S,S,R.randint(2,4),.6,1.15) if R.random()<.7 else 1
    for _ in range(R.choice([0,0,1,2,5])):
        sh=np.ones((S,S),np.float32);p=np.random.uniform(-100,S+100,(R.randint(3,5),2)).astype(np.int32);cv2.fillPoly(sh,[p],R.uniform(.5,.9));sh=cv2.GaussianBlur(sh,(0,0),R.uniform(1,15));f*=sh[...,None]
    if R.random()<.3:
        for _ in range(R.randint(1,8)):
            sh=np.ones((S,S),np.float32);cv2.line(sh,tuple(np.random.randint(0,S,2).tolist()),tuple(np.random.randint(0,S,2).tolist()),R.choice([.75,1.2]),R.randint(1,8));f*=cv2.GaussianBlur(sh,(0,0),R.uniform(1,4))[...,None]
    f=(f-128)*R.uniform(.6,1.15)+128+R.uniform(-45,25)
    s=R.choice([0,0,.6,.9,1.3,1.8])
    if s: f=cv2.GaussianBlur(f,(0,0),s)
    f+=np.random.normal(0,R.choice([1,3,7]),f.shape)
    f=np.clip(f,0,255).astype(np.uint8)
    C=np.full((5,5,2),np.nan,np.float32)
    for i in range(25):
        ys,xs=np.nonzero(l==i+1)
        if len(ys)>3: C[i//5,i%5]=(xs.mean(),ys.mean())
    return f,C,grid
def gray(f): return f.max(2).astype(np.float32)   # canal mais claro: caneta colorida some
N=40
def crop(g,C,r,c,jit=0.):
    u=(C[r,min(c+1,4)]-C[r,max(c-1,0)])/(min(c+1,4)-max(c-1,0));v=(C[min(r+1,4),c]-C[max(r-1,0),c])/(min(r+1,4)-max(r-1,0))
    p=C[r,c].copy()
    if jit: p=p+u*R.gauss(0,jit)+v*R.gauss(0,jit);k=R.gauss(1,jit);u=u*k;v=v*R.gauss(1,jit)
    t=(np.arange(N)+.5)/N-.5
    X=p[0]+u[0]*t[None,:]+v[0]*t[:,None];Y=p[1]+u[1]*t[None,:]+v[1]*t[:,None]
    step=max(np.hypot(*u),np.hypot(*v))/N
    gg=cv2.GaussianBlur(g,(0,0),step*.4) if step>1.3 else g
    return cv2.remap(gg,X.astype(np.float32),Y.astype(np.float32),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
def job(seed):
    R.seed(seed);np.random.seed(seed)
    while True:
        f,C,grid=scene()
        if np.isnan(C).any(): continue
        break
    g=gray(f);cs=[];ls=[]
    for r in range(5):
        for c in range(5):
            cs.append(crop(g,C,r,c,.035).clip(0,255).astype(np.uint8));ls.append(grid[r,c])
    d=cv2.resize(g,(160,160),interpolation=cv2.INTER_AREA).astype(np.uint8)
    return d,(C/4).astype(np.float32),np.stack(cs),np.array(ls,np.uint8)
if __name__=='__main__':
    from multiprocessing import Pool
    a,b,o=int(sys.argv[1]),int(sys.argv[2]),sys.argv[3]
    with Pool(4) as p: z=p.map(job,range(a,b),chunksize=16)
    np.savez(o,d=np.stack([x[0] for x in z]),C=np.stack([x[1] for x in z]),x=np.stack([x[2] for x in z]),y=np.stack([x[3] for x in z]))
