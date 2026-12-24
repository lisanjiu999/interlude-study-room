"""Shape the window-seat textiles and the light travelling across the riverbank."""
import math
import bpy


def shape_pillows():
    pillows = sorted((o for o in bpy.context.scene.objects if o.name.startswith('Bench back pillow')), key=lambda o:o.name)
    for seed, pillow in enumerate(pillows):
        source = pillow.data.materials[0]
        verts, faces = [], []
        steps, rings = 112, 26
        # A stuffed centre pulls away from a pinched sewn perimeter. Creases branch
        # inward from the four corners, losing amplitude under the filling.
        def surface(angle, r, side):
            c, s = math.cos(angle), math.sin(angle)
            yy = math.copysign(abs(c)**.46,c)
            zz = math.copysign(abs(s)**.46,s)
            bulge = max(0,1-r**3.25)**.68
            edge = math.exp(-((r-.935)/.035)**2)
            folds = math.sin(15*angle+5*r+seed)*(.45+.55*abs(math.sin(2*angle))**3)
            depth = .004 + (.091+.008*seed)*bulge - .006*edge + .010*folds*math.sin(math.pi*r)**.5*r**2
            y = .245*r*yy*(1-.055*(1-abs(zz))**2)
            z = .241*r*zz*(1-.06*(1-abs(yy))**2) + .008*r*r*yy
            return (side*depth,y,z)
        for side in (-1,1):
            centre=len(verts)
            verts.append(surface(0,0,side))
            for ring in range(1,rings+1):
                for i in range(steps):
                    verts.append(surface(math.tau*i/steps,ring/rings,side))
            for i in range(steps):
                j=(i+1)%steps
                tri=(centre,centre+1+i,centre+1+j)
                faces.append(tri if side>0 else tri[::-1])
                for k in range(rings-1):
                    a=centre+1+k*steps
                    quad=(a+i,a+i+steps,a+j+steps,a+j)
                    faces.append(quad if side>0 else quad[::-1])
        outer=1+(rings-1)*steps
        second=1+rings*steps
        for i in range(steps):
            j=(i+1)%steps
            faces.append((outer+i,outer+j,second+outer+j,second+outer+i))
        mesh=bpy.data.meshes.new('Filled linen cushion')
        mesh.from_pydata(verts,[],faces)
        mesh.materials.append(source)
        layer=mesh.uv_layers.new(name='Surface metres')
        for poly in mesh.polygons:
            poly.use_smooth=True
            for li in poly.loop_indices:
                x,y,z=verts[mesh.loops[li].vertex_index]
                layer.data[li].uv=(y,z)
        pillow.modifiers.clear()
        pillow.data=mesh
        pillow.rotation_euler.x+=(-.12,.16,-.08)[seed%3]
        pillow.rotation_euler.y-=(.08,.15,.07)[seed%3]
        pillow.location.z-=.015
        # A continuous fabric cord around the join catches a fine grazing highlight.
        curve=bpy.data.curves.new('Stitched welt','CURVE')
        curve.dimensions='3D'
        curve.bevel_depth=.0024
        curve.bevel_resolution=2
        spline=curve.splines.new('POLY')
        spline.points.add(steps-1)
        for i,point in enumerate(spline.points):
            _,y,z=surface(math.tau*i/steps,1,1)
            point.co=(0,y,z,1)
        spline.use_cyclic_u=True
        welt=bpy.data.objects.new('Window cushion | welt',curve)
        pillow.users_collection[0].objects.link(welt)
        welt.parent=pillow
        curve.materials.append(source)


def daylight():
    lights=bpy.data.objects
    lights['Window broad soft light'].data.color=(.87,.93,1.)
    lights['Window broad soft light'].data.energy=162
    lights['Room bounce fill'].data.energy=24
    lights['Afternoon sun'].data.angle=math.radians(4.5)
    # Confine the medium to the outdoor terrain. The first tree is in clear air;
    # camera rays to the far bank accumulate extinction over tens of metres.
    bpy.ops.mesh.primitive_cube_add(size=1,location=(-62,15,7))
    air=bpy.context.object
    air.name='River valley | moist air'
    air.dimensions=(108,230,31)
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    air.display_type='WIRE'
    air['atmosphere']=True
    mat=bpy.data.materials.new('River valley | daylight scattering')
    mat.use_nodes=True
    nodes=mat.node_tree.nodes
    nodes.clear()
    output=nodes.new('ShaderNodeOutputMaterial')
    volume=nodes.new('ShaderNodeVolumeScatter')
    volume.inputs['Color'].default_value=(.82,.91,1.,1.)
    volume.inputs['Density'].default_value=.0026
    volume.inputs['Anisotropy'].default_value=.26
    mat.node_tree.links.new(volume.outputs[0],output.inputs['Volume'])
    air.data.materials.append(mat)
