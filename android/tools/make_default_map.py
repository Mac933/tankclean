#!/usr/bin/env python3
"""Default map: Maks's editor map id=2 «Первая карта (физическая)» 25x19,
transcribed from redaktor-kart getmap JSON into editor export format."""
import json, os
G="grass"
def row(*parts):
    r=[]
    for p in parts:
        if isinstance(p,tuple): r += [p[0]]*p[1]
        else: r.append(p)
    assert len(r)==25, (len(r),r)
    return r
def sand(mask,x,y): return f"sandauto:{mask}:100:{x}:{y}"
ground=[
 row((G,9),"auto:road:5:1",(G,11),"auto:trench:5:1",(G,3)),
 row((G,9),"auto:road:5:0",(G,11),"auto:trench:5:0",(G,3)),
 row((G,2),"slab","slab","slab_broken_2",(G,2),sand(28,7,2),sand(112,8,2),"auto:road:5:1",(G,11),"auto:trench:5:1",(G,3)),
 row((G,2),"slab","slab",(G,3),sand(31,7,3),sand(241,8,3),"auto:road:5:0","pebbles",(G,10),"auto:trench:5:0",(G,3)),
 row((G,7),sand(55,7,4),sand(225,8,4),"auto:road:5:1",(G,4),"crater",(G,4),"auto:trench:6:1","auto:trench:10:0","auto:trench:9:1",(G,3)),
 row((G,4),sand(28,4,5),sand(124,5,5),sand(126,6,5),sand(123,7,5),"slab","auto:road:7:0","auto:road:10:1","auto:road:10:0","auto:road:10:1","auto:road:10:0","auto:road:10:1","auto:road:8:0",(G,2),"pebbles","auto:trench:5:0",(G,5)),
 row((G,4),sand(31,4,6),sand(255,5,6),sand(255,6,6),sand(253,7,6),sand(240,8,6),"auto:road:5:1",(G,9),"auto:trench:5:1",(G,5)),
 row((G,4),sand(7,4,7),sand(199,5,7),sand(199,6,7),sand(199,7,7),sand(193,8,7),"auto:road:5:0",(G,4),"slab","slab","slab",(G,2),"auto:trench:5:0",(G,5)),
 row(G,"auto:trench:5:0",(G,3),"slab",(G,3),"auto:road:5:1",(G,2),"pebbles",G,"slab","slab","slab_broken","slab",G,"auto:trench:5:1",(G,5)),
 row(G,"auto:trench:5:1",(G,2),"slab",(G,2),"slab",G,"auto:road:5:0",(G,3),"slab",G,"slab_broken_2","slab",(G,2),"auto:trench:5:0",(G,5)),
 row(G,"auto:trench:5:0",(G,3),"slab",G,"slab",G,"auto:road:5:1",(G,3),"slab","slab","slab",(G,3),"auto:trench:5:1",(G,5)),
 row(G,"auto:trench:5:1",(G,3),"slab",(G,3),"auto:road:5:0",(G,3),"slab",G,"slab_broken_2","slab",(G,2),"auto:trench:5:0",(G,5)),
 row(G,"auto:trench:5:1",(G,3),"slab","slab","slab",(G,2),"auto:road:5:1",(G,3),"slab","slab","slab",(G,2),"auto:trench:5:1",(G,5)),
 row(G,"auto:trench:3:1","auto:trench:10:0","auto:trench:12:1","slab","slab",(G,3),"auto:road:1:0",(G,5),"slab",(G,3),"auto:trench:5:0",(G,5)),
 row(G,"auto:trench:5:0",(G,8),"slab",(G,3),"slab",(G,4),"auto:trench:5:1",(G,5)),
 row((G,3),"auto:trench:3:1","auto:trench:10:0","auto:trench:10:1","auto:trench:10:0","auto:trench:10:1","auto:trench:10:0","auto:trench:10:1","auto:trench:10:0","auto:trench:10:1","auto:trench:8:0",G,"auto:trench:2:0","auto:trench:10:1","auto:trench:10:0","auto:trench:10:1","auto:trench:9:0",(G,6)),
 row((G,16),"slab",G,"pebbles",(G,6)),
 row((G,25)),
 row((G,25)),
]
objects=[None]*475
def put(x,y,t): objects[y*25+x]=t
# objects from editor map (stone/hedgehog/metal hatch/bonus), by rows
for x,y,t in [
 (3,0,"stone"),
 (8,1,"stone"),
 (7,2,"stone"),(8,2,"stone"),
 (7,3,"stone"),(8,3,"stone"),(11,3,"hedgehog"),(16,3,"hedgehog"),
 (12,4,"stone"),
 (5,5,"metal_block"),(12,5,"stone"),
 (10,6,"stone"),(13,6,"hedgehog"),
 (14,7,"stone"),(15,7,"stone"),
 (6,8,"hedgehog"),(17,8,"hedgehog"),
 (14,9,"stone"),(15,9,"stone"),(17,9,"stone"),
 (14,10,"stone"),(15,10,"stone"),(17,10,"hedgehog"),(19,10,"stone"),(20,10,"hedgehog"),
 (2,11,"stone"),(17,11,"stone"),(21,11,"hedgehog"),
 (21,12,"bonus_lightning"),
 (3,13,"hedgehog"),
 (10,14,"stone"),(11,14,"stone"),
]: put(x,y,t)
def cell(t): return None if t is None else {"t":t,"rot":0,"flip":False}
m={"app":"redaktor-kart","name":"Первая карта (физическая)","version":1,"width":25,"height":19,
 "ground":[cell(t) for r in ground for t in r],
 "objects":[cell(t) for t in objects],
 "spawn":{"x":13.5,"y":15.5,"angle":0},
 "entities":[
   {"id":"phys-turret-1","kind":"turret","x":4.5,"y":3.5,"angle":90},
   {"id":"phys-turret-2","kind":"turret","x":11.5,"y":8.5,"angle":90},
   {"id":"phys-enemy-1","kind":"enemy","x":2.5,"y":2.5,"angle":180},
   {"id":"phys-enemy-2","kind":"enemy","x":3.5,"y":2.5,"angle":180},
   {"id":"phys-enemy-3","kind":"enemy","x":2.5,"y":3.5,"angle":180},
   {"id":"enemy-4","kind":"enemy","x":16.5,"y":1.5,"angle":180}],
 "settings":{"speed":5.6,"accel":10,"turn":400,"bulletSpeed":23,"fireRate":1}}
out=os.path.expanduser("~/workspace/tankclean/assets/default_map.json")
json.dump(m,open(out,"w"),ensure_ascii=False)
print(out, os.path.getsize(out))
