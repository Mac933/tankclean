package com.tanchiki.libgdx.model.terrains;

// Non-blocking ground decoration from the picture map:
// frame 104 = pebble pile on grass, frame 105 = metal hatch on grass.
public class DecorTile extends Terrain {
    public DecorTile(float x, float y, int frame) {
        super(x, y);
        s.setRegion(t[frame]);
    }
}
