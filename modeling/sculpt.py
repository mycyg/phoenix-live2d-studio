"""Mesh construction in the source drawing's coordinates.
Coordinates are (offset from centre, depth away from viewer, distance from top).
The Blender adapter converts millimetres to metres and flips the vertical axis.
"""
from math import sin,cos,sqrt,pi,exp,tau,atan2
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

def group(name):
    global mesh
    mesh=meshes.setdefault(name,Surface())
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
def quill(path,width,mat,w,roll=0,large=False,soft=False):
    # Convex, cambered vanes with a pinched rachis and staggered cuts.
    steps=30 if large else 10 if soft else 14
    points=curve(path,steps)
    n=10 if large else 8
    k=len(mesh.v)
    ridge=[]
    for i,p in enumerate(points):
        t=i/steps
        d=unit(sub(points[min(i+1,steps)],points[max(0,i-1)]))
        a=roll(t) if callable(roll) else roll
        u=unit(cross((sin(a),cos(a),0),d))
        v=cross(d,u)
        r=width*(.011+sin(pi*(.10+.9*t))**(.43 if soft else .92))*(1.12-.24*t)
        c=(.21+min(4.6,width*.152)*sin(pi*t)**.58)
        weight=w(p) if callable(w) else w
        for j in range(n):
            b=tau*j/n
            x=sin(b)
            cut=.69 if large and j in (2,8) and i in (13+j//4,21+j//3,26+j//4) else 1
            off=c*(-cos(b)+.5*x*x)
            point=add(add(p,mul(u,r*x*cut)),mul(v,off))
            mesh.vert(point,(.5+.495*x,t),weight)
            if not j:ridge.append(point)
        if i:mesh.join(k+(i-1)*n,n,mat)
    mesh.caps(k,n,mat)
    if large:tube(ridge,lambda t:1.25*(1-t)+.13,'Shaft',w,5,1)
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

def head():
    group('01 • Face and ears')
    def relief(p,a):
        x,y,z=p
        def bump(h,b,w,d):return exp(-((z-h)/d)**2-((abs(x)-b)/w)**2)
        y-=max(0,cos(a))*(7*bump(237,0,7,6)+4*bump(224,0,6,16)+3*bump(257,0,14,6)
                            -3*bump(210,30,17,9)+4*bump(223,31,21,16))
        return (x,y,z)
    loft([(97,0,3,11,14),(105,0,3,33,41),(128,0,4,54,59),(157,0,4,64,69),
          (181,0,3,66,72),(202,0,1,63,69),(216,0,-2,59,65),(232,0,-6,54,58),
          (249,0,-11,44,50),(260,0,-16,35,42),(270,0,-23,26,33),
          (280,0,-36,10,18),(283,0,-45,2,6)],'Portrait','Head',72,5,(432,85,576,289),relief,'Skin')
    for s,h in sides:
        loft([(196,s*69,0,3,2),(201,s*69,-2,7,6),(210,s*65,0,8,6),
              (220,s*61,-1,4,3),(223,s*61,0,1,1)],'Ear'+h[1],'Head',16,3,part('ear_'+h[1]),back='Skin')
        # Extend the lifted outer corner beyond the lashes painted on the face.
        def lid(x,z):
            r=63-(z-202)*.29
            depth=1-(z-202)*.22-(69-(z-202)*.28)*sqrt(max(.03,1-(x/r)**2))
            return relief((s*x,depth-1.2,z),atan2(x,-depth))
        line=[lid(x,z) for x,z in [(17,212),(25,209),(34,207),(43,206),(49,205)]]
        line.extend([(s*56,-45,204),(s*65,-45,201)])
        tube(line,lambda t:.09+.86*sin(pi*t),'Ochre','Head',6,4)
        for i in range(5):
            x=33+3*i
            root=lid(x,207-i*.33)
            tube([root,add(root,(4*s,-1,-1)),add(root,((7+i)*s,-2,-3-i*.71))],
                 lambda t:.09+.68*(1-t),'Gold','Head',5,3)
    group('02 • Centre part and fringe')
    k=len(mesh.v)
    n=96
    for i in range(31):
        t=i/30
        for j in range(n):
            a=tau*j/n
            b=min(a,tau-a)
            theta=.016+t*(.945+.76*smooth(b/1.01)+.63*smooth((b-1.44)/1.04))
            r=sin(theta)*(1+.008*cos(28*a+.7*t))
            p=(74*r*sin(a),5-89*r*cos(a),185-101*cos(theta))
            uv=project((424,78,584,294),p) if b<=1.19 else (.5+.48*sin(11*a),t)
            mesh.vert(p,uv,'Head')
        if i:mesh.join(k+(i-1)*n,n,lambda j:'Crown' if cos(tau*(j+.5)/n)>.39 else 'Silver')
    mesh.face(tuple(range(k,k+n)),'Silver')
    for s,h in sides:
        for j in range(4):
            f=j/3
            path=[(s*17,-47,116),(s*(42+17*f),-54+26*f,150),(s*(53+15*f),-45+25*f,183),
                  (s*(55+13*f),-40+19*f,215),(s*(53+11*f),-40+21*f,247),(s*(40+17*f),-37+25*f,270+18*f)]
            tube(path,lambda t:(4+3*sin(pi*t))*(1-.99*smooth((t-.55)/.45)),'Silver','Head',10,5,.77)
        group('02 • Temple tresses'+h)
        def weight(p):return chain(p[2],'Head',(245,48,'Temple'+h),(377,54,'Temple.end'+h))
        path=[(s*x,y,z) for x,y,z in [(25,-40,118),(51,-63,156),(57,-50,226),(54,-52,286),
              (58,-78,349),(73,-102,393),(97,-118,445),(99,-103,494),(88,-88,535),(78,-74,559)]]
        tube(path,lambda t:(8.7-4*t)*(1-.94*t**6),'Temple'+h[1],weight,12,5,.82,box=part('hair_side_'+h[1]))
        for d in (-1,1):
            tube([(x+d*s*8*sin(i*.53),y-5,z+3) for i,(x,y,z) in enumerate(path)],
                 lambda t:.18+1.9*sin(pi*t),'Silver',weight,6,4)
        group('02 • Centre part and fringe')
    group('03 • Mantle of white hair')
    def locks(p):return chain(p[2],'Head',(235,46,'Locks'),(418,112,'Locks.end'))
    for i in range(-15,16):
        f=i/15
        a=abs(f)
        path=[(f*5,0,93),(f*54,55*(1-a*a),126),(f*64,80-59*a**3,196),
              (f*76,99-58*a**3,298),(f*111,133-54*a**2,412),
              (f*(172+17*sin(i)),161-48*a**2,561),(f*(208+50*a),173-39*a**2,666),
              (f*(186+74*a)+9*sin(i),163+21*cos(3*i),720-51*a**4-17*sin(i*7.9))]
        path=[(x,y+8*cos(3*i)*sin(j*.6),z) for j,(x,y,z) in enumerate(path)]
        tube(path,lambda t:(10+11*sin(t*2.2))*(1-.987*smooth((t-.805)/.195)),'Silver',locks,10,5,.74)
        tube([(x,y+9*sin(pi*k/8),z) for k,(x,y,z) in enumerate(path)],lambda t:1.1*sin(pi*t)+.09,'Pearl',locks,5,3)
    for s,h in sides:
        for j in range(4):
            tube([(s*62,28,176),(s*86,62,320),(s*(139+7*j),79,460),
                  (s*(227+16*j),95+j*7,565),(s*(311-9*j),99+15*j,630+23*j),
                  (s*(325-23*j),79+17*j,643+26*j)],lambda t:.1+sin(pi*t)**.62*(j+1)*.75,'Silver',locks,6,6)
    group('04 • Braided filigree and lace')
    def lace(p):return chain(p[2],'Head',(186,34,'Lace'),(412,85,'Lace.end'))
    for j,path in enumerate([[(-70,1,170),(-109,28,243),(-205,59,325),(-331,77,412),(-398,86,487),(-441,80,564)],
                   [(-70,2,170),(-109,21,286),(-212,48,414),(-328,87,535),(-422,119,674),(-454,141,816)]]):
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
    bead((-71,0,174),5,'Gold','Head')

def body():
    group('05 • Neck, trunk and pelvis')
    def sculpt(p,a):
        x,y,z=p
        f=cos(a)
        if f>0:
            y-=f**.65*(39*exp(-((abs(x)-52)/36)**2-((z-449)/46)**2)
                       -3*exp(-(x/4)**2-((z-624)/10)**2))
        else:y+=10*exp(-((z-731)/43)**2-((abs(x)-51)/40)**2)
        return x,y,z
    loft([(248,0,3,22,24),(276,0,4,24,26),(305,0,3,25,27),(321,0,2,35,31),
          (335,0,1,66,39),(346,0,0,102,43),(375,0,0,108,52),(410,0,0,96,59),
          (449,0,0,93,61),(492,0,0,85,58),(535,0,1,73,51),(577,0,3,65,47),
          (612,0,4,74,55),(657,0,5,98,65),(705,0,4,111,70),(740,0,3,108,65),
          (761,0,0,66,52),(781,0,0,29,33),(784,0,0,18,20)],'Porcelain',spine,64,3,(376,248,632,795),sculpt,'Skin')
    group('06 • Ivory bodice')
    # A continuous V yoke, fitted around the pelvis, plus overlapping coverts.
    k=len(mesh.v)
    n=64
    for i in range(9):
        t=i/8
        for j in range(n):
            a=tau*j/n
            x=sin(a)
            z=mix(746-89*abs(x)**.78-30*max(-cos(a),0),789-75*abs(x)**1.6,t)
            p=(x*(107+9*t),-cos(a)*(67-10*t+8*sin(pi*t))+2,z)
            mesh.vert(p,(j/n,t),'Pelvis')
        if i:mesh.join(k+(i-1)*n,n,'Ivory')
    for s,h in sides:
        for f in [i/6 for i in range(7)]:
            quill([(s*83,-37,463),(s*(83-17*f),-72,448+20*f),
                   (s*(68-27*f),-83-9*f,416+39*f),(s*(61-39*f),-62-17*f,389+58*f)],
                  10,'Ivory',spine,s*.32)
        for level in range(4):
            for j in range(5-level//2):
                f=j/4
                x=95-13*f-4*level
                z=438+level*14
                xt=58-30*f+1*level
                zt=395+level*21+22*f
                quill([(s*x,-39,z),(s*(x-10),-69-3*level,z-2),
                       (s*(xt+16),-78-13*sin(level*.87)-8*f,zt+19),
                       (s*xt,-61-21*sin(level*.96)-7*f,zt)],10.5,'Ivory',spine,s*.23)
        for i in range(12):
            t=i/11
            z=472+154*t
            r=83-19*sin(pi*t*.78)
            quill([(s*(r-2),-16,z),(s*(r-8),-33,z+15),
                   (s*(r-20-9*cos(t*4)),-47,z+29)],10,'Ivory',spine,s*.24)
        for j in range(3):
            for i in range(6):
                t=i/5
                x=60+37*t+6*j
                z=586+81*t+22*j
                quill([(s*x,-26,z),(s*(x-10),-51,z+37),
                       (s*(x-41+8*j),-68,z+66)],12,'Ivory',spine,s*.45)
        group('07 • Hip fans'+h)
        for i in range(10):
            t=i/9
            x=54+123*t
            y=-71+103*t*t
            quill([(s*(85+9*t),-23,652),(s*(109+6*t),y,724),
                   (s*(x+16),y-4,777+31*sin(t*pi)),(s*x,y-7,794+81*sin(t*pi)-56*t**4)],15,
                  'Ivory' if i<7 else 'Cloud',lambda p:blend('Pelvis','Thigh'+h,.68*smooth((p[2]-725)/106)),s*(.24+t*.63))
        group('06 • Ivory bodice')
    for j in range(3):
        for s,h in sides:
            quill([(s*(65-j*5),-65,688+12*j),(s*34,-70-2*j,719+13*j),
                   (s*7,-71-2*j,749+13*j),(-s*6,-59-2*j,759+13*j)],11,'Ivory','Pelvis',s*.24)

def legs():
    for s,h in sides:
        def weight(p):return chain(p[2],'Pelvis',(753,62,'Thigh'+h),(1092,52,'Shin'+h),
                                  (1501,44,'Hock'+h),(1643,34,'Foot'+h))
        group('08 • Thigh and knee'+h)
        box=part('leg_'+h[1])
        loft([(688,54*s,2,38,48),(721,57*s,2,52,60),(762,65*s,-1,54,65),
              (827,66*s,-6,54,61),(889,65*s,-11,52,56),(964,59*s,-18,44,48),
              (1039,48*s,-25,36,39),(1086,44*s,-31,33,35),(1116,44*s,-27,31,34),
              (1149,49*s,-20,29,31),(1185,53*s,-9,28,30),(1206,55*s,-5,21,22)],
             'Thigh'+h[1],weight,32,3,(*box[:3],1164),back='Skin')
        group('09 • Gold scales'+h)
        rows=[(1162,52*s,-14,25,27),(1194,55*s,-6,31,33),(1242,56*s,4,36,37),
              (1280,55*s,13,34,33),(1340,51*s,22,23,24),(1418,47*s,29,14,15),
              (1473,44*s,34,13,14),(1500,44*s,36,17,19),(1523,44*s,34,14,15),
              (1575,44*s,19,13,14),(1625,46*s,4,21,25),(1643,46*s,-2,28,32),
              (1661,47*s,-12,24,22),(1668,48*s,-17,10,10)]
        loft(rows,'Gold',weight,20,3)
        def section(z):
            for b,c in zip(rows,rows[1:]):
                if c[0]>=z:return tuple(mix(l,r,clamp((z-b[0])/(c[0]-b[0]))) for l,r in zip(b,c))
            return rows[-1]
        z=1161
        while z<1640:
            _,cx,cy,rx,ry=section(z)
            step=rx*.36+4
            # Imbricated scutes with a shallow dome and a downward-pointed edge.
            for j in range(8):
                a=tau*j/8
                k=len(mesh.v)
                for row in range(6):
                    t=row/5
                    for col in range(7):
                        u=col/3-1
                        theta=a+.424*u
                        zz=z+step*(t*1.46+.37*(j%2)-.52*abs(u)**1.5*t)
                        _,x,y,r,d=section(zz)
                        e=.65+1.85*t+1.05*(1-u*u)*sin(t*pi)
                        pt=(x+(r+e)*sin(theta),y-(d+e)*cos(theta),zz)
                        mesh.vert(pt,((u+1)*.5,t),weight(pt))
                        if row and col:
                            f=len(mesh.v)-1
                            mesh.face((f-8,f-1,f,f-7),'Scute')
            z+=step
        group('10 • Four hooked talons'+h)
        for i,(dx,reach,hook) in enumerate([(-24,-100,-7),(33,-140,8),(72,-81,26),(-22,90,-12)]):
            r=1 if i<3 else -1
            pts=[(46*s,-1,1632),((47+dx*.26)*s,reach*.29,1667),
                 ((46+dx*.64)*s,reach*.69,1680 if i>=2 else 1696),
                 ((46+dx)*s,reach,1693 if i>=2 else 1709)]
            tube(pts,lambda t:14-5*t,'Gold',weight,12,4)
            for j in range(9):
                t=(j+1)/10
                p=interp(pts,t)
                d=unit(sub(interp(pts,t+.04),interp(pts,t-.04)))
                tube([add(p,mul(d,k)) for k in (-4,0,4)],lambda u:14-5*t+1.5*sin(pi*u),
                     'Scute','Foot'+h,10,1)
            x,y,z=pts[-1]
            bead(pts[-1],10,'Gold','Foot'+h,1.16,12)
            tube([pts[-1],(x+hook*s*.5,y-13*r,z+5),(x+hook*s,y-31*r,z+21),
                  (x+hook*s*1.13,y-32*r,1748),(x+hook*s*.77,y-14*r,1740)],lambda t:10*(1-t)**1.3+.18,'Claw','Foot'+h,12,4)
        group('11 • Leg chains'+h)
        path=[(105*s,-48,696),(123*s,-65,823),(137*s,-68,1027),
              (146*s,-45,1204),(115*s,-23,1335),(61*s,18,1410)]
        links(path,weight)
        for p in (path[0],path[-1]):bead(p,5.8,'Gold',weight(p))

def wings():
    for s,h in sides:
        def loc(coords):return [(x*s,y,z) for x,y,z in coords]
        def arm(p):return chain(p[2],'Chest',(359,22,'UpperArm'+h),(559,53,'Forearm'+h))
        def fan(p):return chain(p[2],'Forearm'+h,(678,50,'Wrist'+h),(975,105,'Flight'+h))
        def silk(p):return chain(p[2],'UpperArm'+h,(608,65,'Silk'+h),(913,108,'Silk.end'+h))
        group('12 • Shoulder and elbow'+h)
        loft([(341,s*93,0,6,14),(348,s*98,0,21,28),(369,s*102,0,29,34),(402,s*104,1,30,35),
              (452,s*113,1,27,29),(509,s*137,0,24,26),(552,s*157,0,25,27),(572,s*166,0,26,26),
              (589,s*175,0,18,17)],'Skin',arm,24,3)
        tube(loc([(157,1,547),(171,-1,574),(211,-6,621),(265,-9,685),(319,-12,732),
                  (342,-8,772)]),lambda t:26+5*sin(pi*t)-12*t**5,'Ivory',arm,20,4)
        for j in range(4):
            for i in range(5):
                a=(i-2)*.6
                z=430+24*j+7*sin(i)
                x=104+(z-420)*.42
                P=(x+26*sin(a),-27*cos(a),z)
                quill(loc([P,add(P,(10,-3,32)),add(P,(24+6*sin(a),-2,63))]),10,'Ivory',arm,s*a,soft=True)
        group('13 • Axillary down'+h)
        for i in range(11):
            t=i/10
            x=95+46*t
            quill(loc([(x,23,411+134*t),(x-18,33,469+122*t),(x-31+37*t,44,544+196*t),
                       (x-53+52*t,59,600+229*t)]),19+6*t,'Cloud',lambda p:blend('Chest','UpperArm'+h,.35+.65*t),s*.35,soft=True)
        # Two staggered ranks. The outside feathers sit behind the wrist.
        for outer in (False,True):
            group(('15 • Vermilion outer primaries' if outer else '14 • Honey inner primaries')+h)
            plumes=[(246,1138),(264,1178),(297,1241),(339,1358),(380,1342),(426,1453),(491,1416)] if outer else [
                    (154,883),(169,933),(179,967),(202,992),(216,1040),(230,1113),(247,1086)]
            for j,(end,z) in enumerate(plumes):
                t=j/(len(plumes)-1)
                x=246+71*t if outer else 165+97*t
                y=10+37*(1-t) if outer else 59+24*(1-t)
                r=29+9*sin(pi*t) if outer else 22
                start=699+41*t if outer else 650+74*t
                quill(loc([(x,y,start),(mix(x,end,.32)+11,y+30,mix(start,z,.32)),
                           (mix(x,end,.68)+6,y+48+27*t,mix(start,z,.69)),(end,y+70+52*t,z)]),
                      r,'Sunset' if outer else 'Amber',fan,lambda u:s*(.26-.55*t+.15*sin(u*4)),True)
        group('16 • Secondary fan'+h)
        for i in range(15):
            t=i/14
            x=154+169*t
            z=611+105*t
            xe=128+258*t
            ze=851+142*t-46*sin(t*pi*1.43)+13*sin(i*2.3)
            quill(loc([(x,12,z),((xe+x)/2+4,-4,z+109),(xe,8+25*t,ze)]),
                  18+6*t,'Cloud' if i<8 else 'Ivory',fan,s*(t-.4)*.6,False,True)
        for i in range(3):
            quill(loc([(299+11*i,6,706),(351,-5,780),(412-8*i,19,878+66*i)]),17,'Ivory',fan,-s*.4)
        # Dorsal and ventral coverts; the two sides use different rows and depth.
        for back in (False,True):
            group(('18 • Dorsal coverts' if back else '17 • Lesser and greater coverts')+h)
            sign=1 if back else -1
            for j in range(4):
                for i in range(15-j):
                    t=i/(14-j)
                    x=153+155*t
                    z=555+139*t
                    depth=sign*(18+8*j)+(-2 if back else -7)
                    if back:depth+=64-10*j
                    xe=x+60*t-5*j+9*sin(i+j)-10*cos(3*t)
                    ze=z+253-50*j-12*sin(t*pi)+15*sin(i*.77)+20*back
                    quill(loc([(x,sign*18,z),(x+17*t,depth,z+54-11*j),
                               (mix(x,xe,.65),depth+sign*(18 if back else 7),ze-42),(xe,depth,ze)]),
                          15-j*1.42,'Ivory' if j or t>.71 else 'Cloud',fan,s*(t-.6)*.54,soft=True)
        group('19 • Embroidered silk'+h)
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
        group('20 • Wing chains and wrist spurs'+h)
        def tether(p):
            x=abs(p[0])
            if p[2]<630:return blend('UpperArm'+h,'Forearm'+h,smooth((x-118)/32))
            return fan(p)
        for path in [loc([(103,-22,480),(137,-80,585),(178,-64,655),(224,-68,688),
                          (283,-68,703),(315,-57,694)]),
                     loc([(148,-53,623),(169,-64,710),(213,-64,784),(273,-64,821),(326,-56,820),(351,-26,771)])]:
            links(path,tether)
            for p in (path[0],path[-1]):bead(p,5,'Gold',tether(p))
        # Plated wrist cap and recurved dewclaw attach both ends of the chains.
        for j in range(4):
            q=8*j
            quill(loc([(287+q,-24,693),(305+q,-43,722),(316+q,-44,755),
                       (319+q,-32,802-7*j)]),11,'Ivory',fan,s*.44)
        tube(loc([(301,-37,692),(314,-55,697),(327,-42,710)]),3.1,'Gold',fan)
        tube(loc([(336,-35,761),(349,-28,773),(351,-9,786)]),3,'Gold',fan)
        for i in range(3):
            tube(loc([(308+i*7,-49,742),(315+i*6,-60,763),(326+i*3,-65,784),
                      (332,-66,792+8*i)]),lambda t:(1-t)*6+.19,'Copper',fan,8,4)
        bead((315*s,-54,748),6,'Gold',fan((315*s,-54,748)))

def tail():
    def train(p):return chain(p[2],'Pelvis',(729,47,'Tail'),(1054,118,'Train'),(1390,110,'Train.end'))
    group('21 • Central train')
    quill([(0,60,693),(0,186,954),(0,262,1216),(0,338,1455),(0,385,1608)],56,'Train',train,0,True)
    for s,h in sides:
        def flare(p):
            if p[2]<1330:return train(p)
            return blend('Train.end','Flare'+h,smooth((abs(p[0])-76)/224))
        group('22 • Champagne train'+h)
        for i in range(6):
            t=(i+1)/6
            end=32+348*t**1.7
            quill([(s*16*t,60,682),(s*(22+49*t),150+t*47,867),
                   (s*(31+63*t),246+t*72,1115),(s*(33+124*t),332+t*72,1378),
                   (s*(44+194*t**1.47),397+t*53,1558),(s*end,436+43*t,1604+23*t**3)],
                  35+10*t,'Train',flare,lambda u:s*(.39*t-.5*u),True)
        group('23 • Cascading tail swords'+h)
        quill([(s*46,68,717),(s*74,178,943),(s*95,311,1195),(s*146,387,1370),
               (s*209,418,1482),(s*306,431,1582),(s*395,458,1619),(s*458,469,1585)],
              27,'Train',flare,lambda u:s*(.7-u*.72),True)
        quill([(s*52,91,716),(s*110,205,1034),(s*146,272,1240),(s*217,326,1415),
               (s*312,380,1506)],17,'Amber',flare,s*.23,True)
        group('24 • Dorsal saddle'+h)
        for i in range(10):
            t=i/9
            quill([(s*50*t,72,693),(s*(12+63*t),162,796),(s*(20+74*t),241,886),
                   (s*(16+104*t),286,1015-116*t)],20,'Cloud' if i%2 else 'Amber',train,s*.18,soft=True)
        group('25 • Twin fires'+h)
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
    head()
    body()
    legs()
    wings()
    tail()
    for name,surf in meshes.items():
        assert len(surf.v)==len(surf.uv)==len(surf.w)
        assert all(abs(sum(w.values())-1)<1e-5 and set(w)<=bones.keys() for w in surf.w),name
    print('Armature:',len(bones),'parts:',len(meshes),'vertices:',sum(len(s.v) for s in meshes.values()))
if __name__=='__main__':build()
