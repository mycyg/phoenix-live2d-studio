"""Mesh construction in the source drawing's coordinates.
Coordinates are (offset from centre, depth away from viewer, distance from top).
The Blender adapter converts millimetres to metres and flips the vertical axis.
"""
from math import sin,cos,sqrt,pi,exp,tau,asin
from pathlib import Path
import json
ROOT=Path(__file__).resolve().parents[1]
rig=json.loads((ROOT/'public/model/rig.json').read_text())
bounds={p['id']:p['bounds'] for p in rig['parts']}
sides=[(1,'.L'),(-1,'.R')]
meshes={}
bones={}
def bone(key,p,q,parent=None):
    bones[key]=p,q,parent
def add(p,q):return tuple(a+b for a,b in zip(p,q))
def sub(p,q):return tuple(a-b for a,b in zip(p,q))
def mul(p,k):return tuple(v*k for v in p)
def dot(p,q):return sum(a*b for a,b in zip(p,q))
def cross(p,q):
    x,y,z=p
    a,b,c=q
    return (y*c-z*b,z*a-x*c,x*b-y*a)
def unit(p):return mul(p,1/max(1e-10,sqrt(dot(p,p))))
def clamp(x):return min(1,max(0,x))
def smooth(x):
    t=clamp(x)
    return t*t*(3-2*t)
def mix(a,b,t):return a+(b-a)*t
def interp(path,t):
    f=clamp(t)*(len(path)-1)
    j=min(len(path)-2,int(f))
    u=f-j
    return tuple(b+.5*u*(c-a+u*(2*a-5*b+4*c-d+u*(3*(b-c)+d-a)))
                 for a,b,c,d in zip(path[max(0,j-1)],path[j],path[j+1],path[min(j+2,len(path)-1)]))
def curve(path,n):return [interp(path,i/n) for i in range(n+1)]
def blend(a,b,k):
    if k<=0:return {a:1}
    if k>=1:return {b:1}
    return {a:1-k,b:k}
def chain(value,first,*joints):
    for pos,spread,other in joints:
        if value<pos+spread:return blend(first,other,smooth((value-pos+spread)/(spread*2)))
        first=other
    return {first:1}
def project(box,p):
    x,y,r,b=box
    return (clamp((p[0]+504-x)/(r-x)),clamp((p[2]-y)/(b-y)))
def part(key):
    b=bounds[key]
    return tuple(round(a) for a in [b['x'],b['y'],b['x']+b['w'],b['y']+b['h']])

class Surface:
    def __init__(self):
        self.v,self.uv,self.w,self.faces,self.mats=[],[],[],[],[]
        self.feathers=[]
    def vert(self,p,uv,w):
        self.v.append(p)
        self.uv.append(uv)
        self.w.append({w:1} if isinstance(w,str) else w)
    def face(self,f,mat):
        self.faces.append(f)
        self.mats.append(mat)
    def join(self,k,n,mat):
        for j in range(n):
            a=k+j
            b=k+(j+1)%n
            self.face((a,a+n,b+n,b),mat(j) if callable(mat) else mat)
    def caps(self,k,n,mat):
        self.face(tuple(range(k,k+n)),mat)
        self.face(tuple(reversed(range(len(self.v)-n,len(self.v)))),mat)

def group(name,layer):
    global mesh
    mesh=meshes.setdefault(name,Surface())
    mesh.layer=layer
def loft(rows,mat,w,n=24,steps=3,box=None,relief=None,back=None):
    # Horizontal anatomical sections (height, centre X/Y, radii X/Y).
    k=len(mesh.v)
    rings=curve(rows,(len(rows)-1)*steps)
    for i,(z,x,y,rx,ry) in enumerate(rings):
        for j in range(n):
            a=tau*j/n
            p=(x+max(.1,rx)*sin(a),y-max(.1,ry)*cos(a),z)
            if relief:p=relief(p,a)
            uv=project(box,p) if box else (.5+.49*sin(a),i/(len(rings)-1))
            mesh.vert(p,uv,w(p) if callable(w) else w)
        if i:mesh.join(k+(i-1)*n,n,lambda j:back if back and cos(tau*(j+.5)/n)<0 else mat)
    mesh.caps(k,n,back or mat)
def tube(path,rad,mat,w,n=8,steps=3,flat=1,twist=0,box=None,guide=(0,1,0)):
    sampled=curve(path,steps*(len(path)-1)) if steps>1 else path
    k=len(mesh.v)
    prev=None
    for i,p in enumerate(sampled):
        t=i/(len(sampled)-1)
        d=unit(sub(sampled[min(i+1,len(sampled)-1)],sampled[max(0,i-1)]))
        u=cross(guide,d)
        if dot(u,u)<.001:u=cross((0,0,1),d)
        u=unit(u)
        if prev and dot(prev,u)<0:u=mul(u,-1)
        prev=u
        v=cross(d,u)
        r=rad(t) if callable(rad) else rad
        depth=flat(t) if callable(flat) else flat*r
        turn=twist(t) if callable(twist) else twist
        A=add(mul(u,cos(turn)),mul(v,sin(turn)))
        B=add(mul(u,-sin(turn)),mul(v,cos(turn)))
        weight=w(p) if callable(w) else w
        for j in range(n):
            a=tau*j/n
            point=add(p,add(mul(A,r*sin(a)),mul(B,-depth*cos(a))))
            uv=project(box,point) if box else (.5+.49*sin(a),t)
            mesh.vert(point,uv,weight)
        if i:mesh.join(k+(i-1)*n,n,mat)
    mesh.caps(k,n,mat)
def bead(p,r,mat,w,stretch=1,n=8):
    x,y,z=p
    loft([(z-r*stretch*cos(pi*i/6),x,y,max(.1,r*sin(pi*i/6)),max(.1,r*sin(pi*i/6))) for i in range(7)],mat,w,n,1)
