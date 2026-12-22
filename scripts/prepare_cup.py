"""Build a portable, metre-scaled GLB from the supplied editable cup.

Run Blender -b SOURCE.blend -P scripts/prepare_cup.py. The source is never saved.
Textured sources retain artwork through a 4K UV glaze bake; procedural sources
use vertex colours. Both are baked before converting millimetres to metres.
"""
import bpy
import hashlib
import json
import shutil
import math
from pathlib import Path
from mathutils import Matrix, Vector

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public/scene'
OUT.mkdir(parents=True, exist_ok=True)
source = Path(bpy.data.filepath)
scene = bpy.context.scene
objects = [o for o in scene.objects if o.type in {'MESH', 'CURVE'} and not o.hide_render
           and not any(c.name.startswith(('00 |', '90 |', '99 |')) for c in o.users_collection)]
original_count = len(objects)
textured_materials={m for obj in objects for m in obj.data.materials if m and m.use_nodes
    and any(n.type=='TEX_IMAGE' and n.image for n in m.node_tree.nodes)}
texture_sources={n.image for m in textured_materials for n in m.node_tree.nodes if n.type=='TEX_IMAGE' and n.image}
for obj in objects:
    for modifier in obj.modifiers:
        if modifier.type == 'SUBSURF':
            modifier.show_viewport = modifier.show_render = False
    if obj.type == 'CURVE':
        obj.data.bevel_resolution = min(obj.data.bevel_resolution, 2)
        obj.data.resolution_u = min(obj.data.resolution_u, 6)
    obj.hide_set(False)
    obj.hide_viewport = False
bpy.ops.object.select_all(action='DESELECT')
for obj in objects:
    obj.select_set(True)
bpy.context.view_layer.objects.active = objects[0]
bpy.ops.object.convert(target='MESH')
objects = list(bpy.context.selected_objects)
before = sum(len(o.data.polygons) for o in objects)
# Collapse on individual components protects small pearls, eyes and stitched outlines.
for obj in objects:
    count = len(obj.data.polygons)
    if count > 80:
        modifier = obj.modifiers.new('Web detail budget', 'DECIMATE')
        modifier.ratio = min(1.0, ((28000 if textured_materials else 10000) if count > 100000 else max(32, count * .15)) / count)
        modifier.use_collapse_triangulate = True
        bpy.context.view_layer.objects.active = obj
        bpy.ops.object.modifier_apply(modifier=modifier.name)
scene.render.engine = 'CYCLES'
scene.cycles.samples = 1
scene.cycles.bake_type = 'DIFFUSE'
scene.render.bake.target = 'VERTEX_COLORS'
scene.render.bake.use_pass_direct = False
scene.render.bake.use_pass_indirect = False
scene.render.bake.use_pass_color = True
if textured_materials:
    # Preserve original image sampling in its named UV map. Bake the full glaze
    # shader to a second, non-overlapping UV atlas before changing millimetre space.
    for obj in objects:
        materials=[m for m in obj.data.materials if m in textured_materials]
        if not materials:
            continue
        bpy.ops.object.select_all(action='DESELECT')
        obj.select_set(True);bpy.context.view_layer.objects.active=obj
        uv=obj.data.uv_layers.new(name='Web_Glaze_UV')
        obj.data.uv_layers.active=uv;uv.active_render=True
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=math.radians(72),island_margin=.004,area_weight=.5)
        bpy.ops.object.mode_set(mode='OBJECT')
        atlas=bpy.data.images.new('Whale cup | original artwork and glaze',width=4096,height=4096,alpha=False)
        atlas.colorspace_settings.name='sRGB'
        for material in materials:
            node=material.node_tree.nodes.new('ShaderNodeTexImage');node.image=atlas
            material.node_tree.nodes.active=node
        scene.render.bake.target='IMAGE_TEXTURES';scene.render.bake.margin=12
        print('Baking original artwork and inner glaze to 4K atlas',len(obj.data.polygons),flush=True)
        bpy.ops.object.bake(type='DIFFUSE')
        atlas.filepath_raw=str(OUT/'whale-cup-basecolor.jpg');atlas.file_format='JPEG'
        scene.render.image_settings.quality=95;atlas.save();atlas.pack()
        for material in materials:
            nodes=material.node_tree.nodes
            shader=next(n for n in nodes if n.type=='BSDF_PRINCIPLED')
            for link in list(shader.inputs['Base Color'].links):material.node_tree.links.remove(link)
            tex=nodes.new('ShaderNodeTexImage');tex.image=atlas
            uv_node=nodes.new('ShaderNodeUVMap');uv_node.uv_map=uv.name
            material.node_tree.links.new(uv_node.outputs['UV'],tex.inputs['Vector'])
            material.node_tree.links.new(tex.outputs['Color'],shader.inputs['Base Color'])
        for other in list(obj.data.uv_layers):
            if other.name!=uv.name:obj.data.uv_layers.remove(other)
