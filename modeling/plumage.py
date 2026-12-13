"""Vane colour and tangent-space relief. U spans the two webs, V follows the shaft."""
import numpy as np
from PIL import Image

# Leave a long pearl transition before the flame colour on the flight feathers.
palettes={
    'Ivory':[(0,'ad9fa9'),(.38,'e1dbe5'),(.6,'f6f2fe'),(.88,'faf9ff'),(1,'e8dce2')],
    'Cloud':[(0,'988993'),(.36,'d3c9d0'),(.73,'eee6e7'),(.93,'fff6ec'),(1,'ccafb0')],
    'Sunset':[(0,'c9b4ae'),(.37,'fff9fb'),(.55,'f5e4ef'),(.67,'ffe7c8'),(.8,'ffbc70'),(.94,'ed5731'),(1,'ac1425')],
    'Amber':[(0,'bfa9a3'),(.45,'fbf7f9'),(.65,'fff5f5'),(.86,'ffdfaf'),(1,'da8946')],
    'Train':[(0,'bbada3'),(.25,'e6d9da'),(.6,'fef8f9'),(.76,'ffe5c3'),(.92,'ecac66'),(1,'e36431')]
}

def paint(out):
    t,x=np.mgrid[0:1:1024j,-1:1:256j]
    s=abs(x)
    for i,(name,colors) in enumerate(palettes.items()):
        flight=name not in ('Ivory','Cloud')
        v=t+.022*np.sin(5*t+1.42*i+1.72*x)*np.sin(np.pi*t)
        stops=np.array([list(bytes.fromhex(code)) for _,code in colors])
        gradient=np.stack([np.interp(v,[p for p,_ in colors],channel) for channel in stops.T],-1)
        # Bundles diverge from the shaft on a shallow curve. Fine barbs catch light
        # in the gaps between the coarser, incompletely zipped bundles.
        swept=t-(.105 if flight else .185)*(s**1.36+.17*x)*(.86+.13*np.cos(t*7))
        phase=swept*(108 if flight else 48)+.13*np.sin(47*swept+.6*x)+.26*np.cos(29*swept)
        comb=np.cos(phase*2*np.pi)+.47*np.sin(phase*4*np.pi+.72*np.sin(35*t))
        bunch=np.cos(phase*1.41+.36*np.cos(phase*2.7))
        splits=s**2.4*(.5+.5*np.cos(phase*1.76+.63*np.sin(phase)))**14
        edge=s**22
        shaft=np.exp(-(x/(.024-.014*t))**2)
        ink=np.exp(-((x-.029+.011*t)/.013)**2)
        body=1-.045*s**2-.245*edge+.023*np.sin(x*6)-.035*x
        body+=.038*comb+.034*bunch-.18*splits+.032*np.cos(phase*.48)*s
        body=body*(1-.75*shaft)+1.1*shaft*.75-.16*ink
        rgb=gradient*body[...,None]
        rgb-=shaft[...,None]*[3,11,23]
        Image.fromarray(rgb.clip(0,255).astype('uint8')).save(out/(name+'.png'))
        if name in ('Ivory','Sunset'):
            height=.19*comb+.33*bunch-.78*splits+1.52*shaft-.45*ink
            dv,du=np.gradient(height)
            normals=np.stack([-du*.67,dv*.68,np.ones_like(x)],-1)
            normals/=np.linalg.norm(normals,axis=-1,keepdims=True)
            image=((normals+1)*127.5).round().astype('uint8')
            Image.fromarray(image).save(out/('FlightNormal.png' if flight else 'DownNormal.png'))
