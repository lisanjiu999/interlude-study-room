"""Render both seats from the supplied Blender room. Changes are in memory only."""
import bpy
import json
import os
import re
import sys
from pathlib import Path
from mathutils import Matrix, Vector
import numpy as np
sys.path.insert(0,str(Path(__file__).parent))
from seat_setup import arrange, occupy
from cup_asset import load_cup, set_cup_seat, cup_anchors, cup_placements
from woodland import TREE_NAMES, gust_shapes

folder=Path(__file__).resolve().parents[1]/"public/scene"
lighting_only="--lighting-only" in sys.argv
staging=os.environ.get('STUDY_ROOM_LIGHT_STAGE')
if staging:
    folder=Path(staging)
    folder.mkdir(parents=True,exist_ok=True)
scene=bpy.context.scene
camera=scene.camera
scene.render.engine="CYCLES"
prefs=bpy.context.preferences.addons["cycles"].preferences
try:
    prefs.compute_device_type="OPTIX"
    prefs.get_devices()
    for device in prefs.devices:
        device.use=device.type=="OPTIX"
    if any(d.use for d in prefs.devices): scene.cycles.device="GPU"
except Exception as error:
    print(error)
quick="--draft" in sys.argv
scene.cycles.samples=8 if quick else 160
scene.cycles.use_denoising=True
scene.render.resolution_x=1920
scene.render.resolution_y=1200
scene.render.resolution_percentage=35 if quick else 100
scene.render.image_settings.file_format='WEBP'
scene.render.image_settings.quality=94
scene.render.use_file_extension=True
lamp,cushions=arrange(include_garden=not any(flag in sys.argv for flag in ('--contacts-only','--geometry-only')))
cup=load_cup()
def export_keyboard():
    rows = {}
    for obj in scene.objects:
        match = re.fullmatch(r'Laptop key ([0-9]+) ([0-9]+)', obj.name)
        if not match:
            continue
        row, column = map(int, match.groups())
        corners = [obj.matrix_world @ Vector(p) for p in obj.bound_box]
        top = max(p.z for p in corners)
        center = sum(corners, Vector()) / len(corners)
        rows.setdefault(row, {})[column] = [round(v, 6) for v in (center.x, top, -center.y)]
    if not rows or any(set(row) != set(range(13)) for row in rows.values()):
        raise ValueError('Incomplete laptop key geometry')
    return [[rows[r][c] for c in sorted(rows[r])] for r in range(len(rows))]

keyboard = export_keyboard()
# Refresh contact data from the same furniture transforms without rerendering either plate.
if '--contacts-only' in sys.argv:
    path = folder / 'seats.json'
    metadata = json.loads(path.read_text(encoding='utf8'))
    metadata['keyboard'] = keyboard
    path.write_text(json.dumps(metadata, indent=2), encoding='utf8')
    print('Keycap rows:', len(keyboard), 'first:', keyboard[0][0], 'last:', keyboard[-1][-1])
    sys.exit(0)
if '--geometry-only' in sys.argv:
    occupy(cushions,'both')
    set_cup_seat(cup,'computer')
    exec((Path(__file__).parent/'export_room.py').read_text(),{'__file__':str(Path(__file__).parent/'export_room.py')})
    sys.exit(0)
# Match the visibility used by Cycles when tracing through the glazing.
for obj in scene.objects:
    if obj.hide_render: obj.hide_set(True)
