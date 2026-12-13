"""Create local reference plates and a face atlas from the existing Live2D parts."""
from pathlib import Path
import json
from PIL import Image
ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / '.preview'
OUT.mkdir(exist_ok=True)
rig = json.loads((ROOT/'public/model/rig.json').read_text())
parts = sorted(rig['parts'], key=lambda p:p['zIndex'])
def neutral(key):
    return not key.startswith(('eye_smile','eye_starry')) and (not key.startswith('mouth') or key=='mouth_neutral')
def plate(name, select, box=(0,0,1008,1792), scale=1, bg=(62,68,85,255)):
    x,y,r,b=box
    dest=Image.new('RGBA', ((r-x)*scale,(b-y)*scale),bg)
    for p in parts:
        if not (p['visible'] and select(p['id'])): continue
        a=p['bounds']
        im=Image.open(ROOT/'public'/p['src']).convert('RGBA').resize(
           (round(a['w']*scale),round(a['h']*scale)),Image.Resampling.LANCZOS)
        if p['opacity'] != 1:
            im.putalpha(im.getchannel('A').point(lambda v:round(v*p['opacity'])))
        dest.alpha_composite(im,(round((a['x']-x)*scale),round((a['y']-y)*scale)))
    dest.save(OUT/(name+'.png'))
if __name__=='__main__':
    plate('reference-front',neutral)
    plate('head',neutral,(380,65,628,325),3)
    plate('wings',lambda k:k.startswith(('wing_','silk_','gold_chain_wing')) and k.endswith('_L'),(530,314,1008,1460))
    plate('body',lambda k:k.startswith(('torso','feather','leg','gold_chain_leg','wing_arm')), (290,235,718,1768))
    plate('tail',lambda k:k.startswith('tail'),(0,720,1008,1680))
    plate('hair',lambda k:k.startswith(('hair','lace')),(20,60,830,850))
    print('Mapped',len(parts),'parts')

