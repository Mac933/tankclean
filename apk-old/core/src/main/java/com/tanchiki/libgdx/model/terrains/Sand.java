package com.tanchiki.libgdx.model.terrains;

import com.badlogic.gdx.math.MathUtils;

// Sand/dirt ground. Edge cells blend softly into grass on every side that
// touches grass: frames 60-74 encode the grass-neighbour mask
// (1=left, 2=right, 4=top, 8=bottom), like the soft dirt patch in the
// original picture.
public class Sand extends Terrain {
    private final float x;
    private final float y;

    public Sand(float x, float y) {
        super(x, y);
        this.x = x;
        this.y = y;
    }

    private boolean grassAt(float nx, float ny) {
        try {
            return g.world_obj[(int) nx][(int) ny] instanceof Grass;
        } catch (ArrayIndexOutOfBoundsException e) {
            return false;
        }
    }

    public void postInit() {
        int mask = 0;
        if (grassAt(x - size, y)) mask |= 1;
        if (grassAt(x + size, y)) mask |= 2;
        if (grassAt(x, y + size)) mask |= 4;
        if (grassAt(x, y - size)) mask |= 8;
        isModification = mask == 0;
        if (mask == 0)
            s.setRegion(t[MathUtils.random(56, 59)]);
        else
            s.setRegion(t[59 + mask]);
    }
}
