"""Build and bend the riverside trees in the render copy of the room."""
from pathlib import Path
import random

import bpy
import numpy as np

TREE_NAMES = ('Bank | near broadleaf', 'Bank | willow grove', 'Garden | orchard',
              'Garden | hedge', 'Hill | wooded', 'Downstream | distant tree')


def build_woodland():
    path = Path(__file__).resolve().parents[1] / 'output/render-assets/jacaranda_tree/jacaranda_tree_1k.blend'
    if not path.is_file():
        raise FileNotFoundError('Run python scripts/fetch_garden_tree.py before rendering the garden.')
    old_images = set(bpy.data.images)
    with bpy.data.libraries.load(str(path), link=False) as (_, assets):
        assets.objects = ['jacaranda_tree_LOD1']
    source = assets.objects[0]
    for image in set(bpy.data.images) - old_images:
        image.filepath = str(path.parent / 'textures' / Path(image.filepath).name)
        if not Path(image.filepath).is_file():
            raise FileNotFoundError(image.filepath)
    rng = random.Random(421)
    scene = bpy.context.scene
    near = bpy.data.objects['Bank | near broadleaf.001']
    # Its spreading crown frames the bank from the desk. A younger tree enters the sofa view.
    young = near.copy()
    near.users_collection[0].objects.link(young)
    young.name = 'Bank | near broadleaf sapling'
    young.location = (-4.78, 2.45, -.48)
    young.rotation_euler.z = 1.83
    def replace(obj, height, spread):
        obj.data = source.data
        scale = height / source.dimensions.z
        obj.scale = (scale * spread, scale * spread, scale)
    replace(near, 5.18, .89)
    replace(young, 3.64, .82)
    for obj in sorted(scene.objects, key=lambda o: o.name):
        if obj.name.startswith(('Garden | orchard', 'Bank | willow grove', 'Hill | wooded')):
            if rng.random() < .32:
                height = obj.dimensions.z * rng.uniform(.98, 1.42)
                replace(obj, height, rng.uniform(.86, 1.03))
    for mat in (bpy.data.materials['tree_small_02_leaves'], source.data.materials[
            next(i for i,m in enumerate(source.data.materials) if 'leaves' in m.name)]):
        leaf = next(n for n in mat.node_tree.nodes if n.type == 'GROUP')
        leaf.inputs['Wetness'].default_value = .17
        leaf.inputs['Darken variation'].default_value = .28
        leaf.inputs['Darken amount'].default_value = .12
        # A small canopy-to-canopy shift keeps the same source maps in a coherent daylight palette.
        info = mat.node_tree.nodes.new('ShaderNodeObjectInfo')
        hue = mat.node_tree.nodes.new('ShaderNodeMapRange')
        hue.inputs['To Min'].default_value = .458
        hue.inputs['To Max'].default_value = .515
        mat.node_tree.links.new(info.outputs['Random'], hue.inputs['Value'])
        mat.node_tree.links.new(hue.outputs['Result'], leaf.inputs['Hue'])
    bpy.context.view_layer.update()


def gust_shapes():
    """Keep contiguous twig clusters together. Displace tips more than lignified wood."""
    meshes = {o.data for o in bpy.context.scene.objects if o.name.startswith(TREE_NAMES)}
    for mesh in meshes:
        original = np.empty(len(mesh.vertices) * 3, np.float32)
        mesh.vertices.foreach_get('co', original)
        points = original.reshape(-1, 3)
        x, y, z = points.T
        height = z.max() - z.min()
        h = np.clip((z - z.min()) / height, 0, 1)
        radial = np.minimum(np.hypot(x, y) / (.47 * height), 1)
        twig = h ** 1.5 * radial
        branch = np.sin((x * .9 + y * .53 + z * .61) * (8 / height))
        deflected = points.copy()
        deflected[:, 0] += height * (.014 * h**2 + .009 * twig * branch)
        deflected[:, 1] += height * (.018 * h**2 + .007 * twig * branch)
        deflected[:, 2] += height * (.005 * twig * branch - .002 * h**2)
        yield mesh, original, deflected.ravel()