def quill(path,width,mat,w,roll=0,large=False,soft=False,fit=None,label=None):
    # One continuous double-sided sheet, with an integral raised rachis.
    # The edge notches follow the same oblique direction as the painted barbs.
    start=len(mesh.v)
    first=len(mesh.faces)
    phase=abs(path[-1][0])*.173+path[-1][2]*.13+width
    bias=.15*sin(phase)+(.14 if large else .04)
    count=28 if large else 13 if soft else 14
    cuts={}
    for j in range(4 if large else 1):
        at=.45+.13*j+.051*sin(phase+j*2)
        cuts[at]=(-1 if sin(phase+j*4)<0 else 1,.072+.096*abs(sin(j+phase)))
    gap=.0028 if large else .009
    rows=sorted([i/count for i in range(count+1) if all(abs(i/count-t)>1.2*gap for t in cuts)]
                +[t+d for t in cuts for d in (-gap,0,gap)])
    xs=[-1,-.76,-.34,-.032,0,.032,.34,.76,1] if large else [-1,-.49,-.049,0,.049,.49,1]
    n=len(xs)
    for i,t in enumerate(rows):
        p=interp(path,t)
        d=unit(sub(interp(path,t+.01),interp(path,t-.01)))
        a=roll(t) if callable(roll) else roll
        u=unit(cross((sin(a),cos(a),0),d))
        v=cross(d,u)
        # Broad round-shouldered coverts, long asymmetric, pointed flight feathers.
        profile=(.17+.83*sin(pi*(.08+.74*t))**.68)*(1-t**(4.9 if soft else 2.65))**(.51 if soft else .83)
        radius=width*(.004+profile)*(1+.078*cos(phase))
        weight=w(p) if callable(w) else w
        for j,x in enumerate(xs):
            side,loss=cuts.get(t,(0,0))
            split=loss*abs(x)**2 if side*x>0 else 0
            q=x*(1-split)
            lateral=radius*q*(1+bias*q+.033*sin(phase+17*t+x))
            # The spine, the folds on either side, and the thin curled edges share vertices.
            fold=.054*abs(q)+.045*q*q+.061*q*sin(phase+4*t)
            ridge=max(0,1-abs(q)*36)
            relief=radius*fold-ridge*min(.72,width*.022)*(1-t)**.57
            sweep=radius*(.39*abs(q)**1.5+.14*q*sin(phase))*(1-.55*t)-radius*split*.73
            point=add(p,add(mul(d,sweep),add(mul(u,lateral),mul(v,relief))))
            if fit:point=fit(point,t)
            mesh.vert(point,(.5+.498*q,t+.039*sin(phase)*sin(pi*t)),w(point) if fit else weight)
            if i and j:
                b=len(mesh.v)-1
                mesh.face((b-n-1,b-1,b,b-n),mat)
    mesh.feathers.append((start,len(mesh.v),first,len(mesh.faces),path[0],label))
def links(path,w,spacing=9):
    path=curve(path,90)
    dist=0
    index=0
    for p,q in zip(path,path[1:]):
        d=sub(q,p)
        length=sqrt(dot(d,d))
        tangent=unit(d)
        normal=unit(cross((0,1,0),tangent))
        v=cross(tangent,normal)
        while dist<length:
            c=add(p,mul(tangent,dist))
            ang=.9 if index%2 else -.44
            axis=add(mul(normal,cos(ang)),mul(v,sin(ang)))
            ring=[add(c,add(mul(tangent,spacing*.63*cos(tau*j/10)),mul(axis,2.42*sin(tau*j/10)))) for j in range(11)]
            tube(ring,.94,'Gold',w,5,1,guide=cross(tangent,axis))
            index+=1
            dist+=spacing
        dist-=length

def spine(p):return chain(p[2],'Head',(279,21,'Neck'),(326,28,'Chest'),(494,70,'Spine'),(645,70,'Pelvis'))
def skeleton():
    bone('Root',(0,0,1748),(0,0,1560))
    bone('Pelvis',(0,0,756),(0,0,660),'Root')
    bone('Spine',(0,0,660),(0,0,490),'Pelvis')
    bone('Chest',(0,0,490),(0,0,329),'Spine')
    bone('Neck',(0,0,329),(0,0,268),'Chest')
    bone('Head',(0,0,268),(0,0,95),'Neck')
    bone('Locks',(0,67,180),(0,110,407),'Head')
    bone('Locks.end',(0,110,407),(0,164,714),'Locks')
    bone('Lace',(-72,2,170),(-281,46,433),'Head')
    bone('Lace.end',(-281,46,433),(-454,85,818),'Lace')
    bone('Tail',(0,67,707),(0,218,1060),'Pelvis')
    bone('Train',(0,218,1060),(0,352,1390),'Tail')
    bone('Train.end',(0,352,1390),(0,438,1612),'Train')
    for s,h in sides:
        bone('Thigh'+h,(52*s,0,754),(44*s,-31,1092),'Pelvis')
        bone('Shin'+h,(44*s,-31,1092),(44*s,36,1501),'Thigh'+h)
        bone('Hock'+h,(44*s,36,1501),(46*s,-2,1643),'Shin'+h)
        bone('Foot'+h,(46*s,-2,1643),(68*s,-127,1748),'Hock'+h)
        bone('UpperArm'+h,(92*s,0,380),(163*s,0,563),'Chest')
        bone('Forearm'+h,(163*s,0,563),(320*s,-12,733),'UpperArm'+h)
        bone('Wrist'+h,(320*s,-12,733),(377*s,24,976),'Forearm'+h)
        bone('Flight'+h,(377*s,24,976),(439*s,115,1432),'Wrist'+h)
        bone('Silk'+h,(161*s,27,567),(165*s,105,911),'UpperArm'+h)
        bone('Silk.end'+h,(165*s,105,911),(184*s,147,1322),'Silk'+h)
        bone('Temple'+h,(59*s,-48,212),(63*s,-88,386),'Head')
        bone('Temple.end'+h,(63*s,-88,386),(79*s,-130,561),'Temple'+h)
        bone('Flare'+h,(60*s,352,1390),(437*s,478,1600),'Train.end')

def skull():
    from portrait import section, surface
    group('01 • Face and ears', '01 • Dress form')
    n=144
    levels=list(range(96,180,3))+list(range(180,281))
    for i,z in enumerate(levels):
        radius,front,depth=section(z)
        for j in range(n):
            a=tau*j/n
            x=radius*sin(a)
            if cos(a)>1e-6:
                y=surface(x,z)
                uv=(.5+x/140,(z-96)/184)
            else:
                y=depth-front-depth*cos(a)
                uv=(.5+x/140,(z-96)/184) if abs(cos(a))<1e-6 else (.5,.38)
            mesh.vert((x,y,z),uv,'Head')
        if i:mesh.join((i-1)*n,n,lambda j:'Portrait' if cos(tau*(j+.5)/n)>0 else 'Skin')
    mesh.caps(0,n,'Skin')

    for s,h in sides:
        loft([(196,s*69,0,3,2),(201,s*69,-2,7,6),(210,s*65,0,8,6),
              (220,s*61,-1,4,3),(223,s*61,0,1,1)],'Ear'+h[1],'Head',16,3,part('ear_'+h[1]),back='Skin')

