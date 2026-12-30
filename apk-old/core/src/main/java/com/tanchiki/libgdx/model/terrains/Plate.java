package com.tanchiki.libgdx.model.terrains;

import com.badlogic.gdx.math.MathUtils;
import com.badlogic.gdx.utils.Align;

public class Plate extends Terrain {
    public int HP = 1;

    public static final int PLATE1 = 49,
            PLATE2 = 50,
            PLATE3 = 51;

    public Plate(float x, float y) {
        super(x, y);
        s.setRegion(t[MathUtils.random(33, 38)]);
    }

    public void crash() {
        HP -= 1;
        if (HP >= 0)
            s.setRegion(t[MathUtils.random(PLATE1, PLATE3)]);
        else if (last_block instanceof Grass) {
            Grass grass = new Grass(getX(Align.center), getY(Align.center));
            g.mainTerrain.ground.addActor(grass);
            ((com.badlogic.gdx.scenes.scene2d.Actor) last_block).remove();
            g.world_obj[(int) getX(Align.center)][(int) getY(Align.center)] = grass;
            remove();
        } else if (last_block instanceof Sand) {
            Sand sand = new Sand(getX(Align.center), getY(Align.center));
            g.mainTerrain.ground.addActor(sand);
            ((com.badlogic.gdx.scenes.scene2d.Actor) last_block).remove();
            g.world_obj[(int) getX(Align.center)][(int) getY(Align.center)] = sand;
            sand.postInit();
            remove();
        }
    }
}
