# Тайлы асфальта из скриншота (после smooth_tiles.py). Биты: N=1,E=2,S=4,W=8.
from PIL import Image, ImageFilter
import numpy as np
exec(open('tools/make_screen_tiles.py').read().split('def seamless')[0])
def cell(c,r):
    x,y=25+c*75.6,2.6+r*75.6
    return key(src.crop((x-0,y,x+75.6,y+75.6)) if False else src.resize((S,S),Image.LANCZOS,box=(x,y,x+75.6,y+75.6)))
v=[cell(7,5),cell(7,6)]; h=[cell(9,3),cell(10,3)]; tee=cell(7,3); endN=cell(7,9); endW=cell(13,3)
rot=lambda im,k: im.rotate(-90*k)
cw=lambda m,k: ((m<<k)|(m>>(4-k)))&15
auto=Image.open(A+'autotiles_atlas.png').convert('RGBA')
yy,xx=np.mgrid[0:S,0:S]+0.5-S/2
tri={1:(yy<0)&(-yy>=abs(xx)),2:(xx>0)&(xx>=abs(yy)),4:(yy>0)&(yy>=abs(xx)),8:(xx<0)&(-xx>=abs(yy))}
for p in (0,1):
    T={5:v[p],10:h[p],1:endN,8:endW,4:rot(endN,2),2:rot(endW,2),0:v[p]}
    for k in range(4): T[cw(7,k)]=rot(tee,k)
    for m in (3,6,9,12,15):   # углы и крест: клинья прямых кусков
        out=np.zeros((S,S,4),np.uint8)
        for b,t in tri.items():
            if m&b: out[t]=np.array(v[p] if b in (1,4) else h[p])[t]
        if m!=15:              # середина угла без дыр
            mid=(abs(xx)<46)&(abs(yy)<46)&(out[...,3]<128); out[mid]=np.array(v[p])[mid]
        T[m]=Image.fromarray(out)
    for m,t in T.items():
        i=32+p*16+m; auto.paste(t,(i%8*S,i//8*S))
auto.save(A+'autotiles_atlas.png')
