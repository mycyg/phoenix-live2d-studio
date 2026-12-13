"""Local gradients and brushed webs. U spans a vane, V follows the rachis."""
import numpy as np
from PIL import Image

palettes={
    'Ivory':[(0,'b6acbc'),(.36,'e3dfef'),(.65,'f5f4ff'),(.91,'faf9ff'),(1,'ede4ee')],
    'Cloud':[(0,'a498a6'),(.36,'d4ccd7'),(.7,'ede8f2'),(.93,'f9f6fa'),(1,'d6c5c5')],
    'Sunset':[(0,'b9aeb9'),(.34,'f4f1fb'),(.54,'f7ecf1'),(.65,'ffe9c4'),(.76,'ffbe67'),
              (.868,'fc7737'),(.935,'e53020'),(1,'ad071a')],
    'Amber':[(0,'b6acb3'),(.41,'f4eef7'),(.64,'fff5f8'),(.86,'ffdfae'),(1,'e09a4b')],
    'Train':[(0,'b9abb0'),(.25,'e6dce3'),(.55,'fff7f4'),(.73,'ffe9c9'),(.91,'efaa5e'),(1,'e55726')]
}

def paint(out):
    rng=np.random.default_rng(170)
    t,x=np.mgrid[0:1:1024j,-1:1:256j]
    s=abs(x)
    def brush(q,count):
        return np.interp(q,np.linspace(-.4,1.2,count),rng.uniform(-1,1,count))
    for i,(name,colors) in enumerate(palettes.items()):
        flight=name not in ('Ivory','Cloud')
        v=t+.034*np.sin(5*t+1.42*i+1.72*x)*np.sin(np.pi*t)-.023*s*t*(1-t)
        stops=np.array([list(bytes.fromhex(code)) for _,code in colors])
        gradient=np.stack([np.interp(v,[p for p,_ in colors],channel) for channel in stops.T],-1)
        # Interpolate irregular bristle tracks along curved barbs. Independent
        # bundles on either side avoid a repeated herringbone across the spine.
        q=t-(.14 if flight else .22)*(s**1.23+.19*x)*(.87+.16*np.cos(t*7))
        q+=.0014*np.sin(47*t+11*x)*s
        q+=.056*(x>0)
        fine=brush(q,664 if flight else 349)
        soft=brush(q+.002*x,109 if flight else 68)
        fray=np.maximum(0,brush(q,185)-.72)*s**3
        shaft=np.exp(-(x/(.014-.008*t))**2)*(1-.75*t**3)
        ink=np.exp(-((x-.014+.007*t)/.008)**2)*(1-.85*t*t)
        body=1-.042*s**2-.205*s**58-.031*x+.015*np.exp(-((x+.37)/.24)**2)
        body+=.026*fine+.017*soft-.18*fray+.061*shaft-.122*ink
        rgb=gradient*body[...,None]-shaft[...,None]*[1,6,12]
        Image.fromarray(rgb.clip(0,255).astype('uint8')).save(out/(name+'.png'))
        if name in ('Ivory','Sunset'):
            height=.095*fine+.057*soft-.31*fray+.67*shaft-.24*ink
            dv,du=np.gradient(height)
            normals=np.stack([-du,.75*dv,np.ones_like(x)],-1)
            normals/=np.linalg.norm(normals,axis=-1,keepdims=True)
            image=((normals+1)*127.5).round().astype('uint8')
            Image.fromarray(image).save(out/('FlightNormal.png' if flight else 'DownNormal.png'))
