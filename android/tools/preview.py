import json, os
from PIL import Image, ImageDraw
root=os.path.expanduser('~/workspace/tankclean/')
m=json.load(open(root+'assets/default_map.json'))
W,H,cell=m['width'],m['height'],56
atlas=Image.open(root+'assets/tiles_atlas.png'); auto=Image.open(root+'assets/autotiles_atlas.png')
grass=Image.open(root+'assets/grass_field.png'); detail=Image.open(root+'assets/grass_detail.png')
orig=Image.open(root+'assets/original_objects.png')
BUILTIN=["bonus_lightning","brick","brick_dark","crater","grass","grass_2","hedgehog","hedgehog_2","metal_block","metal_block_2","pebbles","road_cross","road_end","road_h","road_v","sand","sand_edge","slab","slab_2","slab_broken","slab_broken_2","slab_broken_3","stone","stone_2","tank","tank_2","trench_bend","trench_corner","trench_end","trench_h","trench_v"]
img=Image.new('RGB',(W*cell,H*cell))
for y in range(0,H*cell,448):
 for x in range(0,W*cell,448):
  img.paste(grass.resize((448,448)),(x,y))
  d=detail.resize((448,448)); img.paste(d,(x,y),d.point(lambda a:int(a*0.55)) if d.mode=='RGBA' else None)
def tile(src,idx):
 return src.crop(((idx%8)*112+1,(idx//8)*112+1,(idx%8)*112+111,(idx//8)*112+111)).resize((cell,cell))
for i,c in enumerate(m['ground']):
 if not c or c['t'] in ('grass','grass_2'): continue
 x,y=i%W,i//W; g=c['t']
 if g.startswith('auto:'):
  p=g.split(':'); idx=(32 if p[1]=='road' else 0)+int(p[3])*16+int(p[2]); t=tile(auto,idx)
 elif g.startswith('sandauto:'):
  mask=int(g.split(':')[1]); t=tile(atlas,BUILTIN.index('sand')).convert('RGBA')
  if mask!=255:
   px=t.load()
   for yy in range(cell):
    for xx in range(cell):
     d=1e9
     if not mask&1: d=min(d,yy*2)
     if not mask&4: d=min(d,(cell-xx)*2)
     if not mask&16: d=min(d,(cell-yy)*2)
     if not mask&64: d=min(d,xx*2)
     tt=max(0,min(1,d/55)); a=int(255*tt*tt*(3-2*tt)); r,gg,b,_=px[xx,yy]; px[xx,yy]=(r,gg,b,a)
 else:
  t=tile(atlas,BUILTIN.index(g)) if g in BUILTIN else None
 if t: img.paste(t,(x*cell,y*cell),t if t.mode=='RGBA' else None)
for i,c in enumerate(m['objects']):
 if not c: continue
 x,y=i%W,i//W
 if c['t'].startswith('hatch'):
  t=orig.crop((1,1,111,111)).resize((cell,cell))
 else:
  t=tile(atlas,BUILTIN.index(c['t']))
 img.paste(t,(x*cell,y*cell),t if t.mode=='RGBA' else None)
dr=ImageDraw.Draw(img)
sx,sy=m['spawn']['x']*cell,m['spawn']['y']*cell
dr.ellipse([sx-cell*.42,sy-cell*.42,sx+cell*.42,sy+cell*.42],fill=(140,220,40))
tank=Image.open(root+'assets/tank_silver.png').resize((cell,cell)).rotate(90,expand=True)
img.paste(tank,(int(sx-cell/2),int(sy-cell/2)),tank)
enemy=Image.open(root+'assets/tank_enemy.png').resize((cell,cell))
for e in m['entities']:
 x,y=e['x']*cell,e['y']*cell
 if e['kind']=='turret':
  base=orig.crop((113,1,223,111)).resize((cell,cell)); img.paste(base,(int(x-cell/2),int(y-cell/2)),base)
  top=orig.crop((225,1,335,111)).resize((cell,cell)).rotate(-(e['angle']-90),expand=False)
  img.paste(top,(int(x-cell/2),int(y-cell/2)),top)
 else:
  t=enemy.rotate(-e['angle'],expand=False); img.paste(t,(int(x-cell/2),int(y-cell/2)),t)
 dr.ellipse([x-cell*.52,y-cell*.52,x+cell*.52,y+cell*.52],outline=(200,60,40),width=2)
img.save(os.path.expanduser('~/workspace/your_files/tankclean_preview.png'))
print(img.size)