def head():
    from portrait import surface, lids
    group('01 • Eyes, lashes and lips', '02 • Expression')
    # Tapered strokes follow the same sculpt as the eye, including the temple turn.
    def stroke(fn,mat,lift,side=1,steps=36):
        for i in range(steps+1):
            t=i/steps
            x,z,r=fn(t)
            x*=side
            for dz in (-r,r):
                y=surface(x,z+dz)-(lift(t) if callable(lift) else lift)
                mesh.vert((x,y,z+dz),(.5,t),'Head')
            if i:
                f=len(mesh.v)-1
                q=(f-3,f-2,f,f-1)
                mesh.face(q if side==1 else q[::-1],mat)

    for s,h in sides:
        for i in range(49):
            t=.0005+.999*i/48
            x,top,bottom=lids(t,s)
            for j in range(9):
                u=j/8
                z=mix(top,bottom,u)
                y=surface(s*x,z)-.32-.63*sin(pi*u)*sin(pi*t)
                mesh.vert((s*x,y,z),((x-12)/36,(z-196+.49*s)/17),'Head')
                if i and j:
                    f=len(mesh.v)-1
                    q=(f-10,f-9,f,f-1)
                    mesh.face(q if s==1 else q[::-1],'Honey')
        def lid(t,kind):
            x,top,base=lids(t,s)
            arc=max(0,sin(pi*t))
            if kind=='fold':return x,top-1.5-3.24*arc,.025+.132*arc**.55
            if kind=='rim':return x,base,.03+.19*arc**.67
            if kind=='leaf':return x,top-1.47,.04+2.38*arc**.57*t**1.8
            return x,top-.15,.048+(.23+.98*t)*arc**.65
        for kind,mat,lift in [('fold','Sepia',.28),('rim','Sepia',.6),('leaf','Gilt',.73),('lid','Ink',.94)]:
            stroke(lambda t:lid(t,kind),mat,lift,s,48)
        # A long S sweep leaves the skin at the outer corner. Flattened, fine filaments
        # remain visible edge-on and end in a point rather than a row of beads.
        for j in range(6):
            t=.51+.076*j
            x,z,_=lids(t,s)
            y=surface(s*x,z)-1.14
            reach=[4,6.5,9,11,14,18][j]
            rise=[2.2,3.9,5.6,4.9,3.7,2.3][j]
            path=[(s*x,y,z),(s*(x+reach*.28),y-1.4,z-.38),
                  (s*(x+reach*.66),y-7.9,z-rise*.31),(s*(x+reach),y-11,z-rise)]
            tube(path,lambda u:.035+(.53+.059*j)*(1-u**1.55),
                 'Ink' if j in (1,5) else 'Gilt','Head',7,5,.34)
            if j in (4,5):
                tube([(px,py-.38,pz-.33) for px,py,pz in path],lambda u:.028+.61*(1-u**1.45),
                     'Gilt','Head',6,5,.5)
        for j in range(7):
            t=.34+.096*j
            x,_,z=lids(t,s)
            y=surface(s*x,z)-.6
            length=1.14+1.68*sin(j*.44)+.54*cos(j*2.45)
            tube([(s*x,y,z-.16),(s*(x+t),y-.74,z+length*.53),
                  (s*(x+length*t*1.3),y-.85,z+length)],lambda u:.033+(.23+.29*t)*(1-u),
                 'Ink' if j%3 else 'Sepia','Head',5,3,.46)
        def brow(t):
            return 11+36*t,186.3-4.1*sin(pi*t)-.67*s*(1-t)-.91*t,.04+1.19*sin(pi*t)**.65*(1.33-.85*t)
        stroke(brow,'Brow',.4,s)
        for j in range(3):
            def filament(t):
                x,z,w=brow(.04+.91*t)
                return x,z+w*(j-1)*.81-.45*(1-t),.028+.092*sin(pi*t)
            stroke(filament,'Sepia' if j==2 else 'Pearl',.51,s)
    def lips(t):
        x=22*t-11
        z=250.6-.042*x+1.18*sin(pi*t)+.12*sin(t*tau*1.48)
        return x,z,.042+.37*sin(pi*t)**.54+.17*exp(-((t-.86)/.13)**2)
    stroke(lips,'Rose',.34)
    hair()
    lacework()
    tilt_portrait()

