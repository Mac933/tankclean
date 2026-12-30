# Тайлы из скриншота: бесшовная земля, объекты с прозрачным фоном.
from PIL import Image, ImageFilter, ImageChops
import numpy as np
S=112; A='client/src/assets/'
src=Image.open('tools/screen_ref.png').convert('RGBA')
def crop(cx,cy,w=75.6,h=75.6):
    return src.crop((round(cx-w/2),round(cy-h/2),round(cx+w/2),round(cy+h/2))).resize((S,S),Image.LANCZOS)
def key(im,shadow=False):
    a=np.array(im).astype(float); r,g,b,al=[a[...,i] for i in range(4)]
    green=(g>r*1.02)&(g>b*1.15)
    m=Image.fromarray((np.where(green,0,1)*al).astype(np.uint8))
    m=m.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.GaussianBlur(0.6))
    out=im.copy(); out.putalpha(m)
    if shadow:
        base=Image.new('RGBA',im.size,(0,0,0,0)); sh=Image.new('RGBA',im.size,(0,0,0,110))
        sh.putalpha(m.point(lambda v:v*110//255).filter(ImageFilter.GaussianBlur(3)))
        base.alpha_composite(sh,(3,4)); base.alpha_composite(out); return base
    return out
def seamless(im):
    a=np.array(im).astype(float); n=a.shape[0]
    b=np.roll(a,(n//2,n//2),(0,1))
    t=1-np.abs(np.linspace(-1,1,n)); w=np.clip(np.minimum.outer(t,t)*3,0,1)[...,None]
    return Image.fromarray((a*w+b*(1-w)).astype(np.uint8))
sand=seamless(crop(215,335,80,80))
T={15:sand,
 22:key(crop(669,341)),23:key(crop(669,341)).transpose(Image.FLIP_LEFT_RIGHT),
 1:key(crop(442,718)),2:key(crop(442,642)),8:key(crop(365,265)),9:key(crop(1199,952)),
 17:key(crop(215,567)),18:key(crop(289,492)),19:key(crop(1047,567)),20:key(crop(593,794)),21:key(crop(1047,643)),
 3:key(crop(934,190,75.6,75.6)),10:key(crop(820,496,62,62)),0:key(crop(1427,796,70,70))}
a=np.array(T[10]); a[:,:14,3]=0; T[10]=Image.fromarray(a)
atlas=Image.open(A+'tiles_atlas.png').convert('RGBA')
for i,t in T.items(): atlas.paste(t,(i%8*S,i//8*S))
atlas.save(A+'tiles_atlas.png')
# ленты колеи/дороги: трава -> прозрачность, чтобы лежали на любой земле
p=A+'autotiles_atlas.png'; key(Image.open(p).convert('RGBA')).save(p)
