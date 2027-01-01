# all z7 height tiles, decoded to int16 npy
import numpy as np,io,os,sys,time,math,requests
from PIL import Image
from concurrent.futures import ThreadPoolExecutor
os.makedirs('w7',exist_ok=True);s=requests.Session();s.mount('https://',requests.adapters.HTTPAdapter(pool_maxsize=64,max_retries=5));t0=time.time();bad=[]
def get(t):
    x,y=t;f=f'w7/{x}_{y}.npy'
    if os.path.exists(f):return
    for i in range(4):
        try:
            r=s.get(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/7/{x}/{y}.png',timeout=60);r.raise_for_status()
            a=np.asarray(Image.open(io.BytesIO(r.content)).convert('RGB')).astype('float32');np.save(f,np.round(a[...,0]*256+a[...,1]+a[...,2]/256-32768).astype('int16'));return
        except Exception as e: err=e;time.sleep(1+i)
    bad.append((x,y,str(err)))
L=[(x,y) for y in range(128) for x in range(128)]
with ThreadPoolExecutor(48) as ex:
    for i,_ in enumerate(ex.map(get,L)):
        if i%1000==0:print(i,round(time.time()-t0),flush=True)
print('fertig',round(time.time()-t0),'bad',bad[:5],len(bad))
