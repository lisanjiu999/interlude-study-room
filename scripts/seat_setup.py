"""One furnishing layout shared by beauty plates, depth geometry and light probes."""
import math

import bpy
from mathutils import Matrix, Vector
from room_details import apply
from room_daylight import daylight, shape_pillows
from ceiling_lights import add_ceiling_lights


def build_cushion(name, hips, facing, soft):
    obj=bpy.data.objects[name]
    # Sample the entire bevelled surface, retaining the source upholstery UVs.
    sub=obj.modifiers.new('Contact surface resolution','SUBSURF')
    sub.subdivision_type='SIMPLE'
    sub.levels=sub.render_levels=4
    graph=bpy.context.evaluated_depsgraph_get()
    mesh=bpy.data.meshes.new_from_object(obj.evaluated_get(graph),preserve_all_data_layers=True,depsgraph=graph)
    obj.modifiers.clear()
    obj.data=mesh
    inv=obj.matrix_world.inverted()
    hip=inv@Vector(hips)
    front=(inv.to_3x3()@Vector(facing)).normalized()
    side=Vector((-front.y,front.x,0))
    height=max(v.co.z for v in mesh.vertices)
    hx=max(v.co.x for v in mesh.vertices)
    hy=max(v.co.y for v in mesh.vertices)
    base=obj.shape_key_add(name='Empty')
    load=obj.shape_key_add(name='Seated')
    depth=.038 if soft else .012
    for i,v in enumerate(mesh.vertices):
        p=v.co.copy()
        upper=max(0,min(1,(p.z/height+1)/2))
        edge=max(0,1-(p.x/hx)**6)*max(0,1-(p.y/hy)**6)
        loft=depth*.74*edge*upper
        base.data[i].co.z+=loft
        delta=p-hip
        u=delta.dot(side)
        t=delta.dot(front)
        pelvis=math.exp(-(u/.195)**4-(t/.19)**4)
        thighs=math.exp(-((abs(u)-.085)/.092)**2-((t-.225)/.19)**4)
        pressure=1-(1-pelvis)*(1-.78*thighs)
        shoulders=.18*math.exp(-((abs(u)-.235)/.045)**2-(t/.26)**4)
        load.data[i].co.z+=loft+depth*upper**1.6*(shoulders-pressure)
        load.data[i].co.x+=.006*(p.x/hx)**5*upper*math.exp(-(t/.29)**4)*(1 if soft else .35)
    mesh.update()
    return load


def arrange(include_garden=True):
    chair=bpy.data.collections['07 ERGONOMIC OFFICE CHAIR']
    chair_objects=set(chair.objects)
    for obj in chair_objects:
        if obj.parent not in chair_objects:
            obj.matrix_world=Matrix.Translation(Vector((-.62,.277,0)))@obj.matrix_world
    for obj in bpy.context.scene.objects:
        if obj.name.startswith(('Laptop ','Screen notes line','Screen navigation sidebar')):
            obj.location.y-=.155
    bpy.context.view_layer.update()
    lamp=apply(include_garden=include_garden)
    shape_pillows()
    daylight()
    add_ceiling_lights()
    cushions={
        'sofa':build_cushion('Lounge generous seat cushion',(-.48,1.634,.655),(0,-1,0),True),
        'computer':build_cushion('Chair molded seat cushion',(-.20,4.704,.668),(0,1,0),False),
    }
    return lamp,cushions


def occupy(cushions,seat):
    for name,key in cushions.items():
        key.value=float(seat=='both' or name==seat)
    bpy.context.view_layer.update()
