"""Place the colour-baked supplied cup in the render copy."""
from pathlib import Path
import bpy
from mathutils import Matrix, Vector

SEATS = {
    'sofa': {'position':(-.620, 1.250, .5680), 'angle':3.141592653589793},
    'computer': {'position':(.085, 5.005, .7834), 'angle':0.0},
}

def load_cup():
    portable = Path(__file__).resolve().parents[1] / 'public/scene/whale-cup.glb'
    if not portable.is_file():
        raise FileNotFoundError('Run scripts/prepare_cup.py before rendering the room: ' + str(portable))
    # Bake colours in the original millimetre space before any room transforms.
    # A direct instance changes Geometry.Position and corrupts the procedural inner glaze.
    previous = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(portable))
    objects = set(bpy.context.scene.objects) - previous
    root = bpy.data.objects.new('Whale cup | seat prop', None)
    bpy.context.scene.collection.objects.link(root)
    for obj in objects:
        if obj.parent not in objects:
            world = obj.matrix_world.copy()
            obj.parent = root
            obj.matrix_world = world
    for name in ('Coffee mug', 'Coffee mug handle', 'Coffee liquid'):
        obj = bpy.data.objects.get(name)
        if obj:
            obj.hide_render = True
    return root

def set_cup_seat(root, seat):
    placement = SEATS[seat]
    root.matrix_world = (Matrix.Translation(Vector(placement['position']))
                         @ Matrix.Rotation(placement['angle'], 4, 'Z'))
    bpy.context.view_layer.update()

def cup_anchors():
    return {seat: [p['position'][0], p['position'][2] + .049, -p['position'][1]] for seat, p in SEATS.items()}

def cup_placements():
    # Blender +Z becomes Three +Y under this proper rotation; yaw keeps its sign.
    return {seat:{'position':[p['position'][0],p['position'][2],-p['position'][1]],'rotation':p['angle']} for seat,p in SEATS.items()}
