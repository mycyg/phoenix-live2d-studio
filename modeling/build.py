"""Run from a clean headless Blender 4.5 instance after reference.py."""
from pathlib import Path
import sys, json, struct
import bpy
from mathutils import Vector
sys.path.insert(0,str(Path(__file__).resolve().parent))
import sculpt, shading
from portrait import light_field
from animation import animate

root=sculpt.ROOT
work=root/'.preview'
blend=root/'modeling/Phoenix.blend'
asset=root/'public/phoenix/Phoenix.glb'
asset.parent.mkdir(exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.render.fps=30
scene.frame_start=1
scene.frame_end=109
scene.render.engine='BLENDER_EEVEE_NEXT'
scene.render.resolution_percentage=100
scene.render.resolution_x=1152
scene.render.resolution_y=1920
scene.render.image_settings.file_format='PNG'
scene.view_settings.view_transform='Standard'
scene.world=bpy.data.worlds.new('Twilight')
scene.world.color=(.038,.048,.079)
scene.world.use_nodes=True
scene.world.node_tree.nodes.get('Background').inputs[0].default_value=(.038,.048,.079,1)
scene.render.film_transparent=False
scene.eevee.taa_render_samples=64
sculpt.build()
def xyz(point):
    x,y,z=point
    return Vector((x*.001,y*.001,(1748-z)*.001))
def link(name,data):
    obj=bpy.data.objects.new(name,data)
    scene.collection.objects.link(obj)
    return obj

arm=link('Phoenix',bpy.data.armatures.new('Phoenix skeleton'))
bpy.context.view_layer.objects.active=arm
arm.select_set(True)
bpy.ops.object.mode_set(mode='EDIT')
for key,(p,q,parent) in sculpt.bones.items():
    b=arm.data.edit_bones.new(key)
    b.head=xyz(p)
    b.tail=xyz(q)
    if parent:b.parent=arm.data.edit_bones[parent]
bpy.ops.object.mode_set(mode='OBJECT')
arm.data.display_type='STICK'
arm.show_in_front=False
def linear(code):return tuple((c/255)**2.2 for c in bytes.fromhex(code))+(1,)
colors={'Skin':'f7e2ea','Shaft':'d4b988','Pearl':'fffaf1','Ink':'52282b','Gilt':'e39a1a',
        'Sepia':'ac6c61','Brow':'c8b2af','Rose':'894744',
        'Gold':'e8b661','Copper':'b0692e'}
def material(name):
    if name in bpy.data.materials:return bpy.data.materials[name]
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    bs=m.node_tree.nodes.get('Principled BSDF')
    metal=.4 if name in ('Gold','Copper') else .12 if name in ('Scute','Digit') else .04 if name=='Brocade' else 0
    bs.inputs['Metallic'].default_value=metal
    bs.inputs['Roughness'].default_value={'Gold':.38,'Copper':.37,'Cloud':.54,'Ivory':.56,'Amber':.5,'Sunset':.47,'Train':.5,'Scute':.48,'Digit':.5,
        'Leg':.61,'Horn':.32,'Portrait':.84,'Honey':.62,'Silver':.91,'Crown':.94,'SilkShade':.95}.get(name,.64)
    bs.inputs['Specular IOR Level'].default_value=.055 if name in ('Skin','Portrait','Honey','Ink','Gilt','Brow','Sepia') else .015 if name in ('Crown','Silver','SilkShade') else .26
    if name in colors:
        m.diffuse_color=linear(colors[name])
        bs.inputs['Base Color'].default_value=m.diffuse_color
    else:
        tex=m.node_tree.nodes.new('ShaderNodeTexImage')
        tex.image=bpy.data.images.load(str(work/(name+'.png')))
        tex.image.pack()
        tex.extension='EXTEND'
        tex.location=(-410,320)
        m.node_tree.links.new(tex.outputs['Color'],bs.inputs['Base Color'])
    if name in ('Ivory','Cloud','Amber','Sunset','Train'):
        normal=m.node_tree.nodes.new('ShaderNodeNormalMap')
        normal.location=(-410,-40)
        normal.inputs['Strength'].default_value=.43
        bs.inputs['Sheen Weight'].default_value=.14
        bs.inputs['Sheen Roughness'].default_value=.56
        relief=m.node_tree.nodes.new('ShaderNodeTexImage')
        relief.location=(-750,-40)
        file='DownNormal' if name in ('Ivory','Cloud') else 'FlightNormal'
        relief.image=bpy.data.images.load(str(work/(file+'.png')),check_existing=True)
        relief.image.colorspace_settings.name='Non-Color'
        if not relief.image.packed_file:relief.image.pack()
        relief.extension='EXTEND'
        m.node_tree.links.new(relief.outputs['Color'],normal.inputs['Color'])
        m.node_tree.links.new(normal.outputs['Normal'],bs.inputs['Normal'])
    if name=='Fire':
        bs.inputs['Emission Color'].default_value=linear('da2605')
        bs.inputs['Emission Strength'].default_value=.38
    return m

def bind(name,surf,collection=None,root_point=None):
    data=bpy.data.meshes.new(name)
    pivot=xyz(root_point) if root_point else Vector((0,0,0))
    data.from_pydata([xyz(p)-pivot for p in surf.v],[],surf.faces)
    data.update()
    assert not data.validate(verbose=True),name
    obj=bpy.data.objects.new(name,data)
    (collection or scene.collection).objects.link(obj)
    obj.location=pivot
    obj.parent=arm
    obj.modifiers.new('Skin','ARMATURE').object=arm
    if not collection:obj.select_set(True)
    layer=data.uv_layers.new(name='Art')
    layer.data.foreach_set('uv',[v for f in surf.faces for j in f for v in (surf.uv[j][0],1-surf.uv[j][1])])
    if 'Portrait' in surf.mats:
        field=data.attributes.new('_FACE_SDF','FLOAT_VECTOR','POINT')
        field.data.foreach_set('vector',[v for u,t in surf.uv for v in light_field(140*u-70,96+184*t)])
    mats=list(dict.fromkeys(surf.mats))
    for mat in mats:data.materials.append(material(mat))
    data.polygons.foreach_set('material_index',[mats.index(mat) for mat in surf.mats])
    data.polygons.foreach_set('use_smooth',[True]*len(surf.faces))
    groups={}
    for index,weights in enumerate(surf.w):
        for key,w in weights.items():
            if key not in groups:groups[key]=obj.vertex_groups.new(name=key)
            groups[key].add([index],w,'REPLACE')
    data.update()
    return obj

batches={name:bind(name,surf) for name,surf in sculpt.meshes.items()}
print('Binding complete',flush=True)
actions=animate(arm)
scene.frame_set(1)
bpy.context.view_layer.update()
bpy.ops.export_scene.gltf(filepath=str(asset),export_format='GLB',use_selection=True,
    export_animation_mode='ACTIONS',export_anim_single_armature=True,export_reset_pose_bones=True,
    export_animations=True,export_anim_slide_to_zero=True,export_frame_range=False,export_force_sampling=True,export_skins=True,
    export_yup=True,export_attributes=True,export_extras=False,export_cameras=False,export_lights=False)
with asset.open('rb') as f:
    f.seek(12)
    size,kind=struct.unpack('<II',f.read(8))
    info=json.loads(f.read(size))
clips={c['name'] for c in info.get('animations',[])}
print('GLB',asset,clips,'skins',len(info['skins']),flush=True)
assert clips==set(actions),clips
assert any('_FACE_SDF' in p['attributes'] for m in info['meshes'] for p in m['primitives'])
assert sum('normalTexture' in m for m in info['materials'])==5

# Export in batches, then retain independent objects with root pivots in the
# editable file. Each blade uses exactly the same indices, UVs and bone weights.
def folder(name,parent):
    c=bpy.data.collections.new(name)
    parent.children.link(c)
    return c

layers={}
individual=[]
for name,surf in sculpt.meshes.items():
    if surf.layer not in layers:layers[surf.layer]=folder(surf.layer,scene.collection)
    parent=layers[surf.layer]
    batch=batches[name]
    if not surf.feathers:
        parent.objects.link(batch)
        scene.collection.objects.unlink(batch)
        continue
    collection=folder(name,parent)
    bpy.data.objects.remove(batch,do_unlink=True)
    def piece(first,last,start,end):
        section=sculpt.Surface()
        section.v=surf.v[first:last]
        section.w=surf.w[first:last]
        section.uv=surf.uv[first:last]
        section.faces=[tuple(j-first for j in f) for f in surf.faces[start:end]]
        section.mats=surf.mats[start:end]
        return section
    assert surf.feathers[0][0]==0 and surf.feathers[-1][1]==len(surf.v),name
    for i,span in enumerate(surf.feathers):
        section=piece(*span[:4])
        pivot,label=span[4:]
        obj=bind(f'{label or name} • {i+1:03d}',section,collection,pivot)
        individual.append(obj.name)
assert sum(len(obj.data.vertices) for obj in scene.objects if obj.type=='MESH')==sum(len(s.v) for s in sculpt.meshes.values())
print('Selectable feathers',len(individual),flush=True)

def aim(obj,at):
    obj.rotation_euler=(Vector(at)-obj.location).to_track_quat('-Z','Y').to_euler()
def light(name,p,power,size,color):
    data=bpy.data.lights.new(name,'AREA')
    data.energy=power*(.64 if p[1]<0 else .42)
    data.shape='DISK'
    data.use_shadow=name in ('Key','Rim')
    data.size=size
    data.color=color
    obj=link(name,data)
    obj.location=p
    aim(obj,(0,0,.94))
for name,x,y,z,power,size,c in [('Key',-1.6,-2.8,2.8,145,3.2,(1,.94,.92)),
        ('Fill',2,-2,1.6,102,3,(.87,.92,1)),('Rim',1,2.4,2.7,175,3,(1,.92,.83)),
        ('Back',-1,2,.9,81,2.8,(.89,.91,1))]:
    light(name,(x,y,z),power,size,c)
shading.finish(arm,bpy.data.objects['Key'])
cam=link('Portrait lens',bpy.data.cameras.new('Portrait lens'))
scene.camera=cam
cam.data.type='ORTHO'
cam.data.ortho_scale=1.82
cam.location=(0,-4,.84)
aim(cam,(0,0,.84))
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type=='VIEW_3D':
            space=area.spaces.active
            space.region_3d.view_location=(0,0,.84)
            space.region_3d.view_distance=2.1
            space.region_3d.view_rotation=cam.rotation_euler.to_quaternion()
            space.region_3d.view_perspective='ORTHO'
            space.overlay.show_extras=False
            space.overlay.show_floor=False
            space.shading.color_type='TEXTURE'
bpy.ops.object.select_all(action='DESELECT')
arm.select_set(True)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(blend),compress=True)
bpy.ops.wm.open_mainfile(filepath=str(blend))
scene=bpy.context.scene
arm=bpy.data.objects['Phoenix']
cam=scene.camera
images=[im for im in bpy.data.images if im.source=='FILE']
assert images and all(im.packed_file for im in images)
assert len(arm.data.bones)==len(sculpt.bones)
assert set(a.name for a in bpy.data.actions)==clips
assert all(bpy.data.objects[name].modifiers['Skin'].object==arm for name in individual)
assert all(scene.collection.children[name].all_objects for name in layers)
assert arm.animation_data.action.name=='Idle'
print('Layers:',list(layers),flush=True)
print('Reopened',blend,'packed textures',len(images),flush=True)
for label,pos,target,width,height,scale,action,frame in [
        ('Face',(.10,-4,1.553),(0,0,1.553),960,960,.255,'Idle',1),
        ('FaceAngle',(-1.8,-3.5,1.618),(0,0,1.553),960,960,.26,'Idle',1),
        ('Wing',(-.15,-4,1.70),(-.68,0,1.13),1200,850,.93,'Spread',49),
        ('WingReverse',(-.15,4,1.70),(-.68,0,1.13),1200,850,.93,'Spread',49),
        ('Talon',(-1.45,-4,.40),(-.035,0,.29),950,1080,.66,'Idle',1),
        ('Hero',(-3.13,-3.38,.92),(-.18,.18,.80),1680,2048,1.94,'Poise',15),
        ('Front',(0,-4,.84),(0,0,.84),1152,1920,1.82,'Idle',1),
        ('Profile',(4,.16,.84),(0,.16,.84),1104,1920,1.82,'Idle',1),
        ('Rear',(0,4,.84),(0,0,.84),1152,1920,1.82,'Idle',1),
        ('Closeup',(.2,-4,1.535),(0,0,1.535),860,960,.34,'Idle',1),
        ('Spread',(0,-4,.84),(0,0,.84),2048,1504,2.68,'Spread',49),
        ('MidSpread',(0,-4,.84),(0,0,.84),1920,1512,2.43,'Spread',15),
        ('MidRear',(0,4,.84),(0,0,.84),1920,1512,2.43,'Spread',15),
        ('Walk',(3,-2,1.03),(0,.07,.84),1270,1600,1.87,'Walk',10),
        ('Wave',(-.72,-4,1.02),(.26,0,.87),1904,1640,2.28,'Wave',33),
        ('LegStudy',(-1.45,-4,.53),(-.012,0,.464),1000,1664,1.02,'Idle',1)]:
    if label=='LegStudy':
        bpy.data.lights['Key'].energy*=.76
        bpy.data.lights['Fill'].energy*=1.46
        bpy.data.lights['Rim'].energy*=.57
        bpy.data.lights['Key'].use_shadow=False
    arm.animation_data.action=bpy.data.actions[action]
    scene.frame_set(frame)
    cam.location=pos
    aim(cam,target)
    cam.data.ortho_scale=scale
    scene.render.resolution_x=width
    scene.render.resolution_y=height
    scene.render.filepath=str(work/(label+'.png'))
    bpy.ops.render.render(write_still=True)
