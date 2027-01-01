# World bake. python3 bake.py <k> <n>: every n-th chunk. z7 sources -> modelled z6 tiles (grey atlas, see map.js) + z3 share of the base map.
import numpy as np, math, os, sys
from PIL import Image
from scipy import ndimage as nd
k,n=int(sys.argv[1]),int(sys.argv[2]);OUT='world';B=16;PAD=1;os.makedirs(OUT,exist_ok=True);os.makedirs('base',exist_ok=True)
gf=lambda v,q:nd.gaussian_filter(v,q,output='float32',truncate=3,mode='nearest')
ss=lambda e0,e1,v:(lambda t:t*t*(3-2*t))(np.clip((v-e0)/(e1-e0),0,1)).astype('float32')
half=lambda a:(a[::2,::2]+a[1::2,::2]+a[::2,1::2]+a[1::2,1::2])/4
def red(a,f):h,w=a.shape;return a.reshape(h//f,f,w//f,f).mean((1,3))
cache={}
def wc(la,lo):
    lo=(lo+180)%360-180;nme=f"{'N' if la>=0 else 'S'}{abs(la):02d}{'E' if lo>=0 else 'W'}{abs(lo):03d}"
    f=f'ww/{nme}.npy';return np.load(f) if os.path.exists(f) else None
def chunk(cx,cy):
    X0,Y0,T=cx*B-PAD,cy*B-PAD,B+2*PAD;S=T*256;H=np.zeros((S,S),'float32');noise=np.zeros((S,S),'float32')
    for j in range(T):
        for i in range(T):
            x,y=(X0+i)%128,Y0+j;p=np.s_[j*256:j*256+256,i*256:i*256+256]
            noise[p]=np.random.default_rng(y*128+x+7).standard_normal((256,256)) if 0<=y<128 else 0
            if 0<=y<128:H[p]=np.load(f'w7/{x}_{y}.npy')
    lon=(X0+(np.arange(S)+.5)/256)/128*360-180;lat=np.degrees(np.arctan(np.sinh(np.pi*(1-2*(Y0+(np.arange(S)+.5)/256)/128))))
    la0=int(math.floor(lat.min()/3)*3);la1=int(math.ceil(lat.max()/3)*3);lo0=int(math.floor(lon.min()/3)*3);lo1=int(math.ceil(lon.max()/3)*3)
    G=np.zeros((9,(la1-la0)*80,(lo1-lo0)*80),'uint8');any_=False
    for la in range(la0,la1,3):
        for lo in range(lo0,lo1,3):
            a=wc(la,lo) if -60<=la<84 else None;p=np.s_[:,(la1-la-3)*80:(la1-la)*80,(lo-lo0)*80:(lo-lo0+3)*80]
            if a is not None:G[p]=a;any_=True
            else:G[7][p[1:]]=255
    south=lat.min()<-60
    if not any_ and not south:return
    ry=np.clip((la1-lat)*80-.5,0,G.shape[1]-1);rx=np.clip((lon-lo0)*80-.5,0,G.shape[2]-1)
    def g(c):                                                       # bilinear on a regular grid, rows then columns
        a=G[c].astype('float32')/255;f=max(1,.0109/.0125)
        y0=np.floor(ry).astype(int);x0=np.floor(rx).astype(int);y1=np.minimum(y0+1,a.shape[0]-1);x1=np.minimum(x0+1,a.shape[1]-1);fy=(ry-y0)[:,None].astype('float32');fx=(rx-x0)[None].astype('float32')
        b=a[y0]*(1-fy)+a[y1]*fy;return b[:,x0]*(1-fx)+b[:,x1]*fx
    C={c:g(c) for c in range(9)};tot=sum(C.values());deep=lat[:,None]<-60
    if south:
        ice=(deep&(H>0));C[6]=np.where(ice,1,C[6]).astype('float32');C[7]=np.where(deep,(H<=0),C[7]).astype('float32')
    water=(C[7]>.5)|((tot<.5)&(H<=0))
    water=gf(water.astype('float32'),1.6)>.5
    lab,_=nd.label(~water);sz=np.bincount(lab.ravel());water|=(sz[lab]<=90)&~water      # islands from about 30 km² stay
    lab,_=nd.label(water);sz=np.bincount(lab.ravel());water&=sz[lab]>160;land_=~water;del lab
    if land_.all():sd=np.full(H.shape,60,'float32')
    elif water.all():sd=np.full(H.shape,-60,'float32')
    else:sd=gf((nd.distance_transform_edt(land_)-nd.distance_transform_edt(water)).astype('float32'),1.6)
    H=np.maximum(H,0);R=np.sqrt(np.maximum(gf((H-gf(H,26))**2,22),0));land=ss(.5,9,sd)
    size=np.clip(np.cos(np.radians(lat))/.72,.4,1.3)[:,None].astype('float32')          # same slopes at every latitude
    M=ss(150,290,R)*land;A=(.0020+.0072*ss(170,620,R))*size
    lv=[H]+[gf(H,q) for q in (1.5,3,6,12,24,48)];gg=[.75,1.3,1.6,1.5,1.35,1.1]
    d=sum(q*(lv[i]-lv[i+1]) for i,q in enumerate(gg))/(R+110);d=np.tanh(d*.36)*1.3
    core=gf(M,5);h=core**1.2*A*np.clip(.62+.62*d,.03,None);roll=gf(noise,14)*49.6
    h+=land*(.00050+.00013*roll*(1-core))+(1-core)*land*np.tanh((H-gf(H,14))/260)*.0007
    h=np.where(sd>0,np.maximum(h,0),0).astype('float32');h=gf(h,.6)
    line=np.clip(1700+(46.5-np.abs(lat))*58,0,4700)[:,None].astype('float32')           # assumed snow line
    snow=ss(-120,260,H-line+45*gf(roll,1)+110*d)*core;snow=np.maximum(snow,ss(.2,.6,gf(C[6],3)))
    P={'h':h,'sd':sd,'M':core,'snow':snow,'forest':gf(C[0],3),'bare':gf(C[5],2),'built':gf(C[4],2.2),'crop':gf(C[3],2)}
    c=np.s_[256:-256,256:-256];P={q:half(v[c]) for q,v in P.items()};land6=half(land_[c].astype('float32'))
    q=lambda v:(np.clip(v,0,1)*255).round().astype('uint8')
    for j in range(8):
        for i in range(8):
            p=np.s_[j*256:j*256+256,i*256:i*256+256];t={a:v[p] for a,v in P.items()}
            if t['sd'].max()<=-24:continue
            two=lambda a,b:np.hstack([q(half(t[a])),q(half(t[b]))])
            im=np.vstack([q(np.sqrt(np.clip(t['h'],0,.012)/.012)),q((t['sd']+24)/36),two('M','snow'),two('forest','bare'),two('built','crop')])
            Image.fromarray(im).save(f'{OUT}/{cx*8+i}_{cy*8+j}.webp',quality=86,method=5)
    np.savez(f'base/{cx}_{cy}.npz',land=red(land6,8),**{a:red(v,8) for a,v in P.items()})
L=[(x,y) for y in range(8) for x in range(8)][k::n]
if len(sys.argv)>3:L=[tuple(map(int,a.split(','))) for a in sys.argv[3:]]
for c in L:chunk(*c);print(c,flush=True)
