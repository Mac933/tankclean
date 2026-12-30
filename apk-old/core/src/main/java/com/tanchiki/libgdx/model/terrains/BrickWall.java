package com.tanchiki.libgdx.model.terrains;

import com.badlogic.gdx.utils.Align;
import com.tanchiki.libgdx.model.explosions.NormalExplosion;
import com.tanchiki.libgdx.util.TextureLoader;

// Brick wall from Maks's tiles: HP 3, damage stages in walls sheet frames 18-21.
public class BrickWall extends DestroyableBlock {
    public BrickWall(float x, float y) {
        super(x, y);
        HP = 3;
        s.setRegion(t[18]);
    }

    @Override
    public void destroyWall() {
        if (HP == 3) {
            s.setRegion(t[18]);
        }
        if (HP == 2) {
            s.setRegion(t[19]);
        }
        if (HP == 1) {
            s.setRegion(t[21]);
        }
        if (HP <= 0) {
            if (GameStage.world_block != null)
                GameStage.world_block[(int) getX(Align.center)][(int) getY(Align.center)] = 0;
            if (GameStage.world_nodes != null)
                GameStage.world_nodes[(int) getX(Align.center)][(int) getY(Align.center)] = 0;
            remove();
            GameStage.world_physic_block[(int) getX(Align.center)][(int) getY(Align.center)] = null;
            GameStage.mainTerrain.explosions.addActor(new NormalExplosion(getX(Align.center), getY(Align.center), TextureLoader.getInstance().getExpl()));
        }
    }
}

