# Гладкая колея (один профиль для прямых и дуг) и мягкий контраст.
# Запускать после make_screen_tiles.py.
from PIL import Image, ImageFilter, ImageEnhance
import numpy as np
S=112; A='client/src/assets/'
atlas=Image.open(A+'tiles_atlas.png').convert('RGBA')
auto=Image.open(A+'autotiles_atlas.png').convert('RGBA')
box=lambda i:(i%8*S,i//8*S,i%8*S+S,i//8*S+S)
# цвет и фактура колеи
v=np.array(auto.crop(box(5))).astype(float)
color=v[v[...,3]>240][:,:3].mean(0)
tex=np.array(atlas.crop(box(15))).astype(float)[...,:3]
tex=(tex-tex.mean((0,1)))*0.6+color
# шум с периодом 112: край не рвётся на стыках клеток
rng=np.random.default_rng(7); n=rng.random((S,S))
big=Image.fromarray((np.tile(n,(3,3))*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(2))
n=np.array(big).astype(float)[S:2*S,S:2*S]; n=(n-n.mean())/n.std()
y,x=np.mgrid[0:S,0:S]+0.5; c=S/2
ARM={1:(c,0),2:(S,c),4:(c,S),8:(0,c)}
def lane(d): return np.clip((11+n*1.6-np.abs(d-23))/6+0.5,0,1)
def tile(mask):
    bits=[b for b in ARM if mask&b]
    if len(bits)==2 and mask not in (5,10):      # поворот: дуга вокруг угла клетки
        cx=S if mask&2 else 0; cy=0 if mask&1 else S
        return lane(np.abs(np.hypot(x-cx,y-cy)-c))
    lines=[]
    if mask&5: lines.append((np.abs(x-c),y,mask&1,mask&4))
    if mask&10: lines.append((np.abs(y-c),x,mask&8,mask&2))
    if not lines: lines=[(np.abs(x-c),y,0,0)]
    a=np.zeros((S,S))
    for d,t,lo,hi in lines:
        f=np.ones((S,S))
        if not lo: f*=np.clip((t-12)/44,0,1)      # плавное затухание конца
        if not hi: f*=np.clip((S-12-t)/44,0,1)
        a=np.maximum(a,lane(d)*f)
    return a
for mask in range(16):
    for phase in (0,1):
        al=tile(mask); rgba=np.dstack([tex,al*255]).clip(0,255).astype(np.uint8)
        auto.paste(Image.fromarray(rgba),box(phase*16+mask))
auto.save(A+'autotiles_atlas.png')
# трава спокойнее
g=ImageEnhance.Contrast(atlas.crop(box(4)).convert('RGB')).enhance(0.72).convert('RGBA')
atlas.paste(g,box(4)); atlas.paste(g.transpose(Image.FLIP_LEFT_RIGHT),box(5))
atlas.save(A+'tiles_atlas.png')
