"""Authored poses. Rotations are in character axes, then converted to each bone's rest frame."""
from math import sin, cos, pi, tau, atan2, hypot, acos, degrees
from sculpt import sides,smooth
from mathutils import Euler, Vector
import bpy

def gait(t,side,drop):
    # Place each foot for half a stride. The heel returns along a cubic arc,
    # matching contact velocity at both ends. Solve the knee in the sagittal plane.
    u=(t+(0 if side==1 else .5))%1
    k=max(0,2*u-1)
    y=36+400*u-100-400*smooth(k)
    lift=80*sin(pi*k)**2
    z=747-drop-lift
    a,b=hypot(338,31),hypot(409,67)
    d=hypot(y,z)
    theta=atan2(y,z)
    upper=theta-acos(min(1,(a*a+d*d-b*b)/(2*a*d)))-atan2(-31,338)
    lower=theta+acos(min(1,(b*b+d*d-a*a)/(2*b*d)))-atan2(67,409)
    flex=sin(pi*k)**2
    return degrees(upper),degrees(lower-upper),-degrees(lower)+5*flex,7*flex*cos(pi*k)-5*flex

def pose(t,name):
    a=t*tau
    walk=name=='Walk'
    rise=smooth(t/.30)*smooth((1-t)/.30)
    wave=rise if name=='Wave' else 0
    spread=rise if name=='Spread' else 0
    stride=sin(a) if walk else 0
    drop=13+5*cos(2*a) if walk else 0
    turns={'Spine':(1.7*stride+.7*sin(a),-.8*stride,-3*stride),
           'Chest':(-.8*sin(a)+2*spread,.6*sin(a),-3*stride+4*wave),
           'Neck':(-.7*sin(a),.5*sin(a),1.4*stride),
           'Head':(1.4*sin(a)-4*wave,3*wave-1.5*sin(a),3*sin(a)+3*stride-8*wave),
           'Tail':(2+2*sin(a-.7)+6*spread,1.5*sin(a),-2*stride),
           'Train':(2*sin(a-1.4),2*sin(a-1),1.5*sin(a)),
           'Train.end':(2*sin(a-2.1),2*sin(a-1.9),1.4*sin(a-.6)),
           'Locks':(1.5*sin(a-.5)+3*spread,-1.2*sin(a-.32),-1.3*stride),
           'Locks.end':(2.1*sin(a-1.3),2.4*sin(a-1.2),2*stride),
           'Lace':(2*sin(a),2*sin(a-.2),3*cos(a)),
           'Lace.end':(2.6*sin(a-.7),3.4*sin(a-1),2*sin(a))}
    for s,h in sides:
        greet=wave if s==1 else 0
        flutter=greet*sin(a*3)
        shoulder=1.7*sin(a)+spread*54+greet*50
        elbow=1.1*sin(a-.6)+spread*2+greet*25+flutter*10
        turns.update({
          'UpperArm'+h:(s*stride*9-7*greet,-s*shoulder,s*2*spread),
          'Forearm'+h:(-3*greet+2*spread,-s*elbow,0),
          'Wrist'+h:(-2*sin(a),s*(13*greet-13*spread-6*flutter+2*sin(a-.9)),0),
          'Flight'+h:(2*sin(a-.5),s*(6*greet+7*spread+2.5*sin(a-1.5)),0),
          'Silk'+h:(3*sin(a)+6*spread,s*(shoulder*.78+2*sin(a-.6)),0),
          'Silk.end'+h:(3*sin(a-.8),s*(shoulder*.15+4*sin(a-1.2)),0),
          'Temple'+h:(1.3*sin(a),s*(.8*sin(a-.6)+2*spread),-1.6*stride),
          'Temple.end'+h:(2*sin(a-.8),s*1.3*sin(a-1.4),-1.2*stride),
          'Flare'+h:(3*cos(a),-s*(3*sin(a-1.3)+9*spread),s*3*sin(a))})
        if walk:
            for key,deg in zip(('Thigh','Shin','Hock','Foot'),gait(t,s,drop)):
                turns[key+h]=(deg,0,0)
    if name=='Poise':
        turns.update({
          'Spine':(4,-6,-4), 'Chest':(-5,-2,5), 'Head':(6,3,-12+2*sin(a)),
          'UpperArm.R':(23,-7,-6), 'Forearm.R':(-98,22.59,27.83),
          'Wrist.R':(-166.43,43.14,129.25), 'Flight.R':(8+2*sin(a),-2.13,4.52),
          'UpperArm.L':(7,2,-3), 'Forearm.L':(-22,12,5),
          'Wrist.L':(28,-9,-10), 'Flight.L':(6+sin(a),-9,0),
          'Thigh.R':(-5,-2,0), 'Shin.R':(10,2,0), 'Hock.R':(9,0,0), 'Foot.R':(23,0,0),
          'Thigh.L':(9,1,0), 'Shin.L':(13,0,0), 'Hock.L':(-3,0,0), 'Foot.L':(33,0,0),
          'Tail':(5+2*sin(a),6,-6), 'Train':(9+2*sin(a-.9),4,0),
          'Train.end':(4+sin(a-1.7),3,0), 'Lace':(24,-14,6), 'Lace.end':(0,-9,1), 'Locks':(9,-2,1),
          'Silk.R':(-8,12,0), 'Silk.L':(-3,-6,1)})
    return turns,drop

def animate(obj):
    obj.animation_data_create()
    actions={}
    for name,length in [('Idle',108),('Walk',36),('Wave',78),('Spread',96),('Poise',120)]:
        action=bpy.data.actions.new(name)
        action.use_fake_user=True
        actions[name]=action
        obj.animation_data.action=action
        for frame in range(length+1):
            t=frame/length
            turns,drop=pose(t,name)
            for pb in obj.pose.bones:
                rest=pb.bone.matrix_local.to_quaternion()
                rot=Euler(tuple(v*pi/180 for v in turns.get(pb.name,(0,0,0))),'XYZ').to_quaternion()
                pb.rotation_mode='QUATERNION'
                pb.rotation_quaternion=rest.inverted() @ rot @ rest
                pb.keyframe_insert('rotation_quaternion',frame=frame+1,group=pb.name)
                if pb.name in ('Root','Pelvis'):
                    shift=(0,-.4*t if name=='Walk' else 0,0) if pb.name=='Root' else (0,0,-drop*.001)
                    pb.location=rest.inverted() @ Vector(shift)
                    pb.keyframe_insert('location',frame=frame+1,group=pb.name)
        obj.animation_data.action=None
    obj.animation_data.action=actions['Idle']
    return actions
