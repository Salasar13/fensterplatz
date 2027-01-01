# joins the chunks: base.webp (whole world, 2048 px) and index.js (which tiles exist)
import numpy as np, os, sys
from PIL import Image
from scipy import ndimage as nd
K=['h','M','snow','forest','bare','built','crop'];W={k:np.zeros((2048,2048),'float32') for k in K+['land']}
for y in range(8):
    for x in range(8):
        f=f'base/{x}_{y}.npz'
        if os.path.exists(f):
            d=np.load(f)
            for k in W:W[k][y*256:y*256+256,x*256:x*256+256]=d[k][:256,:256] if d[k].shape[0]==256 else np.kron(d[k],np.ones((256//d[k].shape[0],)*2))
L=np.pad(W['land'],((0,0),(64,64)),mode='wrap');b=L>.5
sd=nd.gaussian_filter(nd.distance_transform_edt(b)-nd.distance_transform_edt(~b)+(L-.5),.7)[:,64:-64]*16   # in z7 pixels; stored at 1/16
q=lambda v:(np.clip(v,0,1)*255).round().astype('uint8');half=lambda a:(a[::2,::2]+a[1::2,::2]+a[::2,1::2]+a[1::2,1::2])/4
two=lambda a,c:np.hstack([q(half(W[a])),q(half(W[c]))])
out=sys.argv[1];Image.fromarray(np.vstack([q(np.sqrt(W['h'].clip(0,.012)/.012)),q((sd/16+24)/36),two('M','snow'),two('forest','bare'),two('built','crop')])).save(out+'/base.webp',quality=80,method=6)
s='';n=0
for i in range(0,4096,4):
    v=0
    for j in range(4):
        y,x=divmod(i+j,64)
        if os.path.exists(f'world/{x}_{y}.webp'):v|=1<<j;n+=1
    s+=f'{v:x}'
open(out+'/index.js','w').write('// Which map tiles exist, four per digit, row by row from north-west. Made by tools/finish.py.\nexport const TILES = "'+s+'";\n');print(n,'Kacheln',os.path.getsize(out+'/base.webp')//1024,'KB Grundkarte')
