import torch,json,struct,numpy as np
from train import Dig,Det
idx=[];data=b''
def put(name,w,b):
    global data
    w=w.detach().numpy().astype(np.float32);b=b.detach().numpy().astype(np.float32);o=w.shape[0]
    s=np.abs(w.reshape(o,-1)).max(1)/127+1e-12;q=np.round(w/s[:,None,None,None]).astype(np.int8)
    idx.append(dict(name=name,out=o,inp=w.shape[1],k=w.shape[2],at=len(data)));data+=s.astype('<f4').tobytes()+b.astype('<f4').tobytes()+q.tobytes();data+=b'\0'*(-len(data)%4)
for p,C in(('det',Det),('dig',Dig)):
    m=C();m.load_state_dict(torch.load(p+'.pt'));m.eval()
    for n,l in m.named_children():
        if isinstance(l,torch.nn.Sequential):
            c,bn=l[0],l[1];g=bn.weight/torch.sqrt(bn.running_var+bn.eps);put(f'{p}.{n}',c.weight*g[:,None,None,None],bn.bias-bn.running_mean*g)
        elif isinstance(l,torch.nn.Conv2d): put(f'{p}.{n}',l.weight,l.bias)
j=json.dumps(idx,separators=(',',':')).encode();j+=b' '*(-len(j)%4)
open('leitor-cartela.bin','wb').write(struct.pack('<I',len(j))+j+data);print(len(data))
