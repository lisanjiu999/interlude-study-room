"""Run with Blender -b -Y study_room_after_rain_photoreal.blend -P scripts/export_room.py.
Export the real interior as one indexed depth mesh, in glTF / Three coordinates.
The fixed camera and a Cycles plate reproduce the original shading exactly.
"""
import bpy
import numpy as np
import json
import struct
from pathlib import Path
from mathutils import Matrix
scene = bpy.context.scene
camera = scene.camera
graph = bpy.context.evaluated_depsgraph_get()
folder = Path(__file__).resolve().parents[1] / "public/scene"
folder.mkdir(parents=True,exist_ok=True)
positions, faces = [], []
count = 0
included = 0
world_to_three = Matrix(((1,0,0,0),(0,0,1,0),(0,-1,0,0),(0,0,0,1)))
cup_root = bpy.data.objects.get('Whale cup | seat prop')
cup_objects = set(cup_root.children_recursive) if cup_root else set()
for obj in scene.objects:
    # Cup placement changes with the seat; its plate already contains its silhouette.
    if obj in cup_objects or obj.get('atmosphere'):
        continue
    if obj.hide_render or obj.type not in {"MESH","CURVE","FONT"}:
        continue
    if not any(c.name.startswith(("01 ","01B","02 ","03 ","04 ","05 ","06 ","07 ","08 ")) for c in obj.users_collection):
        continue
    # The render meshes retain full upholstery detail. Depth needs the loaded silhouette only.
    if obj.name in ('Lounge generous seat cushion','Chair molded seat cushion'):
        reduce=obj.modifiers.new('Depth proxy','DECIMATE')
        reduce.ratio=.032
        bpy.context.view_layer.update()
    evaluated = obj.evaluated_get(graph)
    mesh = evaluated.to_mesh()
    if not mesh:
        continue
    mesh.calc_loop_triangles()
    if len(mesh.loop_triangles):
        xyz = np.empty(len(mesh.vertices)*3, dtype="float32")
        mesh.vertices.foreach_get("co",xyz)
        triangles = np.empty(len(mesh.loop_triangles)*3, dtype="int32")
        mesh.loop_triangles.foreach_get("vertices",triangles)
        mat = np.array(world_to_three @ obj.matrix_world)
        positions.append((xyz.reshape(-1,3) @ mat[:3,:3].T + mat[:3,3]).astype("<f4"))
        faces.append((triangles + count).astype("<u4"))
        count += len(mesh.vertices)
        included += 1
    evaluated.to_mesh_clear()
points = np.concatenate(positions)
indices = np.concatenate(faces)
# Quantize world-space millimetres and merge shared coordinates. Depth needs no UV seams.
points, remap = np.unique(np.round(points*1000).astype("<i2"), axis=0, return_inverse=True)
indices = remap[indices].astype("<u4")
(folder / "room.geometry").write_bytes(struct.pack("<II",len(points),len(indices)) + points.tobytes() + indices.tobytes())
project = camera.calc_matrix_camera(graph,x=2048,y=2048)
transform = world_to_three @ camera.matrix_world
meta = {"source":Path(bpy.data.filepath).name,"objects":included,"triangles":len(indices)//3,
        "cameraWorld":list(np.array(transform).T.flatten()),"projection":list(np.array(project).T.flatten())}
(folder / "room.json").write_text(json.dumps(meta,indent=2),encoding="utf8")
print("ROOM", included, len(points),len(indices)//3)