# Each projection has its own local UV range. Keep the background opaque on the
# character's round surfaces so a side view never reveals a transparent shell.
def textures():
    import numpy as np
    def project(name, select, box, scale, bg):
        plate(name,select,box,scale,tuple(bytes.fromhex(bg))+(255,))
        f=OUT/(name+'.png')
        im=Image.open(f).convert('RGB')
        if name.startswith(('Thigh','Porcelain','Portrait','Temple','Crown')):
            a=np.asarray(im).astype(float)
            # Fade ink at a silhouette before it stretches over the side plane.
            threshold=230 if name.startswith(('Thigh','Porcelain')) else 180
            blend=np.clip((threshold-a[:,:,0])/42,0,1)
            if name=='Portrait':
                blend[340:555,51:-51]=0
                blend[635:733,193:-193]=0
            if name=='Porcelain':blend[680:785,211:-211]=0
            if name.startswith('Thigh'):
                blend[-63:] = np.maximum(blend[-63:],np.linspace(0,1,63)[:,None])
            if name=='Portrait':
                # Compress the original lid opening and soften the high-contrast face wash.
                y,x=np.indices(a.shape[:2])
                mask=np.exp(-((abs(x-288)-128)/91)**6-((y-503)/43)**4)
                source=np.clip(y+(y-503)*.49*mask,0,len(a)-1)
                iy=np.floor(source).astype(int)
                frac=(source-iy)[:,:,None]
                a=a[iy,x]*(1-frac)+a[np.minimum(iy+1,len(a)-1),x]*frac
                a*=np.array([.989,.974,.971])
            blend=blend[:,:,None]
            im=Image.fromarray((a*(1-blend)+np.array(list(bytes.fromhex(bg)))*blend).astype('uint8'))
        im.save(f)
    project('Portrait',lambda k:neutral(k) and k.startswith(('face_','eye_','mouth_','nose','cheek','brow')),
            (432,85,576,289),4,'f8e8f1')
    project('Crown',lambda k:k.startswith('hair_bangs'),(424,78,584,294),3,'eeeef8')
    project('Porcelain',lambda k:k=='torso_inner',(376,248,632,795),2,'f7e3e9')
    for side in ('L','R'):
        for title,key,fill in [('Temple','hair_side','eeeef8'),('Ear','ear','f7d8d0'),('Thigh','leg','f7e4eb')]:
            id=key+'_'+side
            b=next(p['bounds'] for p in parts if p['id']==id)
            box=(round(b['x']),round(b['y']),round(b['x']+b['w']),round(b['y']+b['h']))
            if key=='leg':box=(*box[:3],1164)
            project(title+side,lambda k:k==id,box,3 if key!='leg' else 1,fill)
    # Painted barbs with a rachis, gold edge wash, splits and satin highlights.
    palettes={
        'Ivory': ['b3a6a3','ede1e0','f7f3fe','faf6fc','e2d5d4'],
        'Cloud': ['b4a69c','dfd3c9','ece4e1','fcfafb','d4c7ad'],
        'Sunset': ['d5c6ba','fff8f5','f9eef0','fff5eb','ffdfb2','ffb146','ee551b','bb1713'],
        'Amber': ['d1bbae','fbf6ef','fff9f6','fff1d8','f3c277','e8872e'],
        'Train': ['cabbad','e6d9cb','eee6dc','fdf7f4','f9dbae','ffad49','ee6123'],
        'Silver': ['eee4eb','d8d5df','fffafa','e7e3ed','cbc6ce'],
        'Brocade': ['ecd5b1','fff1de','c9a684','f5dfb8','e3bb87'],
        'Scute': ['a66526','d59a53','eab45c','e0ac58','ac711d'],
        'Fire': ['dfa354','fc6b21','da2012','cd1116','a6060c']
    }
    t,x=np.mgrid[0:1:512j,-1:1:128j]
    for name,colors in palettes.items():
        stops=np.array([list(bytes.fromhex(c)) for c in colors])
        gradient=np.stack([np.interp(t,np.linspace(0,1,len(colors)),channel) for channel in stops.T],-1)
        s=abs(x)
        glare=np.exp(-((x+.27)*5)**2)
        if name=='Brocade':
            # Woven branches and alternating leaves on the two faces of each fold.
            u=x-.25*np.sin(9*t)-.21*np.cos(15*t)
            motif=np.abs(u)<.014
            for j in range(11):
                v=t-j*.095
                sign=(-1)**j
                dx=u*sign
                for offset in [0,.48]:
                    bud=dx-offset
                    motif |= (np.abs(v+.065*bud-.052*np.sin(5*bud))<.026*np.sin(6*bud))&(bud>0)&(bud<.52)
                    motif |= (np.abs(v+.09*bud+.037*np.sin(5*bud))<.018*np.sin(7*bud))&(bud>0)&(bud<.44)
            gradient[:]=[203,167,144]
            gradient[motif]=[249,223,191]
            gradient[abs(x)>.91]=[244,215,177]
            lum=.97-.13*s**6+.014*np.cos(180*x)
        elif name=='Silver':
            lum=1+.027*np.sin(15*x+2*np.cos(11*t))-.18*s**9+.02*np.cos(71*x+np.sin(7*t))
        elif name=='Fire':
            hot=(s<(.55+.22*np.sin(18*t+2*x)+.13*np.sin(31*t-7*x))) & (t<.83-.08*np.sin(13*x))
            gradient[hot]=[255,129,28]
            gradient[s>.85]=[175,12,21]
            lum=.98-.14*s**6
        elif name=='Scute':
            lum=.97+.1*glare-.23*s**6+.05*np.cos(12*x)
        else:
            phase=t-.13*(s**1.28)+.012*np.sin(7*t+x)
            lum=.995+.025*np.cos(phase*304)+.014*np.sin(phase*915)-.11*s**3-.37*s**16+.045*glare
            lum+=.085*np.exp(-1100*x*x)-.14*np.exp(-1600*(x-.043)**2)
            lum-=.10*(s**3)*(np.cos(phase*53)**42)
        rgb=(gradient*lum[...,None]).clip(0,255).astype('uint8')
        Image.fromarray(rgb).save(OUT/(name+'.png'))
if __name__=='__main__':textures()
