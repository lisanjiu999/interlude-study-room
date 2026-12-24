"""Fit two-way optical flow between the rest and wind-deformed Cycles renders."""
from pathlib import Path
import os
import cv2
import numpy as np
from PIL import Image

root = Path(__file__).resolve().parents[1]
assets = root / 'public/scene'
work = root / 'output/woodland'
if staging := os.environ.get('STUDY_ROOM_LIGHT_STAGE'):
    assets = work = Path(staging)
crop_height = 720
pixels_per_unit = 6  # 1/6 pixel precision and +/-21 px of travel at 1920 px

def bake_current(seat):
    with np.load(work / f'{seat}-current.npz') as data:
        flow=data['flow']
        barriers=data['barriers']
    water=np.fromfile(assets / f'{seat}-water.bin',np.uint8).reshape(300,480)
    if not barriers.any() or not np.any(flow[water>0]):
        raise ValueError(f'{seat}: missing bank geometry or river projection')
    distance=cv2.distanceTransform((barriers==0).astype(np.uint8),cv2.DIST_L2,5)
    dy,dx=np.gradient(cv2.GaussianBlur(distance,(0,0),1.25))
    normal=np.stack((dx,-dy),axis=-1)
    normal/=np.maximum(np.linalg.norm(normal,axis=2,keepdims=True),1e-5)
    velocity=flow*np.array([480,300])
    speed=np.linalg.norm(velocity,axis=2,keepdims=True)
    tangent=velocity-(velocity*normal).sum(axis=2,keepdims=True)*normal
    influence=np.exp(-distance[:,:,None]/5)
    velocity=(1-influence)*velocity+influence*tangent
    velocity*=.22+.78*(1-influence)
    # Limit source travel near all silhouettes, including a window muntin over the river.
    clearance=cv2.distanceTransform((water>0).astype(np.uint8),cv2.DIST_L2,5)[:,:,None]
    velocity*=np.minimum(1,np.maximum(0,clearance-.7)/np.maximum(np.linalg.norm(velocity,axis=2,keepdims=True)*.35,.001))
    velocity/=np.array([480,300])
    encoded=np.clip(np.round(128+velocity*2048),0,255).astype(np.uint8)
    Image.fromarray(np.dstack((encoded,water))).save(assets / f'{seat}-current.png', optimize=True)
    wet=water>0
    print(seat,'water pixels:',wet.sum(),'near obstacles:',(wet&(distance<5)).sum(),
          'peak source speed (pixels/metre):',round(float(speed.max()),2))

def bake(seat):
    def mask(name):
        return np.fromfile(work / f'{seat}-{name}.bin', np.uint8).reshape(300,480)
    crowns = cv2.dilate((mask('canopy') > 0).astype(np.uint8)*255, np.ones((7,7),np.uint8))
    # One low-resolution pixel of clearance at glazing edges keeps furniture edges stationary.
    glass = cv2.erode(mask('aperture'), np.ones((3,3),np.uint8))
    region = cv2.GaussianBlur(cv2.min(crowns,glass), (3,3), .65)
    if region[:crop_height//4].max() == 0 or region[crop_height//4:].max() > 0:
        raise ValueError(f'{seat}: wind patch does not cover the visible crowns')
    region = cv2.resize(region[:crop_height//4], (960,crop_height//2))
    still = Image.open(assets / f'{seat}-empty.webp').convert('RGB')
    end = Image.open(work / f'{seat}-bent.webp').convert('RGB')
    if still.size != (1920,1200) or end.size != still.size:
        raise ValueError('Render full-size plates before baking wind.')
    box = (0,0,still.width,crop_height)
    # Retain exact Cycles color at the two limits, including newly exposed sky behind the leaves.
    end.crop(box).save(assets / f'{seat}-wind.webp', quality=96, method=6)
    a,b = [np.asarray(im.crop(box).convert('L')) for im in (still,end)]
    solver = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)
    solver.setFinestScale(0)
    def encode(src, dst):
        field = solver.calc(src,dst,None)
        field = cv2.resize(field,(960,crop_height//2),interpolation=cv2.INTER_AREA)
        field[region == 0] = 0
        channels = np.clip(np.round(field * pixels_per_unit + 128),0,255).astype(np.uint8)
        return np.dstack((channels,region))
    forward, backward = encode(a,b), encode(b,a)
    Image.fromarray(np.vstack((forward,backward))).save(assets / f'{seat}-flow.png',optimize=True)
    magnitude = np.linalg.norm((forward[:,:,:2].astype(float)-128)/pixels_per_unit,axis=2)
    q = np.percentile(magnitude[region>128], [50,95,99])
    print(seat, 'wind travel (px) p50 / p95 / p99:', np.round(q,2))
    if q[1] < .6:
        raise ValueError('Wind deformation was not visible in Cycles.')

if __name__ == '__main__':
    for seat in ('sofa','computer'):
        bake(seat)
        bake_current(seat)