def hair():
    # A continuous combed crown with one recessed off-centre seam. The hem
    # returns underneath the hairline and disappears behind the side curtains.
    group('02 • Swept crown', '03 • Hair')
    n=144
    for i in range(52):
        t=min(1,i/48)
        under=smooth((i-48)/3)
        for j in range(n):
            a=tau*j/n
            b=min(a,tau-a)
            side=1 if j<n//2 else -1
            edge=.85+.72*min(1.19,b)-.065*sin(3*b)*side+.55*smooth((b-1.28)/1.30)
            edge-=.21*exp(-((b-1.49)/.32)**2)
            theta=.002+t*edge-.031*under
            seam=exp(-((sin(a)*sin(theta))/.044)**2)*smooth(cos(a)*1.6)
            r=sin(theta)*(1-.12*under)
            az=a+.129*smooth(cos(a))
            x=74*r*sin(az)
            y=4-86*r*cos(az)+1.15*seam
            z=184-(100-1.8*seam+2*under)*cos(theta)
            mesh.vert((x,y,z),(.5+side*b/tau,t),'Head')
        if i:mesh.join((i-1)*n,n,'Crown')
    mesh.face(tuple(range(n)),'Crown')

    def lock(rows,w,mat='Silver',flip=1,fit=False):
        # Centre and transverse half-vector of each section, in millimetres.
        # Curl the web around the temple and turn it edge-on at the shoulder.
        # The section stays shallow, even at a wide root.
        steps=(len(rows)-1)*7
        cols=(-1,-.96,-.78,-.42,0,.42,.78,.96,1)
        samples=curve(rows,steps)
        for i,row in enumerate(samples):
            c,d=row[:3],row[3:]
            tangent=sub(samples[min(i+1,steps)][:3],samples[max(0,i-1)][:3])
            face=mul(unit(cross(d,tangent)),flip)
            camber=min(2.65,sqrt(dot(d,d))*.17)
            for j,u in enumerate(cols):
                p=add(add(c,mul(d,u)),mul(face,camber*(1-u*u)))
                if fit and p[2]<260:
                    # Keep every edge of the foreground ribbon above the crown.
                    centre=(0,4,184)
                    v=sub(p,centre)
                    radius=sqrt(sum((a/b)**2 for a,b in zip(v,(74,86,100))))
                    k=1.015+.017*(1-u*u) if fit=='temple' else 1.004+.005*(1-u*u)
                    lift=max(0,k/radius-1)*smooth((260-p[2])/64)
                    p=add(p,mul(v,lift))
                mesh.vert(p,((1+u)*.5,i/steps),w(p))
                if i and j:
                    b=len(mesh.v)-1
                    f=(b-10,b-9,b,b-1)
                    mesh.face(f if flip>0 else f[::-1],mat)

    for s,h in sides:
        group('02 • Temple tresses'+h, '03 • Hair')
        def wt(p):return chain(p[2],'Head',(248,46,'Temple'+h),(385,72,'Temple.end'+h))
        # Wide sweep over one temple, a shorter tucked lock on the open side.
        if s<0:
            path=[(8,-49,104,0,13,-9),(-9,-55,108,-3,19,-12),
                  (-33,-59,132,-8,18,-15),(-49,-55,166,-10,13,-7),
                  (-57,-45,207,-8,10,-3),(-56,-48,254,-9,11,1),
                  (-54,-57,303,-8,10,4),(-59,-85,348,-9,8,2),
                  (-81,-102,389,-10,4,-5),(-95,-113,433,-7,-2,-5),
                  (-87,-107,474,-5,-2,0),(-59,-96,521,-.2,0,0)]
        else:
            path=[(8,-49,104,0,13,-9),(26,-57,118,4,11,-9),
                  (48,-51,149,6,9,-7),(59,-39,185,6,9,-5),
                  (62,-32,219,6,9,0),(63,-37,262,6,7,4),
                  (59,-57,311,5,7,5),(64,-86,362,6,6,4),
                  (76,-103,411,5,3,0),(79,-111,451,3,1,0),
                  (66,-102,485,.2,0,0)]
        lock(path,wt,flip=s,fit='temple')
        # Independent inside points and the outward turn over the collar.
        path2=[(s*37,-33,122,1,s*3,-s),(s*59,-30,149,3,s*10,-3*s),
               (s*68,-26,178,4,s*12,-4*s),(s*68,-27,211,5,s*13,0),
               (s*67,-25,256,7,s*9,2*s),(s*64,-45,312,8,s*7,5*s),
               (s*78,-73,367,8,s*4,3*s),(s*102,-85,416,7,1,-2*s),
               (s*112,-78,454,4,-3*s,1),(s*(88+10*s),-82,505+27*s,.12,0,0)]
        lock(path2,wt,fit=True)
        # Loose hair leaves its parent section after the brow, not at the part.
        paths=[[(-26,-64,129),(-44,-67,174),(-49,-65,221),(-43,-61,253),
                (-36,-56,278),(-39,-53,301)],
               [(-60,-41,198),(-62,-44,260),(-69,-74,342),(-104,-96,396),
                (-110,-110,429),(-95,-112,467)]] if s<0 else [
               [(39,-58,140),(55,-55,178),(57,-48,216),(53,-48,260),
                (51,-61,293),(57,-76,320)],
               [(64,-37,234),(69,-48,282),(68,-70,333),(82,-98,389),(89,-113,439),(76,-110,470)]]
        for j,p in enumerate(paths):
            tube(p,lambda t:.028+(.43+.58*j)*sin(pi*t)**.72,'Silver',wt,6,8,.28)
        tube([(8,-40,102),(8+5*s,-46,95),(7+17*s,-47,99),
              (s*44,-43,114),(s*67,-30,151)],lambda t:.02+.24*sin(pi*t),'Pearl','Head',5,9)

    group('03 • Cascade and underlayers', '03 • Hair')
    def fall(p):return chain(p[2],'Head',(245,56,'Locks'),(413,99,'Locks.end'))
    # Inner drape joins the nape to the back. Broader outer panels separate
    # as they fall, with deliberately unequal lengths and a common wind arc.
    for tier,count in enumerate((9,10)):
        for i in range(count):
            f=2*(i+.5)/count-1
            a=abs(f)
            phase=i*2.4+1.9*tier
            sway=sin(phase)
            end=738-107*a*a-38*tier+58*sway+16*cos(phase*.72)
            def section(x,y,z,r,turn=0):
                return (x,y,z,r,-r*turn,0)
            d=20*tier
            path=[section(f*52,48-30*a*a,132,8,f),
                  section(f*70,68-49*a*a+d*.6,187,11,1.9*f),
                  section(f*78,81-51*a*a+d,266,13,1.7*f),
                  section(f*104+7*sway,99-35*a*a+d,340,17,.82*f),
                  section(f*132+14*sway,125-27*a*a+d,412,22,.55*f),
                  section(f*172+14*sway,140-21*a*a+d,440+(end-440)*.47,23,.39*f+.21*sway),
                  section(f*(201+30*a)+19*sway,159-24*a*a+d+9*cos(phase),end-58,11,.57*sway),
                  section(f*(203+39*a)+30*sway-8,158+d+24*cos(phase),end,.15)]
            if tier:
                # Roll from the back of the crown into the long drape. Stagger
                # the buried starts and keep the part itself free of bumps.
                a=f*1.34
                def back(z,angle,width):
                    r=sqrt(max(0,1-((184-z)/100)**2))
                    return (73*r*sin(angle),4+85*r*cos(angle),z,
                            width*cos(angle),-width*1.16*sin(angle),0)
                path[:3]=[back(99+7*sway,a*.73,2.2),back(133+6*sway,a*.92,9.1),
                          back(183,a,12.8),section(f*79,101-51*abs(f)**2.65,267,14,1.68*f)]
            lock(path,fall,'Silver' if tier else 'SilkShade',-1,fit=bool(tier))
    for s,h in sides:
        # One smooth side panel follows the ear and trails clear of the cuff.
        lock([(s*19,-18,94,1,4*s,-2*s),(s*48,-15,112,3,14*s,-5*s),
              (s*65,-7,144,3,19*s,-6*s),(s*73,4,174,0,18*s,-6*s),
              (s*72,22,205,-3,14*s,-4*s),(s*72,22,245,-2,14*s,0),
              (s*75,23,295,4,16*s,0),
              (s*88,47,335,10,18*s,-8*s),(s*119,79,396,14,8*s,-4*s),
              (s*153,94,464,14,5*s,0),(s*192,107,545,8,3*s,0),
              (s*(231+15*s),125,611+29*s,.15,0,0)],fall,fit=True)
        for j in range(3):
            tube([(s*67,20,178),(s*79,49,307),(s*(142+7*j),82,446),
                  (s*(205+17*j),106+j*8,527+17*j),(s*(275+9*j),130+11*j,587+34*j),
                  (s*(305-21*j),129+11*j,620+39*j)],
                 lambda t:.035+sin(pi*t)**.81*(j+1)*.43,'Silver',fall,6,6,.39)

