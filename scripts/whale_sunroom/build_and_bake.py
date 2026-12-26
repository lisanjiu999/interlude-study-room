"""Run with Blender --background --factory-startup --python-exit-code 1 --python this_file -- smoke."""
import sys
from pathlib import Path

import bpy

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "scripts"))
from whale_sunroom import palette

SHOTS = {"sofa": ((1.30,-.64,1.31),(-.72,1.86,.88),32,.50), "computer": ((1.43,5.56,1.43),(-.32,4.77,1.09),27,.57)}
OUTPUT = ROOT / "output/whale-sunroom"


def configure_cycles(scene):
    scene.render.engine = "CYCLES"
    preferences = bpy.context.preferences.addons["cycles"].preferences
    preferences.compute_device_type = "OPTIX"
    preferences.refresh_devices()
    devices = [device.name for device in preferences.devices if device.type == "OPTIX"]
    for device in preferences.devices:
        device.use = device.type == "OPTIX"
    if not devices:
        raise RuntimeError("No OptiX device detected")
    scene.cycles.device = 'GPU'
    scene.cycles.use_denoising = True
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    print("OptiX devices:", devices, flush=True)


def initialize():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1
    configure_cycles(scene)
    return scene, palette.make_palette()


def set_camera(scene, seat):
    from mathutils import Vector
    p, target, lens, _ = SHOTS[seat]
    if scene.camera is None:
        data = bpy.data.cameras.new("StudyCam")
        scene.camera = bpy.data.objects.new("StudyCam",data)
        scene.collection.objects.link(scene.camera)
        scene.camera["ws_class"] = palette.DETAIL
    cam = scene.camera
    cam.location = p
    cam.rotation_euler = (Vector(target)-Vector(p)).to_track_quat("-Z","Y").to_euler()
    cam.data.lens = lens
    cam.data.dof.aperture_fstop = 5.6
    cam.data.dof.focus_distance = (Vector(target)-Vector(p)).length
    scene.render.resolution_x, scene.render.resolution_y = 1920, 1200
    bpy.context.view_layer.update()
    return cam


def render_drafts(scene, phase):
    scene.cycles.samples=16 if phase=="exterior" else 48 if phase=="lookdev" else 28
    scene.cycles.max_bounces=8
    scene.cycles.transparent_max_bounces=8
    scene.render.resolution_percentage=50 if phase=="lookdev" else 35
    scene.render.image_settings.file_format="WEBP"
    scene.render.image_settings.quality=94
    folder=OUTPUT/phase
    folder.mkdir(exist_ok=True)
    for seat in SHOTS:
        set_camera(scene,seat)
        scene.render.filepath=str(folder/(seat+"-draft.webp"))
        bpy.ops.render.render(write_still=True)
    set_camera(scene,"sofa")
    bpy.ops.wm.save_as_mainfile(filepath=str(folder/"whale_sunroom.blend"))


def main():
    args = sys.argv[sys.argv.index("--")+1:] if "--" in sys.argv else []
    phase = args[0] if args else "draft"
    if phase in {"night","night-draft","night-probes"}:
        from whale_sunroom.evening import bake_night, relight
        from whale_sunroom.runtime_assets import probes
        bpy.ops.wm.open_mainfile(filepath=str(OUTPUT/"whale_sunroom.blend"))
        scene = bpy.context.scene
        configure_cycles(scene)
        folder = OUTPUT/"runtime"
        if phase == "night-draft":
            folder = OUTPUT/"lookdev"
            scene.cycles.samples = 48
            scene.render.resolution_percentage = 50
        folder.mkdir(exist_ok=True)
        if phase == "night-probes":
            relight(scene)
        else:
            bake_night(scene,folder,SHOTS,set_camera)
        if phase != "night-draft":
            probes(scene,ROOT,folder,OUTPUT,"-night")
        return
    scene, mats = initialize()
    OUTPUT.mkdir(parents=True, exist_ok=True)
    if phase == "smoke":
        assert len(mats) == len(palette.COLORS)
        assert all(any(n.type == "BSDF_PRINCIPLED" for n in mat.node_tree.nodes) for mat in mats.values())
        bpy.ops.wm.save_as_mainfile(filepath=str(OUTPUT / "palette-smoke.blend"))
        return
    from whale_sunroom import architecture
    architecture.build(mats)
    bpy.context.view_layer.update()
    architecture.verify_apertures(scene, SHOTS)
    if phase == "architecture":
        bpy.ops.wm.save_as_mainfile(filepath=str(OUTPUT / "architecture.blend"))
        return
    from whale_sunroom import furniture
    furniture.reading(mats)
    bpy.context.view_layer.update()
    furniture.verify_reading(scene)
    if phase == "reading":
        bpy.ops.wm.save_as_mainfile(filepath=str(OUTPUT / "reading.blend"))
        return
    furniture.study(mats)
    bpy.context.view_layer.update()
    furniture.verify_study(scene)
    if phase == "furniture":
        bpy.ops.wm.save_as_mainfile(filepath=str(OUTPUT / "furniture.blend"))
        return
    from whale_sunroom import props_and_lamps
    props_and_lamps.build(mats)
    if phase == "props":
        bpy.ops.wm.save_as_mainfile(filepath=str(OUTPUT / "props.blend"))
        return
    from whale_sunroom import coastal_outdoor
    coastal_outdoor.build(mats)
    coastal_outdoor.lighting(scene)
    if phase in {"exterior", "draft", "lookdev"}:
        render_drafts(scene, phase)
        return
    if phase != "bake":
        raise ValueError(f"Unknown pipeline phase: {phase}")
    from whale_sunroom.runtime_assets import bake
    bake(scene, ROOT, OUTPUT, SHOTS, set_camera)


if __name__ == "__main__":
    main()
