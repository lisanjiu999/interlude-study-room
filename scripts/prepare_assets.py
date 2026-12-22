"""Prepare the supplied character and licensed audio for local playback."""
import base64
import hashlib
import io
import json
import struct
import urllib.request
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1] / "public"
IMPORT = Path("D:/tools/project/cluade/discuss/3d/room-model-v1")
PACKAGE = Path("D:/AIvideo/DeepSeek_Reset_4K_Lite_by_sdn1111_172958519f40d427be749252e984eb16.zip")

def bind_cuffs(doc, data):
    """Keep the original fluted cuff, sleeve and cross together as the hand closes."""
    def attribute(primitive, name, layout):
        accessor = doc["accessors"][primitive["attributes"][name]]
        view = doc["bufferViews"][accessor["bufferView"]]
        start = view.get("byteOffset", 0) + accessor.get("byteOffset", 0)
        stride = view.get("byteStride", layout.size)
        return start, stride, accessor["count"]

    def smoothstep(value, low, high):
        t = min(1.0, max(0.0, (value-low)/(high-low)))
        return t*t*(3-2*t)

    position = struct.Struct("<3f")
    weights = struct.Struct("<4f")
    for node in doc["nodes"]:
        if node["name"] not in ("Body", "CuffCross_L", "CuffCross_R"):
            continue
        joint_nodes = doc["skins"][node["skin"]]["joints"]
        bones = {doc["nodes"][j]["name"].split(":")[-1]: i for i, j in enumerate(joint_nodes)}
        for primitive in doc["meshes"][node["mesh"]]["primitives"]:
            material = doc["materials"][primitive["material"]]["name"]
            if node["name"] == "Body" and "CuffHand" not in material and "Tripo_sleeves" not in material:
                continue
            joint_type = doc["accessors"][primitive["attributes"]["JOINTS_0"]]["componentType"]
            joints = struct.Struct({5121: "<4B", 5123: "<4H"}[joint_type])
            p, ps, count = attribute(primitive, "POSITION", position)
            j, js, _ = attribute(primitive, "JOINTS_0", joints)
            w, ws, _ = attribute(primitive, "WEIGHTS_0", weights)
            for i in range(count):
                lateral = position.unpack_from(data, p+i*ps)[2]
                influence = smoothstep(abs(lateral), .218, .247)
                if not influence:
                    continue
                side = "Right" if lateral > 0 else "Left"
                wrist = .16*smoothstep(abs(lateral), .25, .294)
                original = zip(joints.unpack_from(data, j+i*js), weights.unpack_from(data, w+i*ws))
                result = {joint: amount*(1-influence) for joint, amount in original if amount}
                for bone, amount in [(side+"ForeArm", 1-wrist), (side+"Hand", wrist)]:
                    joint = bones[bone]
                    result[joint] = result.get(joint, 0) + amount*influence
                top = sorted(result.items(), key=lambda pair: pair[1], reverse=True)[:4]
                total = sum(value for _, value in top)
                top += [(0, 0)] * (4-len(top))
                joints.pack_into(data, j+i*js, *(joint for joint, _ in top))
                weights.pack_into(data, w+i*ws, *(value/total for _, value in top))

def prepare_avatar():
    with zipfile.ZipFile(PACKAGE) as package:
        member = next(n for n in package.namelist() if n.endswith(".blend"))
        source_hash = hashlib.sha256(package.read(member)).digest()
    original = next(IMPORT.rglob(Path(member).name))
    if hashlib.sha256(original.read_bytes()).digest() != source_hash:
        raise ValueError("Existing GLB import has different source")
    raw = (IMPORT / "output/deepseek-companion.glb").read_bytes()
    length = struct.unpack_from("<I", raw, 12)[0]
    doc = json.loads(raw[20:20+length])
    binary = memoryview(raw)[28+length:]
    views = doc["bufferViews"]
    images = {im["bufferView"]: im for im in doc["images"]}
    data = bytearray()
    for i, v in enumerate(views):
        start = v.get("byteOffset", 0)
        blob = binary[start:start+v["byteLength"]]
        if i in images:
            image = Image.open(io.BytesIO(blob))
            image.thumbnail((1024,1024), Image.Resampling.LANCZOS)
            buf = io.BytesIO()
            if images[i]["mimeType"] == "image/jpeg":
                image.save(buf, "JPEG", quality=88, optimize=True)
            else:
                image.save(buf, "PNG", optimize=True)
            blob = buf.getvalue()
        data.extend(bytes(-len(data)%4))
        v["byteOffset"] = len(data)
        v["byteLength"] = len(blob)
        data.extend(blob)
    data.extend(bytes(-len(data)%4))
    bind_cuffs(doc, data)
    doc["buffers"][0]["byteLength"] = len(data)
    meta = json.dumps(doc,separators=(",",":")).encode()
    meta += b" " * (-len(meta)%4)
    header = struct.pack("<4sIIII", b"glTF", 2, 28+len(meta)+len(data), len(meta), 0x4e4f534a)
    target = ROOT / "scene/companion.glb"
    target.write_bytes(header + meta + struct.pack("<II", len(data), 0x004e4942) + data)
    print("avatar", target.stat().st_size)

def download_audio():
    base = "https://raw.githubusercontent.com/rafaelmardojai/blanket/master/data/resources/sounds/"
    composer = "https://incompetech.com/music/royalty-free/mp3-royaltyfree/"
    urls = {n+".ogg":base+n+".ogg" for n in ["rain","wind","storm","birds","stream"]}
    urls.update({"piano.mp3":composer+"Meditation%20Impromptu%2001.mp3",
                 "almost-in-f.mp3":composer+"Almost%20in%20F.mp3",
                 "cat-caffe.mp3":"https://opengameart.org/sites/default/files/Cat%20caffe_0.mp3"})
    def fetch(pair):
        name, url = pair
        target=ROOT / "audio" / name
        if target.exists() and target.stat().st_size == expected_sizes[name]:
            return
        try:
            with urllib.request.urlopen(url,timeout=90) as r:
                data = r.read()
        except OSError:
            if not name.endswith(".ogg"):
                raise
            api="https://api.github.com/repos/rafaelmardojai/blanket/contents/data/resources/sounds/"+name
            with urllib.request.urlopen(api,timeout=30) as r:
                blob=json.load(r)["git_url"]
            with urllib.request.urlopen(blob,timeout=90) as r:
                data=base64.b64decode(json.load(r)["content"])
        if data[:4] != b"OggS" and not (name.endswith(".mp3") and (data[:3]==b"ID3" or data[0]==255)):
            raise ValueError("Invalid audio: " + name)
        if len(data)!=expected_sizes[name]:
            raise ValueError("Unexpected recording size: "+name)
        target.write_bytes(data)
        print(name, len(data))
    expected_sizes={"rain.ogg":3133874,"wind.ogg":289537,"storm.ogg":486147,"birds.ogg":3063230,
                    "stream.ogg":5025476,"piano.mp3":7042622,"almost-in-f.mp3":78644096,"cat-caffe.mp3":2748984}
    with ThreadPoolExecutor(max_workers=5) as pool:
        list(pool.map(fetch, urls.items()))

if __name__ == "__main__":
    for folder in ["scene", "audio"]:
        (ROOT / folder).mkdir(exist_ok=True,parents=True)
    prepare_avatar()
    download_audio()