def lacework():
    group('04 • Braided filigree and lace', '06 • Brocade and lace')
    def lace(p):return chain(p[2],'Head',(186,34,'Lace'),(412,85,'Lace.end'))
    for j,path in enumerate([[(-76,1,170),(-109,28,243),(-205,59,325),(-331,77,412),(-398,86,487),(-441,80,564)],
                   [(-76,2,170),(-109,21,286),(-212,48,414),(-328,87,535),(-422,119,674),(-454,141,816)]]):
        cycles=14+4*j
        def weave(t,x,d):
            p=interp(path,t)
            tangent=unit(sub(interp(path,t+.001),interp(path,t-.001)))
            return add(p,add(mul(unit(cross((0,1,0),tangent)),x*sin(pi*t)**.5),(0,d,0)))
        for f in range(3):
            tube([weave(i/180,2*cos(i*.83+tau*f/3),2*sin(i*.83+tau*f/3)) for i in range(181)],1.25,
                 'Pearl' if f else 'Shaft',lace,5,1)
        for i in range(cycles):
            for r in [1,.64]:
                tube([weave((i+k/12)/cycles, (14+8*j)*sin(pi*k/12)**1.1*r,1.5*cos(k*.53)) for k in range(13)],
                     1.14,'Pearl',lace,5,1)
            p=weave((i+.5)/cycles,11+7*j,0)
            bead(p,1.8,'Pearl',lace(p),1,6)
    bead((-76,0,172),5,'Gold','Head')

def tilt_portrait():
    # A slight resting tilt shared by the roots, face and falling strands.
    # Ease out along hanging locks without changing the skeleton or its motion.
    for name,part_mesh in meshes.items():
        if name[:2] not in ('01','02','03','04'):continue
        for i,(x,y,z) in enumerate(part_mesh.v):
            tilt=-.062*(1-smooth((z-263)/184))
            part_mesh.v[i]=(x*cos(tilt)-(z-259)*sin(tilt),y,259+x*sin(tilt)+(z-259)*cos(tilt))

def foundation():
    skull()
    group('05 • Neck and fitted underdress', '01 • Dress form')
    def sculpt(p,a):
        x,y,z=p
        if cos(a)>0:
            y-=cos(a)**.65*(23+13*exp(-((abs(x)-49)/39)**2))*exp(-((z-449)/49)**2)
        return x,y,z
    torso=[(248,0,3,22,24),(276,0,4,24,26),(305,0,3,25,27),(321,0,2,35,31),
          (335,0,1,66,39),(346,0,0,102,43),(375,0,0,108,52),(410,0,0,96,59),
          (449,0,0,93,61),(492,0,0,85,58),(535,0,1,73,51),(577,0,3,65,47),
          (612,0,4,74,55),(657,0,5,98,65),(705,0,4,111,70),(740,0,3,108,65),
          (761,0,0,66,52),(781,0,0,29,33),(784,0,0,18,20)]
    chest=curve(torso,(len(torso)-1)*3)
    loft(torso,'Porcelain',spine,64,3,(376,248,632,795),sculpt)
    legs(base=True)
    wings(base=True)
    return chest,sculpt

def body(chest,sculpt):
    group('06 • Ivory bodice', '04 • Bodice and hip feathers')
    for j in range(38):
        a=tau*j/38
        x=sin(a)
        y=-cos(a)
        start=734-83*abs(x)**.8-26*max(y,0)
        end=793-70*abs(x)**1.4+6*sin(2.39*j)
        quill([(104*x,66*y+2,start),(112*x,72*y+1,mix(start,end,.36)),
               (117*x,69*y+1,mix(start,end,.7)),(118*x,64*y+1,end)],
              16,'Ivory' if j%4 else 'Cloud','Pelvis',a,soft=True,label='Yoke')
    for s,h in sides:
        # Fit three overlapping fans to the actual ribcage instead of bending the
        # distal ends back through the skin. Lift the tips away from the body.
        def fitted(p,t):
            x,y,z=p
            for r,l in zip(chest,chest[1:]):
                if l[0]>=z:break
            _,_,cy,rx,ry=[mix(b,c,clamp((z-r[0])/(l[0]-r[0]))) for b,c in zip(r,l)]
            a=asin(min(.994,abs(x)/rx))
            skin=sculpt((x,cy-ry*cos(a),z),a)[1]
            return x,skin+min(y,-1.7)-1.4*t*t,z
        for level,count in enumerate((10,9,8)):
            for j in range(count):
                f=j/(count-1)
                x=82-6*f+2*level
                z=462+9*level+6*f
                angle=1.66*f+.22*level
                xe=79-(55-7*level)*sin(angle)+2.2*sin(j*2.3+level)
                ze=456-70*cos(angle)+level*7+3*sin(j*3+level)
                lift=-2.4-3.1*level-.46*j
                quill([(s*x,lift+2,z),(s*mix(x,xe,.44),lift,mix(z,ze,.39)-5),
                       (s*xe,lift-3,ze)],9.1-level*.52,
                      'Cloud' if (j+level)%6==0 else 'Ivory',spine,fit=fitted,label="Breast"+h)
        for i in range(14):
            t=i/13
            z=465+158*t
            r=78-20*sin(pi*t*.78)
            quill([(s*r,-4,z),(s*(r-10),-5,z+18),
                   (s*(r-24-7*cos(t*4)),-8,z+32+5*cos(i*2.16))],9.4,
                  'Ivory' if i%5 else 'Cloud',spine,fit=fitted,label="Waist"+h)
        for j in range(3):
            for i in range(6):
                t=i/5
                x=60+37*t+6*j
                z=586+81*t+22*j
                quill([(s*x,-26,z),(s*(x-10),-51,z+37),
                       (s*(x-41+8*j),-68,z+64+6*cos(2.54*i+j))],12,'Ivory' if (j+i)%4 else 'Cloud',spine,s*(.28+.28*t),label="Waist"+h)
        group('07 • Hip fans'+h, '04 • Bodice and hip feathers')
        for i in range(18):
            t=i/17
            x=54+123*t
            y=-75+103*t*t-7*(i%2)
            quill([(s*(85+9*t),-23,652),(s*(109+6*t),y,724),
                   (s*(x+16),y-4,777+31*sin(t*pi)),(s*x,y-7,778+81*sin(t*pi)-56*t**4+29*(i%2)+7*sin(i*2.68))],13,
                  'Ivory' if i<7 else 'Cloud',lambda p:blend('Pelvis','Thigh'+h,.68*smooth((p[2]-725)/106)),s*(.24+t*.63),label='Hip'+h)
        group('06 • Ivory bodice', '04 • Bodice and hip feathers')
    for j in range(3):
        for s,h in sides:
            quill([(s*(65-j*5),-65,688+12*j),(s*34,-70-2*j,719+13*j),
                   (s*7,-71-2*j,749+13*j),(-s*6,-59-2*j,759+13*j)],11,'Ivory','Pelvis',s*.24,label='Yoke'+h)

