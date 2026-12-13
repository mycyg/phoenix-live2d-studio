"""Profile, inset eyes, portrait colours and the light boundary in head space.
Dimensions are millimetres in the drawing frame, Z downwards.
"""
from math import sin, exp, pi, sqrt

# Height, half width, facial projection and half depth. A high jaw hinge
# leads into a long, straight lower cheek and a small rounded chin.
sections = [
    (96,12,16,14), (110,39,43,42), (133,58,59,61), (160,64,68,70),
    (176,64,69,71), (192,62,67,70), (204,60.5,65.5,69), (218,58,66,64),
    (228,55,65.5,58), (238,50.5,64,50), (247,44,63.4,42), (258,34,62.4,32),
    (267,23,61,23), (275,12.5,59.5,15), (279,6,57,9), (280,1.6,54,4)
]

def section(z):
    for i,(b,c) in enumerate(zip(sections,sections[1:])):
        if z<=c[0]:break
    a=sections[max(0,i-1)]
    d=sections[min(len(sections)-1,i+2)]
    span=c[0]-b[0]
    t=(z-b[0])/span
    return tuple(b[j]+(c[j]-b[j])*t*t*(3-2*t)+
                 span*t*(1-t)*((1-t)*(c[j]-a[j])/(c[0]-a[0])-t*(d[j]-b[j])/(d[0]-b[0]))
                 for j in (1,2,3))

def lids(t,side,sine=sin):
    # Shared by the painted crease, the aperture and its fitted rim.
    arc=sine(pi*t)**.91
    mid=208.2-.27*side-(4.3+.55*side)*t
    return 14+30*t,mid-(3.76+.18*side)*arc*(1.08-.12*t),mid+1.88*arc*(.76+.51*t)

def surface(x,z):
    radius,front,depth=section(z)
    r=abs(x)
    # A broad facial plane narrows at the jaw. Turn the zygoma away beyond
    # the outer eyelid, rather than hollowing out the whole orbital region.
    y=-front+depth*(1-sqrt(max(0,1-(r/radius)**(2.88-.62*min(1,max(0,(z-223)/47))))))
    def plane(h,b,w,d):return exp(-((z-h)/d)**2-((r-b)/w)**2)
    y+=.91*plane(202,28,19,8)-1.24*plane(216,34,20,11)
    y-=2.48*plane(221,0,6,15)+3.58*plane(230,0,5.4,5.8)
    y-=.94*plane(250,0,13,5)+.62*plane(254,0,7,2.8)-.43*plane(259,0,9,3)
    return y

def light_field(x,z):
    """Signed cheek and nose distances for a key on either side of the head."""
    radius=section(z)[0]
    def field(u):
        edge=radius*.76-4.7*exp(-((z-202)/11)**2)+3.1*exp(-((z-219)/8)**2)
        cheek=edge-u
        nose=max(.28*(z-216)-u,u-9+.51*max(0,z-224),217+.62*u-z,z-232+.38*u)
        return min(cheek, nose*2.2+1.9)
    return field(x),field(-x),0

def paint(out):
    import numpy as np
    from PIL import Image
    z,x=np.mgrid[96:280:1104j,-70:70:840j].astype('f')
    r=abs(x)
    canvas=np.full((*x.shape,3),[252,231,239],dtype='f')
    def glaze(color,amount):
        canvas[:]+=(np.array(color,dtype='f')-canvas)*np.clip(amount,0,1)[...,None]
    def wash(cx,cz,sx,sz):
        return np.exp(-((r-cx)/sx)**2-((z-cz)/sz)**2)
    glaze([225,196,218],.47*np.exp(-((z-124-.83*abs(x-9))/10)**2))
    glaze([236,181,166],.29*wash(53,204,14,38)+.16*wash(28,261,20,12))
    glaze([255,245,245],.48*wash(2,178,35,34)+.64*wash(13,238,22,26))
    glaze([245,142,129],.31*wash(35,213,17,5.6))
    t=np.clip((r-14)/30,0,1)
    arc=np.sin(np.pi*t).clip(0)
    _,top,bottom=lids(t,np.sign(x),lambda a:np.sin(a).clip(0))
    glaze([192,112,122],.23*wash(29,201,18,7)+.21*wash(36,207,11,4))
    glaze([238,149,123],.44*wash(17,195-.66*(r-14),7,3.4))
    glaze([255,242,227],.83*arc*np.exp(-((z-top+2.48)/1.41)**2))
    glaze([202,119,104],.5*arc*np.exp(-((z-top+4.71)/.67)**2))
    glaze([221,137,111],.42*arc*np.exp(-((z-bottom-.85)/1.5)**2))
    glaze([255,249,236],.67*wash(23,bottom+2.4,9,.57))
    glaze([255,188,28],.94*wash(40,top-2.2,5.3,2.9))
    # Apricot facet. The moving terminator is supplied by light_field.
    glaze([238,167,151],.21*np.exp(-((x-3)/5.3)**2-((z-224)/8.1)**2))
    glaze([255,253,237],.87*np.exp(-((x+1.5)/1.8)**2-((z-228)/3.8)**2))
    glaze([185,105,105],.22*wash(2.1,232.6-.32*x,1.4,.54))
    glaze([219,128,125],.32*wash(0,251.3-.053*x,10,3.2))
    glaze([255,248,240],.92*wash(0,254-.05*x,5,.59))
    glaze([204,152,155],.17*wash(0,256.7,6,.96))
    Image.fromarray(canvas.clip(0,255).astype('uint8')).save(out/'Portrait.png')

    z,x=np.mgrid[196:213:256j,12:48:512j].astype('f')
    canvas=np.full((*x.shape,3),[255,246,238],dtype='f')
    dx=x-28.4
    dy=z-205.6
    rad=np.hypot(dx,dy)
    angle=np.arctan2(dy,dx)
    glaze([148,83,55],np.clip((6.37-rad)*3,0,1))
    inside=np.clip((5.72-rad)*4,0,1)
    glaze([255,208,105],inside)
    glaze([169,82,33],inside*(.4-.35*np.tanh(dy*.67)+.095*np.sin(angle*37)+.068*np.cos(angle*67)))
    glaze([255,237,170],inside*.81*np.exp(-((rad-4.1)/1.38)**2)*np.clip(dy/2,0,1))
    glaze([100,48,36],np.clip((1.92-np.hypot(dx,dy*.75))*4,0,1))
    glaze([107,57,51],.54*np.clip((205.6-.118*dx-z)*.49,0,1))
    for xx,yy,size in [(25.7,204.5,.85),(26.8,205.45,.34),(31.2,206.47,.56),(32.6,205.94,.24)]:
        glaze([255,255,247],np.clip((size-np.hypot(x-xx,z-yy))*6,0,1))
    Image.fromarray(canvas.clip(0,255).astype('uint8')).save(out/'Honey.png')
