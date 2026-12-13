"""Blender 4.5: render the open Phoenix scene to a local H.264 inspection reel.
The temporary NLA edit and camera animation live only in this Blender process.
"""
from math import cos, pi, radians, sin
from pathlib import Path
import bpy
from mathutils import Vector

scene = bpy.context.scene
camera = scene.camera
arm = bpy.data.objects['Phoenix']
out = Path(__file__).resolve().parents[1] / '.preview'
out.mkdir(exist_ok=True)
render = scene.render
render.engine = 'BLENDER_EEVEE_NEXT'
scene.eevee.taa_render_samples = 12
render.resolution_percentage = 100
render.resolution_x, render.resolution_y = 960, 720
render.fps, render.fps_base = 20, 1.0
render.image_settings.file_format = 'FFMPEG'
render.ffmpeg.format = 'MPEG4'
render.ffmpeg.codec = 'H264'
render.ffmpeg.constant_rate_factor = 'HIGH'
render.ffmpeg.ffmpeg_preset = 'GOOD'
render.use_file_extension = True
render.filepath = str(out / 'Phoenix-motion.mp4')
render.use_persistent_data = True
camera.data.type = 'ORTHO'
camera.rotation_mode = 'QUATERNION'
arm.animation_data.action = None
track = arm.animation_data.nla_tracks.new()
scene.frame_start = cursor = 1

def shot(name, frames, lens):
    global cursor
    action = bpy.data.actions[name]
    strip = track.strips.new(name, cursor, action)
    strip.extrapolation = 'NOTHING'
    strip.scale = (frames-1) / (action.frame_range[1]-action.frame_range[0])
    scene.timeline_markers.new(name, frame=cursor)
    for i in range(frames):
        t = i/(frames-1)
        ease = t*t*(3-2*t)
        yaw, pitch, scale, target = lens(t, ease)
        a, b = radians(yaw), radians(pitch)
        ray = Vector((sin(a)*cos(b), -cos(a)*cos(b), sin(b)))
        camera.location = Vector(target) + 4*ray
        camera.rotation_quaternion = (-ray).to_track_quat('-Z','Y')
        camera.data.ortho_scale = scale
        camera.keyframe_insert('location', frame=cursor)
        camera.keyframe_insert('rotation_quaternion', frame=cursor)
        camera.data.keyframe_insert('ortho_scale', frame=cursor)
        cursor += 1

# Portrait, complete extension and return, lateral weight transfer, folded silhouette.
shot('Idle', 68, lambda t,u: (-78+134*u, 6-9*u, .346-.026*sin(t*pi),
                             (0,-.006,1.556)))
shot('Spread', 72, lambda t,u: (-68+44*sin(t*pi)-14*u, 8-5*u,
                                2.54+.20*sin(t*pi), (0,.10,.845)))
shot('Walk', 28, lambda t,u: (86-34*u, 3, 2.49, (0,.12-.4*t,.837)))
shot('Poise', 36, lambda t,u: (-78+42*u, 3, 2.62, (-.14,.20,.815)))
# Keep the lens still for a beat so the response of the hair, lace and cuff
# to the shoulder lift is visible independently of the orbit.
shot('Wave', 52, lambda t,u: (34, 2, 1.09, (.10,0,1.335)))
scene.frame_end = cursor-1
scene.frame_set(1)
print('Motion QA:', render.filepath, scene.frame_end, 'frames', flush=True)
bpy.ops.render.render(animation=True)