def legs(base=False):
    from tarsus import stage, scute_uv
    for s,h in sides:
        def weight(p):return chain(p[2],'Pelvis',(753,62,'Thigh'+h),(1092,52,'Shin'+h),
                                  (1501,44,'Hock'+h),(1643,34,'Foot'+h))
        rows=[(688,54*s,2,38,48),(721,57*s,2,52,60),(762,65*s,-1,54,65),
              (827,66*s,-6,54,61),(889,65*s,-11,52,56),(964,59*s,-18,44,48),
              (1039,48*s,-25,36,39),(1086,44*s,-31,33,35),(1116,44*s,-27,31,34),
              (1149,49*s,-20,29,31),(1185,53*s,-10,30,33),(1224,56*s,0,34,36),
              (1253,56*s,9,35,37),(1296,54*s,15,31,32),(1340,51*s,22,23,25),
              (1418,47*s,29,14,16),(1473,44*s,34,13,14),(1500,44*s,36,16,19),
              (1523,44*s,34,13,15),(1575,44*s,19,13,14),(1623,46*s,4,19,23),
              (1643,46*s,-6,24,30),(1655,47*s,-12,21,26),(1667,48*s,-17,9,12)]
        rings=curve(rows,5*(len(rows)-1))
        def section(z):
            for b,c in zip(rings,rings[1:]):
                if c[0]>=z:break
            return [mix(l,r,clamp((z-b[0])/(c[0]-b[0]))) for l,r in zip(b,c)]
        def point(row,a,e=0):
            z,x,y,r,d=row
            crest=max(0,cos(a))**8*smooth((z-1078)/125)*(1-smooth((z-1350)/133))
            return x+s*(r+e)*sin(a),y-(d+e+1.6*crest)*cos(a),z
        if base:
            group('08 • Thigh to tarsus'+h, '01 • Dress form')
            n=48
            for i,row in enumerate(rings):
                for j in range(n):
                    a=s*tau*j/n
                    p=point(row,a)
                    mesh.vert(p,(.5+.49*sin(a),(p[2]-688)/980),weight(p))
                if i:mesh.join((i-1)*n,n,'Leg')
            mesh.caps(0,n,'Leg')
            continue
        group('09 • Imbricated scutes'+h, '08 • Scales and talons')
        z=1097
        rank=0
        while z<1642:
            _,cx,cy,rx,ry=section(z)
            step=mix(5.6,rx*.36+3.8,smooth((z-1120)/100))
            count=18 if z<1140 else 14 if z<1189 else 10 if z<1360 else 8
            for j in range(count):
                phase=rank*2.39+j*7.93
                a=tau*(j+.49*(rank%2)+.082*sin(phase))/count+.1*sin(z*.056)
                amount=clamp(stage(z,a)+.065*sin(phase))
                if amount<.04:continue
                # Fine, partially inset buds broaden into staggered shields. At the
                # hock the anterior plates widen, the lateral ones stay small.
                front=max(0,cos(a))**4*smooth((z-1340)/125)
                spread=(.76+.49*smooth(amount*2.8)+.17*front)*pi/count
                start=z+step*(.11*sin(phase)+.17*cos(3*a))
                for row in range(5):
                    t=row/4
                    for col in range(7):
                        u=s*(col/3-1)
                        theta=a+spread*u*(1-.19*(1-t)**2-.1*t**4)
                        zz=start+step*(1.53*t-.42*abs(u)**1.65*t+.19*u*sin(a*2+z*.017))
                        relief=(.16+.92*t+.49*(1-u*u)*sin(t*pi)-.34*u*u)*(.52+.66*amount)
                        e=mix(-.66,relief,smooth((amount+.11)/.44))-.33*(1-t)**2
                        p=point(section(zz),theta,e)
                        mesh.vert(p,scute_uv(u,t,clamp(amount+.032*sin(phase))),weight(p))
                        if row and col:
                            f=len(mesh.v)-1
                            mesh.face((f-8,f-1,f,f-7),'Scute')
            rank+=1
            z+=step
        group('10 • Four hooked talons'+h, '08 • Scales and talons')
        for i,(dx,reach,hook) in enumerate([(-24,-100,-7),(33,-140,8),(72,-81,26),(-22,90,-12)]):
            r=1 if i<3 else -1
            pts=[(46*s,-1,1632),((47+dx*.26)*s,reach*.29,1667),
                 ((46+dx*.64)*s,reach*.69,1680 if i>=2 else 1696),
                 ((46+dx)*s,reach,1693 if i>=2 else 1709)]
            def radius(t):return 13.6-5.6*t+1.42*cos(t*4*pi)+1.46*exp(-((t-.91)/.12)**2)
            tube(pts,radius,'Digit',weight,16,8,guide=(0,0,1))
            # Short shields across the dorsal surface leave a flexible sole.
            plates=[9,12,10,8][i]
            for j in range(plates):
                for row in range(5):
                    v=row/4
                    for col in range(9):
                        u=col/4-1
                        t=clamp(.038+.935*(j+v*1.33-.36*u*u+.09*u*sin(j))/plates)
                        p=interp(pts,t)
                        d=unit(sub(interp(pts,t+.006),interp(pts,t-.006)))
                        across=unit(cross((0,0,1),d))
                        up=cross(across,d)
                        angle=u*(1.57+.12*sin(j))+.12*sin(j*2.7)
                        e=radius(t)+(.23+1.93*v+.59*sin(pi*v))*(1-.84*u**4)
                        q=add(p,add(mul(across,e*sin(angle)),mul(up,e*cos(angle))))
                        mesh.vert(q,scute_uv(u,v,.94-.06*cos(j*2.37)),weight(p))
                        if row and col:
                            f=len(mesh.v)-1
                            mesh.face((f-10,f-1,f,f-9),'Scute')
            x,y,z=pts[-1]
            tube([interp(pts,.938),pts[-1],(x+hook*s*.52,y-15*r,z+6),
                  (x+hook*s,y-29*r,z+20),(x+hook*s*1.13,y-34*r,1740),
                  (x+hook*s*1.06,y-30*r,1747),(x+hook*s*.69,y-15*r,1740)],
                 lambda t:.14+9.37*(1-t**1.36)**1.52,'Horn','Foot'+h,14,5,1.06,guide=(1,0,0))
        group('11 • Leg chains'+h, '07 • Jewellery')
        path=[(105*s,-48,696),(123*s,-65,823),(137*s,-68,1027),
              (146*s,-45,1204),(115*s,-23,1335),(61*s,18,1410)]
        links(path,weight)
        for p in (path[0],path[-1]):bead(p,5.8,'Gold',weight(p))

