# Универсальный слой: 4 варианта травы с общими краями, блоки без фона и тени.
from PIL import Image, ImageDraw, ImageEnhance, ImageFilter
import numpy as np
S=112; A='client/src/assets/'
atlas=Image.open(A+'tiles_atlas.png').convert('RGBA')
box=lambda i:(i%8*S,i//8*S,i%8*S+S,i//8*S+S)
src=Image.open('tools/screen_ref.png').convert('RGB')
def patch(x,y):
    im=src.resize((S,S),Image.LANCZOS,box=(x,y,x+75.6,y+75.6))
    a=np.array(im).astype(float); low=np.array(im.filter(ImageFilter.GaussianBlur(16))).astype(float)
    return a-low                       # только фактура, без пятен освещения
P=[patch(x,y) for x,y in ((1100,60),(730,580),(730,736),(1130,170),(850,740))]
mean=np.array((99, 124, 41))   # цвет травы оригинала
t=1-np.abs(np.linspace(-1,1,S)); w=np.clip(np.minimum.outer(t,t)*3,0,1)[...,None]
# трава «набрызгом» мягких кусочков по тору: швов нет по построению
def splat(seed):
    rng=np.random.default_rng(seed); R=40
    k=np.hanning(R); k=np.outer(k,k)[...,None]
    acc=np.zeros((S,S,3)); ww=np.zeros((S,S,1)); w2=np.zeros((S,S,1))
    for n in range(260):
        p=P[rng.integers(len(P))]; sx,sy=rng.integers(S-R,size=2); dx,dy=rng.integers(S,size=2)
        ix=np.ix_((np.arange(R)+dy)%S,(np.arange(R)+dx)%S)
        acc[ix]+=p[sy:sy+R,sx:sx+R]*k; ww[ix]+=k; w2[ix]+=k*k
    return acc/np.sqrt(w2+1e-6)          # сохраняет контраст фактуры
base=splat(1)
atlas2=Image.new('RGBA',(8*S,5*S)); atlas2.paste(atlas,(0,0))
for k,i in enumerate((4,32,33,34)):
    g=base*(1-w)+splat(k+2)*w
    g=Image.fromarray((mean+g*0.95).clip(0,255).astype(np.uint8)).convert('RGBA')
    atlas2.paste(g,box(i))
atlas2.paste(atlas2.crop(box(32)),box(5))
for i,(cx,cy) in {22:(669,341),23:(669,341),1:(442,718),2:(442,642),8:(365,265),9:(1199,952)}.items():
    im=src.resize((S,S),Image.LANCZOS,box=(cx-34.5,cy-34.5,cx+34.5,cy+34.5)).convert('RGBA')
    if i==23: im=im.transpose(Image.FLIP_LEFT_RIGHT)
    # без прозрачных краёв: углы тёмные, соседние блоки смыкаются без травы
    m=Image.new('L',(S*4,S*4)); ImageDraw.Draw(m).rounded_rectangle((0,0,S*4-1,S*4-1),32,fill=255)
    full=Image.new('RGBA',(S,S),(34,24,10,255)); full.paste(im,(0,0),m.resize((S,S),Image.LANCZOS))
    atlas2.paste(full,box(i))
for i in (6,7):                         # чистим еле видный мусор вокруг ежей
    a=np.array(atlas2.crop(box(i))); a[a[...,3]<60,3]=0; a[-4:,:,3]=0; atlas2.paste(Image.fromarray(a),box(i))
atlas2.save(A+'tiles_atlas.png')
