"""Render seat-local HDR light probes from the room for the live ceramic material."""
from pathlib import Path
import json
import os
import sys
import bpy
import numpy as np
from mathutils import Vector

sys.path.insert(0,str(Path(__file__).parent))
from cup_asset import SEATS
from seat_setup import arrange,occupy

scene = bpy.context.scene
staging = os.environ.get('STUDY_ROOM_LIGHT_STAGE')
folder = Path(staging) if staging else Path(__file__).resolve().parents[1] / 'public/scene'
folder.mkdir(parents=True, exist_ok=True)
_,cushions=arrange()
for name in ('Coffee mug','Coffee mug handle','Coffee liquid'):
    if obj := scene.objects.get(name):
        obj.hide_render = True
cam = scene.camera
cam.data.type = 'PANO'
cam.data.dof.use_dof = False
cam.data.panorama_type = 'EQUIRECTANGULAR'
cam.data.clip_start = .008
cam.rotation_euler = Vector((1,0,0)).to_track_quat('-Z','Y').to_euler()
scene.render.engine = 'CYCLES'
prefs = bpy.context.preferences.addons['cycles'].preferences
try:
    prefs.compute_device_type = 'OPTIX'
    prefs.get_devices()
    for device in prefs.devices:
        device.use = device.type == 'OPTIX'
    if any(d.use for d in prefs.devices):
        scene.cycles.device = 'GPU'
except (TypeError, RuntimeError):
    pass
scene.cycles.samples = 32
scene.cycles.use_denoising = True
scene.render.resolution_x = 512
scene.render.resolution_y = 256
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'HDR'
for name, data in SEATS.items():
    occupy(cushions,name)
    cam.location = Vector(data['position']) + Vector((0,0,.065))
    scene.render.filepath = str(folder / (name+'-cup.hdr'))
    bpy.ops.render.render(write_still=True)

# Integrate incident radiance at seated chest height against the real SH basis used by Three.
# Blender reads image rows bottom-first. The panorama looks down +X with +Z (Three) to its right.
def diffuse_coefficients(path):
    image=bpy.data.images.load(str(path),check_existing=False)
    w,h=image.size[:]
    pixels=np.empty(w*h*4,dtype=np.float32)
    image.pixels.foreach_get(pixels)
    rgb=pixels.reshape(h,w,4)[:,:,:3].astype(np.float64)
    bpy.data.images.remove(image)
    # Model the bright sun separately, retaining the colour of the window and wall bounce.
    peak=rgb.max(axis=2,keepdims=True)
    rgb*=np.minimum(1,2.0/np.maximum(peak,1e-6))
    longitude,latitude=np.meshgrid(((np.arange(w)+.5)/w-.5)*2*np.pi,
                                  ((np.arange(h)+.5)/h-.5)*np.pi)
    x=np.cos(latitude)*np.cos(longitude)
    y=np.sin(latitude)
    z=np.cos(latitude)*np.sin(longitude)
    basis=np.stack((np.full_like(x,.282095),.488603*y,.488603*z,.488603*x,
                    1.092548*x*y,1.092548*y*z,.315392*(3*z*z-1),
                    1.092548*x*z,.546274*(x*x-y*y)),axis=-1)
    weights=np.cos(latitude)*(2*np.pi/w)*(np.pi/h)
    return np.einsum('hwn,hwc,hw->nc',basis,rgb,weights).round(6).ravel().tolist()

probes={}
work=folder if staging else folder.parents[1]/'output/light-study'
work.mkdir(exist_ok=True,parents=True)
for seat,point in {'sofa':(-.48,1.66,1.12),'computer':(-.19,4.76,1.16)}.items():
    occupy(cushions,seat)
    cam.location=point
    path=work/(seat+'-incident.hdr')
    scene.render.filepath=str(path)
    bpy.ops.render.render(write_still=True)
    probes[seat]=diffuse_coefficients(path)
(folder/'seat-light.json').write_text(json.dumps(probes,indent=2))
