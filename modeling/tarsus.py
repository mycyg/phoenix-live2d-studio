"""Longitudinal colour wash and small overlapping keratin plates."""
from math import sin, cos

def stage(z,a):
    # Different sides of the shin keratinize at different levels.
    return max(0,min(1,(z-1108+17*cos(2*a+.42)+12*sin(3*a)+7*sin(5*a))/174))

def scute_uv(u,v,amount):
    return .5+.482*u,(round(amount*31)+.044+.912*v)/32

def paint(out):
    import numpy as np
    from PIL import Image
    rng=np.random.default_rng(820)
    def save(name,rgb):
        Image.fromarray(rgb.clip(0,255).astype('uint8')).save(out/(name+'.png'))
    def grade(t,colors):
        stops=np.array([list(bytes.fromhex(c)) for c in colors])
        return np.stack([np.interp(t,np.linspace(0,1,len(stops)),ch) for ch in stops.T],-1)

    z,x=np.mgrid[688:1668:1536j,-1:1:192j]
    base=np.full((*z.shape,3),[248,229,235],dtype=float)
    knee=np.exp(-((z-1090)/48)**2-((x-.12)/.62)**2)
    base+=knee[...,None]*[-4,-16,-19]
    base+=np.exp(-((z-1086)/24)**2-(x/.29)**2)[...,None]*[6,12,10]
    base+=np.exp(-((z-1023)/104)**2-((x+.55)/.39)**2)[...,None]*[-3,-7,-6]
    wash=np.clip((z-1104)/204,0,1)
    under=grade(wash,['f4dce1','eecfc1','c9996c','be8a51','a66f3f'])
    base=base+(under-base)*np.clip((z-1090)/69,0,1)[...,None]
    base+=rng.normal(0,.95,z.shape)[...,None]
    save('Leg',base)
    z,x=np.mgrid[0:32:2048j,-1:1:128j]
    t=z%1
    level=np.floor(z)/31
    scales=grade(level,['f5dce0','f4d5ce','efc7b1','edbe94','ebba7a','e2ab5e','d5a05a'])
    edge=np.exp(-((t-.916)/.04)**2)
    border=np.maximum(abs(x)**6,(t**14))
    highlight=np.exp(-((x+.32-.21*t)/.27)**2)*np.exp(-((t-.56)/.54)**2)
    value=.995+(.25+level*.75)*(.091*highlight-.17*border+.115*edge-.203*(1-t)**4-.096*np.exp(-((t-.82)/.08)**2)+
          .012*np.sin(31*x+5*t)+.007*np.cos(77*x-14*t))
    scales*=value[...,None]
    save('Scute',scales)
    t,x=np.mgrid[0:1:256j,-1:1:128j]
    save('Digit',grade(t,['ac7946','bb874b','d09f54','c18341','835032'])*
         (.94+.03*np.cos(x*13)+.06*np.sin(24*t))[...,None])
    save('Horn',grade(t,['95602f','59372b','352127','271a23','160f19'])*
         (1+.14*np.exp(-((x+.32)/.19)**2)+.034*np.sin(38*x+4*t))[...,None])
