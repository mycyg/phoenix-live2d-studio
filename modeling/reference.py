"""Create local reference plates and component textures from the existing Live2D parts."""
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
        im.save(f)
    from portrait import paint
    paint(OUT)
    # Continuous opaque foundation with a pearl edge beneath the feather fans.
    z,x=np.mgrid[248:795:1094j,-128:128:512j]
    edge=z-372-25*np.exp(-(x/42)**2)
    lining=np.full((*x.shape,3),[250,226,233],dtype=float)
    lining-=np.exp(-((z-292)/23)**2)[...,None]*[8,16,19]
    lining[edge>=0]=[251,239,244]
    lining-=(np.exp(-((abs(x)-61)/26)**2)*np.clip(edge/52,0,1))[...,None]*[12,11,8]
    lining[abs(edge)<1.15]=[226,192,151]
    Image.fromarray(lining.astype('uint8')).save(OUT/'Porcelain.png')
    for side in ('L','R'):
        key='ear_'+side
        b=next(p['bounds'] for p in parts if p['id']==key)
        box=(round(b['x']),round(b['y']),round(b['x']+b['w']),round(b['y']+b['h']))
        project('Ear'+side,lambda k:k==key,box,3,'f7d8d0')
    import tarsus
    tarsus.paint(OUT)
    import plumage
    plumage.paint(OUT)
    palettes={
        'Crown': ['f2edf5','fff8fb','f6f1f9','eeeaf6','dcd4de'],
        'Silver': ['eae5ee','fffbfd','f9f6ff','ede8f4','e1d9e1'],
        'SilkShade': ['c0afba','e2dbe9','f4f0f5','d6c9d2','b7a4a7'],
        'Brocade': ['ecd5b1','fff1de','c9a684','f5dfb8','e3bb87'],
        'Fire': ['dfa354','fc6b21','da2012','cd1116','a6060c']
    }
    t,x=np.mgrid[0:1:512j,-1:1:384j]
    for name,colors in palettes.items():
        stops=np.array([list(bytes.fromhex(c)) for c in colors])
        gradient=np.stack([np.interp(t,np.linspace(0,1,len(colors)),channel) for channel in stops.T],-1)
        s=abs(x)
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
        elif name=='Crown':
            lum=1-.18*np.exp(-(x/.006)**2)*t**.6-.028*t**35
            lum-=.025*np.exp(-((s-.033*t)/.018)**2)
            flow=s-.24*t**1.5+.044*np.sin(t*4+2*x)
            for start,width in ((.064,.051),(.182,.078),(.30,.046),(.48,.083),(.62,.075)):
                d=flow-start
                lum-=t*(.065*np.exp(-(d/width)**2)+.13*np.exp(-(d/.005)**2))
                lum+=.034*np.exp(-((d-width)/.017)**2)
            lum-=.058*t*s
        elif name in ('Silver','SilkShade'):
            # A sliver of reflected paper white and an inked edge on the shadow side.
            lum=1-.054*s**3-.22*s**60+.024*np.cos(x*3.3+t*4)
            for u,v in [(-.76,.09),(.58,.055),(.72,.042)]:
                line=x-u-.09*np.cos(6*t+u)
                lum-=v*np.exp(-(line/.012)**2)*np.sin(t*np.pi)
            lum+=.044*np.exp(-((x+.67+.18*np.sin(5*t))/.05)**2)
        elif name=='Fire':
            hot=(s<(.55+.22*np.sin(18*t+2*x)+.13*np.sin(31*t-7*x))) & (t<.83-.08*np.sin(13*x))
            gradient[hot]=[255,129,28]
            gradient[s>.85]=[175,12,21]
            lum=.98-.14*s**6
        rgb=(gradient*lum[...,None]).clip(0,255).astype('uint8')
        Image.fromarray(rgb).save(OUT/(name+'.png'))
if __name__=='__main__':textures()
