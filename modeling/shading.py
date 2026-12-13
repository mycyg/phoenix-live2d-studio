"""Portrait and hair finishes for Blender 4.5. Applied after the PBR export."""
import bpy

def portrait_shadow(tree, ink, arm, key):
    # Distances in mm to the two hand-shaped shadow boundaries. Move the
    # terminator by the lateral component of Key in the animated head basis.
    def node(kind, label, x, y):
        n=tree.nodes.new('ShaderNode'+kind)
        n.location=(x,y)
        n.label=label
        return n
    link=tree.links.new
    attr=node('Attribute','Cheek and nose',-1450,-120)
    attr.attribute_name='_FACE_SDF'
    split=node('SeparateXYZ','Left / right',-1230,-120)
    link(attr.outputs['Vector'],split.inputs[0])
    light=node('Value','Key across head',-1220,-345)
    driver=light.outputs[0].driver_add('default_value').driver
    for i in range(3):
        for name,obj,path in [('abc'[i],arm,f'pose.bones["Head"].matrix[0][{i}]'),
                              ('xyz'[i],key,f'location[{i}]')]:
            var=driver.variables.new()
            var.name=name
            var.type='SINGLE_PROP'
            var.targets[0].id=obj
            var.targets[0].data_path=path
    driver.expression='30*(a*x+b*y+c*(z-1.55))/sqrt(x*x+y*y+(z-1.55)**2+0.0001)'
    nearest=node('Math','Nearest boundary',-795,-120)
    nearest.operation='MINIMUM'
    for i,op in enumerate(('ADD','SUBTRACT')):
        shifted=node('Math','Offset',-1010,-120-170*i)
        shifted.operation=op
        link(split.outputs[i],shifted.inputs[0])
        link(light.outputs[0],shifted.inputs[1])
        link(shifted.outputs[0],nearest.inputs[i])
    soft=node('MapRange','Penumbra',-575,-120)
    soft.interpolation_type='SMOOTHSTEP'
    soft.inputs[1].default_value=-12.7
    soft.inputs[2].default_value=-9.3
    soft.inputs[3].default_value=1
    soft.inputs[4].default_value=0
    link(nearest.outputs[0],soft.inputs[0])
    wash=node('MixRGB','Apricot shadow',-330,20)
    wash.blend_type='MULTIPLY'
    wash.inputs[2].default_value=(.88,.66,.63,1)
    link(soft.outputs[0],wash.inputs[0])
    link(ink,wash.inputs[1])
    return wash.outputs[0]

def finish(arm,key):
    # Retain some diffuse response to the environment, with most of the
    # colour supplied by the illustration. A different balance for each fibre.
    amounts={'Portrait':.86,'Honey':.88,'Ink':.88,'Gilt':.91,'Sepia':.8,
             'Brow':.81,'Rose':.87,'Crown':.65,'Silver':.61,'SilkShade':.46,
             'Skin':.32,'Porcelain':.34,'EarL':.48,'EarR':.48}
    for name,factor in amounts.items():
        mat=bpy.data.materials[name]
        tree=mat.node_tree
        bs=tree.nodes.get('Principled BSDF')
        out=tree.nodes.get('Material Output')
        base=bs.inputs['Base Color']
        wash=tree.nodes.new('ShaderNodeEmission')
        wash.location=(12,570)
        wash.inputs[1].default_value=.98
        if base.is_linked:
            color=base.links[0].from_socket
            if name=='Portrait':
                color.node.location=(-650,360)
                color=portrait_shadow(tree,color,arm,key)
            tree.links.new(color,wash.inputs[0])
        else:
            wash.inputs[0].default_value=base.default_value
        mix=tree.nodes.new('ShaderNodeMixShader')
        mix.location=(390,360)
        mix.inputs[0].default_value=factor
        tree.links.new(bs.outputs[0],mix.inputs[1])
        tree.links.new(wash.outputs[0],mix.inputs[2])
        out.location=(635,360)
        tree.links.new(mix.outputs[0],out.inputs[0])
