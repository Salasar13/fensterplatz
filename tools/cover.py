import numpy as np, rasterio, os, sys, time
from concurrent.futures import ThreadPoolExecutor
os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR',CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif',GDAL_HTTP_MAX_RETRY='4',GDAL_HTTP_RETRY_DELAY='1')
CL=[10,20,30,40,50,60,70,80,90];k=int(sys.argv[1]);os.makedirs('ww',exist_ok=True)
def get(t):
    la,lo=t;n=f"{'N' if la>=0 else 'S'}{abs(la):02d}{'E' if lo>=0 else 'W'}{abs(lo):03d}";f=f'ww/{n}.npy'
    if os.path.exists(f) or os.path.exists(f'ww/{n}.none'): return
    u=f'/vsicurl/https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_{n}_Map.tif'
    try:
        with rasterio.open(u) as d: a=d.read(1,out_shape=(960,960))
    except rasterio.errors.RasterioIOError as e:
        if '404' in str(e) or 'does not exist' in str(e): open(f'ww/{n}.none','w').close()
        else: print(n,str(e)[:120],flush=True)
        return
    np.save(f,(np.stack([(a==c).reshape(240,4,240,4).mean((1,3)) for c in CL])*255).round().astype('uint8'))
T=[(la,lo) for la in range(-60,84,3) for lo in range(-180,180,3)][k::6]
t0=time.time()
with ThreadPoolExecutor(24) as ex: list(ex.map(get,T))
print('fertig',k,round(time.time()-t0))