def wings(base=False):
    for s,h in sides:
        def loc(coords):return [(x*s,y,z) for x,y,z in coords]
        def arm(p):return chain(p[2],'Chest',(359,22,'UpperArm'+h),(559,53,'Forearm'+h))
        def fan(p):
            # Blend short coverts into the elbow before the wrist rotates.
            return chain(p[2],'UpperArm'+h,(559,53,'Forearm'+h),
                         (701,54,'Wrist'+h),(975,105,'Flight'+h))
        def silk(p):return chain(p[2],'UpperArm'+h,(608,65,'Silk'+h),(913,108,'Silk.end'+h))
        if base:
            group('12 • Shoulder and elbow'+h, '01 • Dress form')
            loft([(341,s*93,0,6,14),(348,s*98,0,21,28),(369,s*102,0,29,34),(402,s*104,1,30,35),
                  (452,s*113,1,27,29),(509,s*137,0,24,26),(552,s*157,0,25,27),(572,s*166,0,26,26),
                  (589,s*175,0,18,17)],'Skin',arm,24,3)
            tube(loc([(157,1,547),(171,-1,574),(211,-6,621),(265,-9,685),(319,-12,732),
                      (342,-8,772)]),lambda t:24+4*sin(pi*t)-12*t**5,'Silver',arm,20,4)
            continue
        group('12 • Shoulder coverts'+h, '05 • Wing plumage')
        for j in range(4):
            for i in range(5):
                a=(i-2)*.6
                z=430+24*j+7*sin(i)
                x=104+(z-420)*.42
                P=(x+26*sin(a),-27*cos(a),z)
                quill(loc([P,add(P,(10,-3,32)),add(P,(24+6*sin(a),-2,63))]),10,'Ivory',arm,s*a,soft=True)
        # A narrow row wraps over the leading edge between the cuff and wrist.
        for j in range(9):
            t=j/8
            x=190+119*t
            z=596+116*t
            for side in (-1,1):
                reach=59-9*t+7*cos(3.2*j)
                quill(loc([(x+12,-8,z-14),(x+29,-8+10*side,z-1),
                           (x+40,-8+24*side,z+18),(x+reach,-9+33*side,z+39+5*sin(j))]),
                      12,'Ivory' if j%4 else 'Cloud',fan,s*side*.86,soft=True)
        group('13 • Axillary down'+h, '05 • Wing plumage')
        for i in range(11):
            t=i/10
            x=95+46*t
            quill(loc([(x,23,411+134*t),(x-18,33,469+122*t),(x-31+37*t,44,544+196*t),
                       (x-53+52*t,59,600+229*t)]),19+6*t,'Cloud',lambda p:blend('Chest','UpperArm'+h,.35+.65*t),s*.35,soft=True)
        # Two staggered ranks. The outside feathers sit behind the wrist.
        for outer in (False,True):
            group(('15 • Vermilion outer primaries' if outer else '14 • Honey inner primaries')+h, '05 • Wing plumage')
            plumes=[(231,1127),(257,1190),(286,1228),(322,1358),(374,1319),(425,1453),(496,1416)] if outer else [
                    (154,883),(169,933),(179,967),(202,992),(216,1040),(230,1113),(247,1086)]
            for j,(end,z) in enumerate(plumes):
                t=j/(len(plumes)-1)
                x=246+71*t if outer else 165+97*t
                y=10+37*(1-t) if outer else 59+24*(1-t)
                r=34+9*sin(pi*t) if outer else 23
                start=699+41*t if outer else 650+74*t
                quill(loc([(x,y,start),(mix(x,end,.32)+11,y+30,mix(start,z,.32)),
                           (mix(x,end,.68)+13*sin(t*3.5),y+48+27*t+9*sin(j*2),mix(start,z,.69)),(end,y+70+52*t+11*cos(2.3*j),z)]),
                      r,'Sunset' if outer else 'Amber',fan,lambda u:s*(.32-.58*t+.22*sin(u*4)+.13*sin(j*1.92+u)),True)
        group('16 • Secondary fan'+h, '05 • Wing plumage')
        for i in range(18):
            t=i/17
            x=154+169*t
            z=611+105*t
            xe=124+262*t+4.3*cos(2.1*i)
            ze=851+139*t-46*sin(t*pi*1.43)+16*sin(i*2.3)+11*cos(i*.74)
            quill(loc([(x,12,z),((xe+x)/2+4,-4,z+109),(xe,8+25*t,ze)]),
                  16+7*t,'Cloud' if i%4!=1 else 'Ivory',fan,s*((t-.4)*.6+.17*sin(i*3.4)),False,True)
        for i in range(3):
            quill(loc([(299+11*i,6,706),(351,-5,780),(412-8*i,19,878+66*i)]),17,'Ivory',fan,-s*.4)
        # Dorsal and ventral coverts; the two sides use different rows and depth.
        for back in (False,True):
            group(('18 • Dorsal coverts' if back else '17 • Lesser and greater coverts')+h, '05 • Wing plumage')
            sign=1 if back else -1
            for j in range(5):
                count=[16,15,16,13,12][j]
                for i in range(count):
                    t=(i+.33*(j%2))/(count-.67)
                    phase=i*2.39+j*1.17+back*.57
                    x=153+155*t+3*sin(phase)
                    z=555+139*t+4*cos(phase)
                    depth=sign*(15+7*j+2.3*sin(phase))+(-2 if back else -9)
                    if back:depth+=61-4*j
                    xe=x+66*t-5*j+9*sin(phase)-18*cos(3*t)+11*sin(j*1.5)
                    ze=z+274-46*j-35*sin(t*pi)+13*sin(i*.77+j)+13*back+13*cos(phase)
                    quill(loc([(x,sign*18,z),(x+16*t+3*sin(phase),depth,z+57-10*j),
                               (mix(x,xe,.62)+6*sin(phase),depth+sign*7,mix(z,ze,.73)),(xe,depth+sign*(6+4*cos(phase)),ze)]),
                          15.9-j*.92+1.2*sin(phase),'Cloud' if (i+j*2)%6==0 or (back and j==0) else 'Ivory',
                          fan,s*((t-.6)*.55+.25*sin(phase)),soft=True)
        group('19 • Embroidered silk'+h, '06 • Brocade and lace')
        # A flared, diagonally cut cuff that surrounds the joint.
        k=len(mesh.v)
        n=16
        for j in range(9):
            t=j/8
            for i in range(n):
                a=i*tau/n
                r=33+32*t*t+13*cos(4*a+t*.95)*t
                x=168+sin(a)*r-8*t
                z=649-116*t-38*sin(a)+14*sin(a*3+.4)*t
                p=(s*x,-cos(a)*(r*.78+12),z)
                mesh.vert(p,(.5+.49*sin(2*a),1-t),arm(p))
            if j:mesh.join(k+(j-1)*n,n,'Brocade')
        rim=mesh.v[-n:]
        tube(rim+[rim[0]],1.2,'Shaft',arm,7,1,guide=(0,0,1))
        path=loc([(150,41,564),(125,73,719),(132,104,882),(166,117,1024),
                  (203,147,1142),(191,153,1239),(175,161,1327)])
        tube(path,lambda t:33*(1-.97*t**6),'Brocade',silk,16,6,lambda t:3+6*sin(pi*t),
             lambda t:s*(.7*sin(11*t)+t*3))
        group('20 • Wing chains'+h, '07 • Jewellery')
        tether=fan
        for path in [loc([(103,-22,480),(137,-80,585),(178,-64,655),(224,-68,688),
                          (283,-68,703),(315,-57,694)]),
                     loc([(148,-53,623),(169,-64,710),(213,-64,784),(273,-64,821),(326,-56,820),(351,-26,771)])]:
            links(path,tether)
            for p in (path[0],path[-1]):bead(p,5,'Gold',tether(p))
        # Plated wrist cap and recurved dewclaw attach both ends of the chains.
        group('20 • Wrist coverts'+h, '05 • Wing plumage')
        for j in range(4):
            q=8*j
            quill(loc([(287+q,-24,693),(305+q,-43,722),(316+q,-44,755),
                       (319+q,-32,802-7*j)]),11,'Ivory',fan,s*.44)
        group('20 • Spur settings'+h, '07 • Jewellery')
        tube(loc([(301,-37,692),(314,-55,697),(327,-42,710)]),3.1,'Gold',fan)
        tube(loc([(336,-35,761),(349,-28,773),(351,-9,786)]),3,'Gold',fan)
        for i in range(3):
            tube(loc([(308+i*7,-49,742),(315+i*6,-60,763),(326+i*3,-65,784),
                      (332,-66,792+8*i)]),lambda t:(1-t)*6+.19,'Copper',fan,8,4)
        bead((315*s,-54,748),6,'Gold',fan((315*s,-54,748)))

