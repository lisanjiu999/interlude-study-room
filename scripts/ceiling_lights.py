"""Pendant fixtures and their matching Cycles emitters."""
import json
from pathlib import Path

import bpy

from room_details import finish


def add_ceiling_lights():
    spec = json.loads((Path(__file__).resolve().parents[1] / 'src/ceiling-lights.json').read_text())
    ceiling = bpy.data.objects['Ceiling - hide for top view']
    ceiling_height = min((ceiling.matrix_world @ vertex.co).z for vertex in ceiling.data.vertices)
    collection = bpy.data.collections.new('Ceiling | opal pendants')
    bpy.context.scene.collection.children.link(collection)
    metal = finish('Pendant | brushed champagne', (.31, .245, .154), .37)
    next(n for n in metal.node_tree.nodes if n.type == 'BSDF_PRINCIPLED').inputs['Metallic'].default_value = .62
    opal = finish('Pendant | opal diffuser', (.93, .88, .78), .44)
    diffuser = next(n for n in opal.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    diffuser.inputs['Emission Color'].default_value = (1, .84, .64, 1)
    diffuser.inputs['Emission Strength'].default_value = 2.2

    def cylinder(name, x, y, z, radius, depth, material, bevel):
        bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=radius, depth=depth, location=(x,y,z))
        obj = bpy.context.object
        obj.name = name
        for owner in list(obj.users_collection):
            owner.objects.unlink(obj)
        collection.objects.link(obj)
        obj.data.materials.append(material)
        rounding = obj.modifiers.new('Rounded edges', 'BEVEL')
        rounding.width = bevel
        rounding.segments = 3
        obj.modifiers.new('Weighted normals', 'WEIGHTED_NORMAL')

    for fixture in spec['fixtures']:
        zone = fixture['name']
        x, emitter_height, neg_y = fixture['position']
        y = -neg_y
        base = emitter_height + .017
        stem_top = ceiling_height - .018
        cylinder(f'{zone} pendant | ceiling canopy', x,y,ceiling_height-.014,.071,.028,metal,.004)
        cylinder(f'{zone} pendant | stem', x,y,(stem_top+base+.054)/2,.006,stem_top-base-.054,metal,.002)
        cylinder(f'{zone} pendant | shade', x,y,base+.033,.236,.062,metal,.016)
        cylinder(f'{zone} pendant | opal lens', x,y,base+.003,.219,.026,opal,.008)
        source = bpy.data.lights.new(f'{zone} pendant | warm white', 'AREA')
        source.shape = 'DISK'
        source.size = spec['diameter']
        source.energy = spec['watts']
        source.color = spec['color']
        obj = bpy.data.objects.new(source.name, source)
        collection.objects.link(obj)
        obj.location = (x,y,emitter_height)
