"""Export the Cycles plates and calibrated renderer assets."""
import json
import shutil
import struct

import bpy
import numpy as np
from bpy_extras.object_utils import world_to_camera_view
from mathutils import Matrix, Vector

from cup_asset import SEATS, cup_anchors, cup_placements, load_cup, set_cup_seat
from .furniture import keyboard
from .palette import DETAIL, GLASS, OUTSIDE, ROOM
from .props_and_lamps import DESK_LAMP, DESK_TARGET, READ_LAMP, READ_TARGET

THREE = Matrix(((1,0,0,0),(0,0,1,0),(0,-1,0,0),(0,0,0,1)))


def vector(point):
    return [round(v,6) for v in (point[0],point[2],-point[1])]


def matrix(value):
    return [value[row][column] for column in range(4) for row in range(4)]


def write_json(path, value):
    path.write_text(json.dumps(value,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')


def depth(scene, folder):
    vertices, faces = [], []
    offset=0
    included=0
    graph=bpy.context.evaluated_depsgraph_get()
    for obj in scene.objects:
        assert obj.get("ws_class") in (ROOM,GLASS,DETAIL,OUTSIDE),obj.name
        if obj.get("ws_class")!=ROOM or obj.type not in {"MESH","CURVE"}:
            continue
        simplify=obj.get("ws_simplify")
        mod=None
        if simplify:
            mod=obj.modifiers.new("Depth simplification","DECIMATE")
            mod.ratio=simplify
            bpy.context.view_layer.update()
        evaluated=obj.evaluated_get(graph)
        data=evaluated.to_mesh()
        try:
            data.calc_loop_triangles()
            xyz=np.empty(len(data.vertices)*3,dtype=np.float32)
            ix=np.empty(len(data.loop_triangles)*3,dtype=np.int32)
            data.vertices.foreach_get("co",xyz)
            data.loop_triangles.foreach_get("vertices",ix)
            transform=np.array(THREE @ evaluated.matrix_world)
            vertices.append(xyz.reshape(-1,3)@transform[:3,:3].T+transform[:3,3])
            faces.append(ix.reshape(-1,3)+offset)
            offset+=len(data.vertices)
            included+=1
        finally:
            evaluated.to_mesh_clear()
            if mod:
                obj.modifiers.remove(mod)
                bpy.context.view_layer.update()
    points=np.round(np.concatenate(vertices)*1000)
    assert np.max(np.abs(points))<32767
    points, inverse=np.unique(points.astype("<i2"),axis=0,return_inverse=True)
    triangles=inverse[np.concatenate(faces)].astype("<u4")
    triangles=triangles[(triangles[:,0]!=triangles[:,1])&(triangles[:,1]!=triangles[:,2])&(triangles[:,0]!=triangles[:,2])]
    assert 40000<=len(triangles)<=100000,len(triangles)
    (folder/"room.geometry").write_bytes(struct.pack("<II",len(points),triangles.size)+points.tobytes()+triangles.tobytes())
    return {"objects":included,"triangles":len(triangles)}


def png(path, rgba):
    # Use raw image pixels so the exact neutral vector survives PNG and color management.
    image = bpy.data.images.new(path.stem,480,300,alpha=True,is_data=True)
    pixels = np.tile(np.array(rgba,dtype=np.float32),(480*300,1))
    image.pixels.foreach_set(pixels.ravel())
    image.filepath_raw = str(path)
    image.file_format='PNG'
    image.save()
    bpy.data.images.remove(image)


def render(scene, path):
    scene.render.filepath=str(path)
    bpy.ops.render.render(write_still=True)


def room_metadata(scene, root, folder, shots, set_camera):
    pack_path=root/"public/scene/room-pack.json"
    pack=json.loads(pack_path.read_text(encoding="utf-8"))
    pack.update(id="whale-sunroom",title="间奏 · 鲸歌花房",subtitle="临海的晴空玻璃书屋")
    pack["lighting"]["deskLamp"].update(position=vector(DESK_LAMP),target=vector(DESK_TARGET))
    pack["decorSlots"][1].update(position=[-.92,.892,-5.56],label="圆拱书龛底台",seat="sofa",hint="花房共读视角可见")
    pack["decorSlots"][0].update(label="阅读椅边桌",hint="花房共读视角可见")
    pack["decorSlots"][2]["hint"]="拱龛自习视角可见"
    pack["seats"]["sofa"].update(label="花房共读",swapTitle="换到拱龛书桌",
        partnerDesc="她在阳光花房里安静读书。")
    pack["seats"]["computer"].update(label="拱龛自习",switchHint="去阅读椅",swapTitle="换到云朵阅读椅",
        partnerDesc="她在拱龛书桌前整理笔记。")
    seats={"readingLamp":{"origin":vector(READ_LAMP),"target":vector(READ_TARGET)},
           "keyboard":keyboard(scene),"cup":cup_anchors(),"cupPlacements":cup_placements()}
    for seat in shots:
        camera=set_camera(scene,seat)
        graph=bpy.context.evaluated_depsgraph_get()
        projection=camera.calc_matrix_camera(graph,x=1920,y=1200)
        seats[seat]={"cameraWorld":matrix(THREE@camera.matrix_world),"projection":matrix(projection),"center":shots[seat][3]}
        pools={"lampA":(READ_LAMP,READ_TARGET),"lampB":(DESK_LAMP,DESK_TARGET)}
        if seat=="computer":
            pools["lampA"],pools["lampB"]=pools["lampB"],pools["lampA"]
        for name,points in pools.items():
            projected=[world_to_camera_view(scene,camera,Vector(p)) for p in points]
            pack["seats"][seat]["lampPools"][name]=[round(coord,6) for p in projected for coord in p[:2]]
    write_json(folder/"seats.json",seats)
    write_json(folder/"room-pack.json",pack)
    return seats


def spherical_harmonics(path, root):
    # Reuse the existing Blender HDR integration and its Three.js basis.
    source=(root/"scripts/render_cup_probes.py").read_text(encoding="utf-8")
    start=source.index("def diffuse_coefficients(")
    end=source.index("\nprobes=",start)
    scope={"np":np,"bpy":bpy}
    exec(compile(source[start:end],"render_cup_probes.py","exec"),scope)
    return scope["diffuse_coefficients"](path)


def probes(scene, root, folder, work, suffix=""):
    camera=scene.camera
    camera.data.type='PANO'
    camera.data.panorama_type='EQUIRECTANGULAR'
    camera.data.clip_start=.008
    camera.rotation_euler=Vector((1,0,0)).to_track_quat('-Z','Y').to_euler()
    scene.cycles.samples=40
    scene.render.resolution_x,scene.render.resolution_y=512,256
    scene.render.image_settings.file_format='HDR'
    scene.render.image_settings.color_mode='RGB'
    diffuse={}
    for seat,chest in {"sofa":(-.48,1.66,1.12),"computer":(-.19,4.76,1.16)}.items():
        camera.location=Vector(SEATS[seat]["position"])+Vector((0,0,.065))
        render(scene,folder/(seat+suffix+"-cup.hdr"))
        camera.location=chest
        incident=work/(seat+suffix+"-incident.hdr")
        render(scene,incident)
        diffuse[seat]=spherical_harmonics(incident,root)
    write_json(folder/("seat-light"+suffix+".json"),diffuse)


def bake(scene, root, work, shots, set_camera):
    folder=work/"runtime"
    folder.mkdir(exist_ok=True)
    scene.render.resolution_percentage=100
    scene.render.image_settings.file_format="WEBP"
    scene.render.image_settings.quality=97
    scene.cycles.samples=256
    scene.cycles.use_adaptive_sampling=False
    scene.cycles.max_bounces=8
    scene.cycles.transparent_max_bounces=9
    # Keep an editable master without the cup duplicated or a probe camera active.
    set_camera(scene,"sofa")
    bpy.ops.wm.save_as_mainfile(filepath=str(work/"whale_sunroom.blend"))
    seats=room_metadata(scene,root,folder,shots,set_camera)
    info=depth(scene,folder)
    write_json(folder/"room.json",{**info,"source":"whale_sunroom.blend",
               **{key:seats["sofa"][key] for key in ("cameraWorld","projection")}})
    print("Depth mesh:",info,flush=True)
    cup=load_cup()
    for obj in [cup,*cup.children_recursive]:
        obj["ws_class"]=DETAIL
    for seat in shots:
        set_camera(scene,seat)
        set_cup_seat(cup,seat)
        for obj in cup.children_recursive:
            obj.hide_render=False
        render(scene,folder/(seat+".webp"))
        for obj in cup.children_recursive:
            obj.hide_render=True
        render(scene,folder/(seat+"-empty.webp"))
        shutil.copyfile(folder/(seat+"-empty.webp"),folder/(seat+"-wind.webp"))
        png(folder/(seat+"-current.png"),(0,0,0,0))
        png(folder/(seat+"-flow.png"),(128/255,128/255,0,1))
        (folder/(seat+"-water.bin")).write_bytes(bytes(480*300))
    probes(scene,root,folder,work)
    # Re-open the packed, cup-free master to restore the perspective camera and color settings.
    from .evening import bake_night
    bpy.ops.wm.open_mainfile(filepath=str(work/"whale_sunroom.blend"))
    bake_night(bpy.context.scene,folder,shots,set_camera)
    probes(bpy.context.scene,root,folder,work,"-night")
    print("Baked runtime package:",folder,flush=True)

