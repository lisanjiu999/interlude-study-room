"""Re-light the saved daytime room for the second time-of-day plate."""
import math
import random

import bpy

from .palette import OUTSIDE, material, mesh
from .props_and_lamps import light


def stars():
    rng = random.Random(526)
    points, faces = [], []
    for _ in range(970):
        x,y,z = -250,rng.uniform(-380,535),rng.uniform(10,95)
        r = rng.uniform(.048,.185)
        i = len(points)
        points.extend(((x,y-r,z),(x,y,z-r),(x,y+r,z),(x,y,z+r)))
        faces.append((i,i+1,i+2,i+3))
    star = material("Starlight",(.64,.83,1),emission=2.2)
    mesh("WS_OUT_Starlight",points,faces,star,OUTSIDE)


def relight(scene):
    sky = scene.world.node_tree
    background = next(n for n in sky.nodes if n.type=="BACKGROUND")
    tint = sky.nodes.new("ShaderNodeVectorMath")
    tint.operation = "MULTIPLY"
    tint.inputs[1].default_value = (.014,.032,.082)
    sky.links.new(background.inputs["Color"].links[0].from_socket,tint.inputs[0])
    sky.links.new(tint.outputs[0],background.inputs["Color"])
    moon = scene.objects["WS_LIGHT_SeaSun"].data
    moon.color = (.28,.46,1)
    moon.energy = .18
    moon.angle = math.radians(9)
    for name,power,color in (
        ("WindowBounce", 6, (.18,.36,1)),
        ("Jellyfish_WarmPool", 15, (1,.62,.27)),
        ("DeskLamp_Pool", 6, (1,.66,.32)),
        ("Alcove_Wash", 4, (1,.56,.25)),
    ):
        lamp = scene.objects["WS_LIGHT_"+name].data
        lamp.color = color
        lamp.energy = power
    light("WS_LIGHT_ShelfWash","AREA",(-.92,5.812,2.18),1.25,(1,.654,.31),.16,
          (-.92,5.89,1.42))
    light("WS_LIGHT_ReadingSpill","AREA",(-.44,1.37,1.638),8,(1,.73,.46),.28,
          (-.5,1.61,.48))
    for mat in bpy.data.materials:
        if not mat.use_nodes or not mat.name.startswith("WS_Mat_"):
            continue
        shader = next((n for n in mat.node_tree.nodes if n.type=="BSDF_PRINCIPLED"),None)
        if shader and shader.inputs["Emission Strength"].default_value:
            shader.inputs["Emission Strength"].default_value *= .025
    stars()
    for name,strength,color in (
        ("LighthouseLantern",8,(1,.56,.18)), ("LighthouseWhite",.077,(.26,.46,1)),
        ("SeaGlints",.44,(.21,.51,1)), ("JellyGlass",.38,(1,.59,.22)),
        ("JellyBulb",10,(1,.67,.26)), ("DeskLampBulb",6,(1,.68,.33)),
        ("LaptopUI",.91,(.06,.185,.326)), ("LaptopInk",1.3,(.44,.72,1)),
        ("PowerLED",1,(.13,.77,.71)),
    ):
        mat = bpy.data.materials["WS_Mat_"+name]
        shader = next(n for n in mat.node_tree.nodes if n.type=="BSDF_PRINCIPLED")
        shader.inputs["Emission Strength"].default_value = strength
        shader.inputs["Emission Color"].default_value = (*color,1)
    for i in range(3):
        mat = bpy.data.materials[f"WS_Mat_CoastalMountain_{i}"]
        shader = next(n for n in mat.node_tree.nodes if n.type=="BSDF_PRINCIPLED")
        socket = shader.inputs["Emission Color"]
        mat.node_tree.links.remove(socket.links[0])
        socket.default_value = (.034,.125,.35,1)
        shader.inputs["Emission Strength"].default_value = .029+.023*i
    amber = material("KeeperGlow",(1,.52,.18),emission=2.3)
    water = bpy.data.materials["WS_Mat_BayWater"]
    water_shader = next(n for n in water.node_tree.nodes if n.type=="BSDF_PRINCIPLED")
    water_shader.inputs["Emission Strength"].default_value = .044
    for obj in scene.objects:
        if obj.name.startswith("WS_OUT_KeeperWindow"):
            obj.data.materials[0] = amber


def bake_night(scene, folder, shots, set_camera):
    relight(scene)
    for seat in shots:
        set_camera(scene,seat)
        scene.render.filepath = str(folder / (seat+"-night.webp"))
        bpy.ops.render.render(write_still=True)