else:
    bpy.context.view_layer.objects.active=objects[0]
    bpy.ops.object.join();objects=[bpy.context.object]
    cup=objects[0]
    colour=cup.data.color_attributes.new(name='Color',type='BYTE_COLOR',domain='CORNER')
    cup.data.color_attributes.active_color=colour
    print('Baking original procedural colours',len(cup.data.polygons),flush=True)
    bpy.ops.object.bake(type='DIFFUSE')
    for material in cup.data.materials:
        shader=next((n for n in material.node_tree.nodes if n.type=='BSDF_PRINCIPLED'),None)
        if not shader:continue
        node=material.node_tree.nodes.new('ShaderNodeVertexColor');node.layer_name='Color'
        for link in list(shader.inputs['Base Color'].links):material.node_tree.links.remove(link)
        material.node_tree.links.new(node.outputs['Color'],shader.inputs['Base Color'])
bpy.ops.object.select_all(action='DESELECT')
for obj in objects:obj.select_set(True)
bpy.context.view_layer.objects.active=objects[0]
bpy.ops.object.join();cup=bpy.context.object
cup.name='Whale cup | original artwork' if textured_materials else 'Whale cup | original sculpted relief'
cup.data.name='Whale cup | web geometry'
# Source coordinates are millimetres. glTF uses metres, independent of source display units.
bpy.context.view_layer.update()
bottom = min((cup.matrix_world @ Vector(p)).z for p in cup.bound_box)
cup.matrix_world = Matrix.Scale(.001, 4) @ Matrix.Translation((0, 0, -bottom)) @ cup.matrix_world
scene.unit_settings.scale_length = 1
bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
cup.data.calc_loop_triangles()
target = OUT / 'whale-cup.glb'
bpy.ops.export_scene.gltf(filepath=str(target), export_format='GLB', use_selection=True,
    export_yup=True, export_animations=False, export_cameras=False, export_lights=False,
    export_texcoords=bool(textured_materials), export_normals=True, export_materials='EXPORT',
    export_image_format='JPEG',export_jpeg_quality=95,
    export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
    export_draco_position_quantization=14, export_draco_color_quantization=10,
    export_attributes=False)
decoder_source = ROOT / 'node_modules/three/examples/jsm/libs/draco/gltf'
decoder_target = OUT / 'draco'
decoder_target.mkdir(exist_ok=True)
for name in ('draco_wasm_wrapper.js','draco_decoder.wasm'):
    shutil.copy2(decoder_source / name, decoder_target / name)
report = {'source':source.name, 'sourceSha256':hashlib.sha256(source.read_bytes()).hexdigest(),
    'sourceObjects':original_count, 'sourcePolygons':before,
    'triangles':len(cup.data.loop_triangles), 'bytes':target.stat().st_size,
    'dimensionsMetres':[round(v,6) for v in cup.dimensions],
    'colour':'Original artwork and procedural glaze baked to 4096px UV texture' if textured_materials else 'Original procedural diffuse colours baked to vertex colours',
    'sourceTextures':[{'name':image.name,'size':list(image.size)} for image in texture_sources],
    'compression':'KHR_draco_mesh_compression, self-hosted decoder',
    'units':'metres', 'up':'Y', 'front':'+Z', 'sourceUnchanged':True}
(OUT / 'whale-cup.json').write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding='utf8')
print('CUP_EXPORT', json.dumps(report), flush=True)