bpy.context.view_layer.update()
three=Matrix(((1,0,0,0),(0,0,1,0),(0,-1,0,0),(0,0,0,1)))
shots={
    "sofa":((1.30,-.64,1.31),(-.72,1.86,.88),32,.50),
    "computer":((1.43,5.56,1.43),(-.32,4.77,1.09),27,.57)
}
result={'readingLamp':lamp, 'keyboard':keyboard, 'cup':cup_anchors(), 'cupPlacements':cup_placements()}
work=folder if staging else folder.parents[1]/'output/woodland'
work.mkdir(parents=True,exist_ok=True)
shapes=list(gust_shapes()) if not quick and '--mask-only' not in sys.argv else []
for key,(location,look,lens,focus) in shots.items():
    occupy(cushions,key)
    set_cup_seat(cup,key)
    camera.location=location
    camera.rotation_euler=(Vector(look)-Vector(location)).to_track_quat('-Z','Y').to_euler()
    camera.data.lens=lens
    camera.data.dof.focus_object=None
    camera.data.dof.focus_distance=(Vector(location)-Vector(look)).length
    camera.data.dof.aperture_fstop=5.6
    camera.data.shift_x=0
    camera.data.shift_y=0
    bpy.context.view_layer.update()
    graph=bpy.context.evaluated_depsgraph_get()
    cam_world=three@camera.matrix_world
    proj=camera.calc_matrix_camera(graph,x=1920,y=1200)
    result[key]={"cameraWorld":list(np.array(cam_world).T.flatten()),"projection":list(np.array(proj).T.flatten()),"center":focus}
    scene.render.filepath=str((work if quick else folder)/(key+("-draft" if quick else "")+".webp"))
    if "--mask-only" not in sys.argv:
        bpy.ops.render.render(write_still=True)
        if not quick:
            for obj in cup.children_recursive:obj.hide_render=True
            scene.render.filepath=str(folder/(key+'-empty.webp'))
            bpy.ops.render.render(write_still=True)
            for mesh,rest,bent in shapes:
                mesh.vertices.foreach_set('co',bent)
                mesh.update()
            scene.render.filepath=str(work/(key+'-bent.webp'))
            bpy.ops.render.render(write_still=True)
            for mesh,rest,bent in shapes:
                mesh.vertices.foreach_set('co',rest)
                mesh.update()
            for obj in cup.children_recursive:obj.hide_render=False
    if not quick and not lighting_only:
        # Two visibility channels, with canopy travel weighted by height above each root.
        inv=proj.inverted()
        rows,cols=300,480
        mask=np.zeros((rows,cols),dtype=np.uint8)
        leaves=np.zeros_like(mask)
        glass=np.zeros_like(mask)
        barriers=np.zeros_like(mask)
        current=np.zeros((rows,cols,2),np.float32)
        view_projection=proj@camera.matrix_world.inverted()
        # A scattering volume has no opaque surface. Remove its bounds from ray queries.
        air=bpy.data.objects['River valley | moist air']
        air.hide_set(True)
        bpy.context.view_layer.update()
        for y in range(rows):
            for x in range(cols):
                sample=inv@Vector(((x+.5)/cols*2-1,1-(y+.5)/rows*2,0,1))
                direction=(camera.matrix_world.to_3x3() @ sample.to_3d()).normalized()
                hit,point,normal,index,obj,matrix=scene.ray_cast(graph,camera.location,direction)
                if hit and obj.name.startswith("Window | optical glazing"):
                    glass[y,x]=255
                    hit,point,normal,index,obj,matrix=scene.ray_cast(graph,point+direction*.025,direction)
                if hit and obj.name.startswith(("River • clear jade water","Water •")):
                    mask[y,x]=255
                    # Project one metre downstream into the fixed camera's normalized image.
                    uv0=view_projection@point.to_4d()
                    uv1=view_projection@(point+Vector((0,1,0))).to_4d()
                    current[y,x]=[(uv1[i]/uv1.w-uv0[i]/uv0.w)*.5 for i in (0,1)]
                if hit and obj.name.startswith(('Rain-darkened stones','Terraced near bank','Terraced far bank')):
                    barriers[y,x]=255
                if hit and obj.name.startswith(TREE_NAMES):
                    rise=max(0, point.z-obj.location.z)
                    height=obj.dimensions.z
                    leaves[y,x]=int(255*min(1,max(0,(rise/max(.1,height)-.15)*1.45)))
        (folder/(key+"-water.bin")).write_bytes(mask.tobytes())
        (work/(key+"-canopy.bin")).write_bytes(leaves.tobytes())
        (work/(key+"-aperture.bin")).write_bytes(glass.tobytes())
        np.savez_compressed(work/(key+'-current.npz'),flow=current,barriers=barriers)
        air.hide_set(False)
        bpy.context.view_layer.update()
        print(key,"water and canopy pixels",np.count_nonzero(mask),np.count_nonzero(leaves))
        assert np.count_nonzero(mask)>400 and np.count_nonzero(leaves)>400
if not quick and not lighting_only:
    (folder/"seats.json").write_text(json.dumps(result,indent=2))
if not quick and not lighting_only:
    occupy(cushions,'both')
    exec((Path(__file__).parent/"export_room.py").read_text(),{"__file__":str(Path(__file__).parent/"export_room.py")})

