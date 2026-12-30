package com.tanchiki.libgdx.model.terrains;

import com.tanchiki.libgdx.util.SoundLoader;

// Metal hatch object from the picture map: a monolithic block.
// Tanks cannot drive over it and bullets cannot pass through it;
// it cannot be destroyed (like an iron wall).
public class HatchWall extends Block {
    public HatchWall(float x, float y) {
        super(x, y);
        s.setRegion(t[22]);
        sound = SoundLoader.getInstance().getHitMetal();
    }

    @Override
    public void destroyWall() {
        // monolithic: never destroyed
    }
}

