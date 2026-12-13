"""Shared dimensions for the face surface, fitted lids and hand-coloured features.
Units follow sculpt.py (millimetres, positive Z down). No source image sampling.
"""
from math import cos, sin, exp, pi, sqrt

# Brow ridge to chin profile, width and depth of the corresponding cross section.
sections = [
    (96,12,16,14), (110,39,43,42), (133,58,59,61), (160,65,68,70),
    (180,65,69,71), (194,63,68,70), (206,61,66,68), (218,59,66,65),
    (228,56,65,60), (238,52,64,56), (248,45,63,51), (256,38,62,47),
    (265,28,60,39), (274,15,58,28), (279,7,56,15), (280,2,52,6)
]

def section(z):
    # Cubic interpolation with slopes in mm, including unevenly spaced sections.
    for i,(b,c) in enumerate(zip(sections,sections[1:])):
        if z<=c[0]:break
    a=sections[max(0,i-1)]
    d=sections[min(len(sections)-1,i+2)]
    span=c[0]-b[0]
    t=(z-b[0])/span
    return tuple(b[j]+(c[j]-b[j])*t*t*(3-2*t)+
                 span*t*(1-t)*((1-t)*(c[j]-a[j])/(c[0]-a[0])-t*(d[j]-b[j])/(d[0]-b[0]))
                 for j in (1,2,3))

def corners(side):
    return 13.0,46.3,211.8-.25*side,205.8-.7*side

def lids(t,side):
    start,end,inner,outer=corners(side)
    arc=max(0,sin(pi*t))**.87
    mid=inner+(outer-inner)*t
    return start+(end-start)*t,mid-(4.85+.23*side)*arc*(1.19-.42*t),mid+2.35*arc*(.74+.56*t)

def surface(x,z):
    radius,front,depth=section(z)
    r=abs(x)
    # Flatter than an ellipse through the orbit. Turn into the temple behind the canthus.
    y=-front+depth*(1-sqrt(max(0,1-(r/radius)**2.65)))
    def plane(h,b,w,d):return exp(-((z-h)/d)**2-((r-b)/w)**2)
    y+=1.75*plane(206,29,17,9)-1.5*plane(220,31,20,13)
    y-=2.9*plane(224,0,6,16)+3.92*plane(232,0,6.1,6.9)+.7*plane(234,4,4,4.2)
    y-=1.25*plane(252,0,14,6)+.9*plane(256,0,8,2.7)-.39*plane(261,0,11,2.9)
    t=(r-13)/33.3
    if 0<t<1:
        _,top,bottom=lids(t,1 if x>=0 else -1)
        y+=sin(pi*t)**.64*(.6*exp(-((z-top+4)/1.28)**2)
            -.86*exp(-((z-top+1.7)/1.88)**2)-.48*exp(-((z-bottom-.9)/1.62)**2))
    return y

def paint(out):
    import numpy as np
    from PIL import Image
    rng=np.random.default_rng(240)
    z,x=np.mgrid[96:280:1472j,-70:70:1120j].astype('f')
    r=abs(x)
    sign=np.sign(x)
    canvas=np.full((*x.shape,3),[250,231,235],dtype='f')
    def glaze(color,amount):
        canvas[:]+=(np.array(color,dtype='f')-canvas)*np.clip(amount,0,1)[...,None]
    def wash(cx,cz,sx,sz):
        return np.exp(-((r-cx)/sx)**2-((z-cz)/sz)**2)
    # Cool plane below the part, warm temples, translucent eye sockets.
    glaze([216,184,204],.38*np.exp(-((z-132-.78*r)/13)**2))
    glaze([229,183,178],.35*wash(52,207,16,40)+.16*wash(27,263,23,12))
    glaze([255,246,243],.47*wash(0,187,29,38)+.46*wash(10,241,13,16))
    glaze([230,148,144],.19*wash(37,219,16,6.6))
    t=np.clip((r-13)/33.3,0,1)
    arc=np.sin(np.pi*t).clip(0)**.87
    mid=211.8-.25*sign-(6+.45*sign)*t
    top=mid-(4.85+.23*sign)*arc*(1.19-.42*t)
    bottom=mid+2.35*arc*(.74+.56*t)
    glaze([172,108,121],.30*wash(29,204,20,9)+.21*wash(38,210,11,4))
    glaze([213,138,117],.29*wash(18,198-.41*(r-15),6.5,4))
    glaze([255,239,216],.75*arc*np.exp(-((z-top+2.35)/1.48)**2))
    glaze([193,105,96],.5*arc*np.exp(-((z-top+4.1)/.62)**2))
    glaze([213,130,106],.43*arc*np.exp(-((z-bottom-.82)/1.6)**2))
    glaze([255,250,234],.6*wash(24,bottom+2.2,10,.65))
    glaze([248,186,63],.78*wash(42,top-1.9,6,2.6))
    # Angled nose shadow and the narrow plane of light on its other side.
    glaze([226,148,133],.24*np.exp(-((x-4)/4.7)**2-((z-228)/9.5)**2))
    edge=np.minimum.reduce([z-220-.6*x,234-z-.21*x,x-.2*(z-224),
                           7.6-x-.47*np.maximum(0,z-227)])
    glaze([239,166,145],.27*np.clip((edge+1.2)*.34,0,1))
    glaze([255,249,235],.74*np.exp(-((x+2)/2.3)**2-((z-231)/4)**2))
    glaze([175,98,93],.21*wash(3.2,235.7-.27*x,2,.88))
    glaze([211,129,128],.31*wash(0,253-.08*x,11,3.8))
    glaze([255,246,237],.88*wash(0,256-.06*x,5,.67))
    glaze([198,137,140],.15*wash(0,259,7,1.35))
    canvas+=rng.normal(0,1.18,x.shape)[...,None]
    Image.fromarray(canvas.clip(0,255).astype('uint8')).save(out/'Portrait.png')

    # The eye is a separate fitted surface. The lid clips the circular iris.
    z,x=np.mgrid[199:216:256j,12:48:512j].astype('f')
    canvas=np.full((*x.shape,3),[255,246,234],dtype='f')
    dx=x-29
    dy=z-207.15
    rad=np.hypot(dx,dy)
    angle=np.arctan2(dy,dx)
    glaze([180,129,101],np.clip((7.55-rad)*3,0,1))
    inside=np.clip((6.78-rad)*4,0,1)
    glaze([255,220,146],inside)
    glaze([172,92,44],inside*(.42-.36*np.tanh(dy*.38)+.09*np.sin(angle*47)+.06*np.cos(angle*75)))
    glaze([255,235,175],inside*.68*np.exp(-((rad-4.8)/1.6)**2)*np.clip(dy/3,0,1))
    glaze([115,60,43],np.clip((2.54-np.hypot(dx,dy*.81))*3.4,0,1))
    glaze([99,49,44],.49*np.clip((208.2-.118*dx-z)*.34,0,1))
    for xx,yy,size in [(25.8,206.85,1.04),(27.3,207.8,.44),(32.5,209.7,.62),(33.8,209.25,.3)]:
        glaze([255,255,247],np.clip((size-np.hypot(x-xx,z-yy))*6,0,1))
    Image.fromarray(canvas.clip(0,255).astype('uint8')).save(out/'Honey.png')