def tail():
    def train(p):return chain(p[2],'Pelvis',(729,47,'Tail'),(1054,118,'Train'),(1390,110,'Train.end'))
    group('21 • Central train', '09 • Train and fire')
    quill([(0,60,693),(0,186,954),(0,262,1216),(0,338,1455),(0,385,1608)],56,'Train',train,0,True)
    for s,h in sides:
        def flare(p):
            if p[2]<1330:return train(p)
            return blend('Train.end','Flare'+h,smooth((abs(p[0])-76)/224))
        group('22 • Champagne train'+h, '09 • Train and fire')
        for i in range(6):
            t=(i+1)/6
            end=32+348*t**1.7
            quill([(s*16*t,60,682),(s*(22+49*t),150+t*47,867),
                   (s*(31+63*t),246+t*72,1115),(s*(33+124*t),332+t*72,1378),
                   (s*(44+194*t**1.47),397+t*53,1558),(s*end,436+43*t,1604+23*t**3)],
                  35+10*t,'Train',flare,lambda u:s*(.39*t-.5*u),True)
        group('23 • Cascading tail swords'+h, '09 • Train and fire')
        quill([(s*46,68,717),(s*74,178,943),(s*95,311,1195),(s*146,387,1370),
               (s*209,418,1482),(s*306,431,1582),(s*395,458,1619),(s*458,469,1585)],
              27,'Train',flare,lambda u:s*(.7-u*.72),True)
        quill([(s*52,91,716),(s*110,205,1034),(s*146,272,1240),(s*217,326,1415),
               (s*312,380,1506)],17,'Amber',flare,s*.23,True)
        group('24 • Dorsal saddle'+h, '09 • Train and fire')
        for i in range(10):
            t=i/9
            quill([(s*50*t,72,693),(s*(12+63*t),162,796),(s*(20+74*t),241,886),
                   (s*(16+104*t),286,1015-116*t)],20,'Cloud' if i%2 else 'Amber',train,s*.18,soft=True)
        group('25 • Twin fires'+h, '09 • Train and fire')
        def fire(path,radius,branch=False):
            def radius_at(t):
                pulse=.88+.16*sin(t*tau*2.32)+.12*sin(t*tau*4.6)
                return .12+radius*pulse*(.65+.35*sin(pi*t))*(1-smooth((t-.62)/.38))
            tube([(s*x,y,z) for x,y,z in path],radius_at,'Fire',flare,12,5,.32,lambda t:s*.34*sin(9*t))
            if branch:return
            for j in range(8):
                t=.08+j*.1
                x,y,z=interp(path,t)
                d=1 if j%2 else -1
                k=15+12*cos(j*1.61)
                fire([(x,y,z),(x+17,y+3,z+d*k*.64),(x+30,y+6,z+d*k),
                      (x+36+10*sin(j),y+8,z+d*k*.74),(x+53,y+12,z+d*(k+8))],
                      radius*(.52+.26*sin(j*.84)),True)
        fire([(247,347,1452),(268,356,1473),(296,371,1491),(313,379,1496),
              (335,386,1512),(364,404,1523),(389,417,1517)],12)
        for j in range(3):
            x,y,z=[(22,402,1553),(120,434,1571),(260,423,1543)][j]
            fire([(x,y,z),(x+34,y+25,z+24),(x+71,y+34,z+36),(x+103,y+45,z+40),
                  (x+132,y+54,z+29),(x+168,y+59,z+37),(x+195,y+66,z+23)],21-1.25*j)

def build():
    skeleton()
    dress_form=foundation()
    head()
    body(*dress_form)
    legs()
    wings()
    tail()
    for name,surf in meshes.items():
        assert len(surf.v)==len(surf.uv)==len(surf.w)
        assert all(abs(sum(w.values())-1)<1e-5 and set(w)<=bones.keys() for w in surf.w),name
    print('Armature:',len(bones),'parts:',len(meshes),'vertices:',sum(len(s.v) for s in meshes.values()))
if __name__=='__main__':build()
