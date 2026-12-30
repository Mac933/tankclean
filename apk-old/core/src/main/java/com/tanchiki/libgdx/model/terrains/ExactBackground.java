package com.tanchiki.libgdx.model.terrains;

import com.badlogic.gdx.graphics.g2d.Batch;
import com.badlogic.gdx.graphics.g2d.Sprite;
import com.badlogic.gdx.scenes.scene2d.Actor;
import com.tanchiki.libgdx.util.Settings;
import com.tanchiki.libgdx.util.TextureLoader;

// Exact map background assembled from Maks's 112px constructor tiles:
// the original picture 1:1 under the gameplay objects.
public class ExactBackground extends Actor {
    private final Sprite s;
    private final Sprite detail;

    public ExactBackground(float widthCells, float heightCells) {
        s = new Sprite(TextureLoader.getInstance().getExactMap());
        s.setSize(widthCells * 2, heightCells * 2);
        s.setPosition(0, 0);
        detail = new Sprite(TextureLoader.getInstance().getGrassDetail());
        detail.setSize(widthCells * 2, heightCells * 2);
        detail.setPosition(0, 0);
        setSize(widthCells * 2, heightCells * 2);
    }

    @Override
    public void draw(Batch batch, float parentAlpha) {
        s.draw(batch);
        float q = Math.max(0.5f, Math.min(2f, Settings.grassQuality));
        detail.setAlpha(Math.min(1f, q * 0.75f) * parentAlpha);
        detail.draw(batch);
        if (q > 1.25f) {
            detail.setAlpha((q - 1.25f) * 0.8f * parentAlpha);
            detail.draw(batch);
        }
    }
}
