import torch,torch.nn as nn,torch.nn.functional as F,numpy as np,sys,time,random
torch.set_num_threads(4);torch.manual_seed(1)
def cb(a,b,k=3): return nn.Sequential(nn.Conv2d(a,b,k,padding=k//2,bias=False),nn.BatchNorm2d(b),nn.ReLU())
class Dig(nn.Module):
    def __init__(s):
        super().__init__();s.c1=cb(1,16);s.c2=cb(16,24);s.c3=cb(24,40);s.c4=cb(40,56);s.c5=cb(56,72);s.f=nn.Conv2d(72,75,5);s.dr=nn.Dropout(.25)
    def forward(s,x):
        x=F.max_pool2d(s.c1(x),2);x=s.c2(x);x=F.max_pool2d(s.c3(x),2);x=F.max_pool2d(s.c4(x),2);x=s.c5(x);return s.f(s.dr(x))[...,0,0]
class Det(nn.Module):
    def __init__(s):
        super().__init__();s.c1=cb(1,12);s.c2=cb(12,24);s.c3=cb(24,40);s.c4=cb(40,56);s.c5=cb(56,72);s.c6=cb(72,72);s.c7=cb(72,72);s.u1=cb(72,56);s.u2=cb(56,40);s.o=nn.Conv2d(40,25,3,padding=1)
    def forward(s,x):
        p=lambda t:F.max_pool2d(t,2);up=lambda t:F.interpolate(t,scale_factor=2,mode='nearest')
        a=p(s.c1(x));a=p(s.c2(a));a=s.c3(a);b=s.c4(p(a));c=s.c7(s.c6(s.c5(p(b))));u=s.u1(up(c))+b;u=s.u2(up(u))+a;return s.o(u)
def norm(x): x=x.float();return (x-x.mean((-1,-2),keepdim=True))/(x.std((-1,-2),keepdim=True)+8)
g=(torch.arange(40)+.5)*4-.5
def pts(h):
    p=h.flatten(2).softmax(-1).view_as(h);return torch.stack([(p.sum(2)*g).sum(-1),(p.sum(3)*g).sum(-1)],-1)
if __name__=='__main__':
    which,mins=sys.argv[1],float(sys.argv[2])
    import glob
    fs=sorted(glob.glob('tr*.npz'));v=np.load('val.npz');z=[np.load(f) for f in fs]
    if which=='dig':
        cat=lambda q:(torch.from_numpy(np.concatenate([a['x'] for a in q]).reshape(-1,1,40,40)),torch.from_numpy(np.concatenate([a['y'] for a in q]).reshape(-1).astype(np.int64)))
        X,Y=cat(z);VX,VY=cat([v]);k=Y>0;X,Y=X[k],Y[k]-1;k=VY>0;VX,VY=VX[k],VY[k]-1;m=Dig();bs=256
        col=(torch.arange(75)//15)
        def loss(o,y): return F.cross_entropy(o,y)*.5+F.cross_entropy(o.masked_fill(col[None]!=(y//15)[:,None],-1e4),y)
        def ev():
            m.eval()
            with torch.no_grad(): o=torch.cat([m(norm(b)) for b in VX.split(512)]);o=o.masked_fill(col[None]!=(VY//15)[:,None],-1e9)
            m.train();return (o.argmax(1)==VY).float().mean().item()
    else:
        X=torch.from_numpy(np.concatenate([a['d'] for a in z]))[:,None];Y=torch.from_numpy(np.concatenate([a['C'] for a in z])).reshape(-1,25,2);VX=torch.from_numpy(v['d'])[:,None];VY=torch.from_numpy(v['C']).reshape(-1,25,2);m=Det();bs=32
        def loss(o,y):
            ii=((y+.5)/4-.5);yy=torch.arange(40).float();gx=torch.exp(-(yy-ii[...,0:1])**2/1.1);gy=torch.exp(-(yy-ii[...,1:2])**2/1.1)
            t=gy[...,:,None]*gx[...,None,:];t=t/(t.sum((-1,-2),keepdim=True)+1e-6)
            return -(t.flatten(2)*o.flatten(2).log_softmax(-1)).sum(-1).mean()+.15*(pts(o)-y).abs().mean()
        def ev():
            m.eval()
            with torch.no_grad(): e=torch.cat([(pts(m(norm(b)))-y).norm(dim=-1) for b,y in zip(VX.split(64),VY.split(64))])
            m.train();return f'med {e.median():.2f}px p95 {e.quantile(.95):.2f} cartelas ok {(e.max(1).values<5).float().mean():.3f}'
    opt=torch.optim.AdamW(m.parameters(),2e-3,weight_decay=1e-3);T=time.time();D=mins*60;i=0;print(len(X),sum(p.numel() for p in m.parameters()),flush=True);last=T
    while time.time()-T<D:
        fr=(time.time()-T)/D
        for q in opt.param_groups: q['lr']=3e-3*min(1,i/200)*(0.5*(1+np.cos(np.pi*fr))+.003)
        b=torch.randint(0,len(X),(bs,));x=X[b].float()
        if which=='dig':
            x=x+torch.randn_like(x)*random.choice([0,0,4])
            if random.random()<.3: x=F.avg_pool2d(F.pad(x,(1,1,1,1),mode='replicate'),3,1)
        l=loss(m(norm(x)),Y[b]);opt.zero_grad();l.backward();opt.step();i+=1
        if time.time()-last>60: last=time.time();print(i,round(l.item(),3),ev(),flush=True)
    m.eval();torch.save(m.state_dict(),which+'.pt');print('fim',i,ev(),flush=True)
