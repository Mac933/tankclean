package com.tanchiki.libgdx.model.terrains;

import com.badlogic.gdx.utils.Align;
import com.tanchiki.libgdx.util.ObjectVariables;

// Dirt wheel-track on grass (from the picture map). Frames 98-103 in ground
// sheet: vertical, horizontal and four corners, chosen by neighbours.
public class DirtTrack extends Road {
    public DirtTrack(float x, float y) {
        super(x, y);
        s.setRegion(t[98]);
    }

    @Override
    public void init() {
        int xx = (int) getX(Align.center);
        int yy = (int) getY(Align.center);
        int step = ObjectVariables.size_block * 2;

        boolean right = isTrack(xx + step, yy);
        boolean left = isTrack(xx - step, yy);
        boolean top = isTrack(xx, yy + step);
        boolean bottom = isTrack(xx, yy - step);

        if (right && bottom && !left && !top) s.setRegion(t[100]);
        else if (left && bottom && !right && !top) s.setRegion(t[101]);
        else if (right && top && !left && !bottom) s.setRegion(t[102]);
        else if (left && top && !right && !bottom) s.setRegion(t[103]);
        else if (left || right) s.setRegion(t[99]);
        else s.setRegion(t[98]);
    }

    private boolean isTrack(int x, int y) {
        if (x < 0 || y < 0 || x >= g.world_obj.length || y >= g.world_obj[0].length)
            return false;
        return g.world_obj[x][y] instanceof DirtTrack;
    }
}
