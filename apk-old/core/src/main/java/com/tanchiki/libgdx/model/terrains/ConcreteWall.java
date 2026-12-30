package com.tanchiki.libgdx.model.terrains;

public class ConcreteWall extends Block {
    public ConcreteWall(float x, float y) {
        super(x, y);
        HP = 1000000;
    }

    @Override
    public void destroyWall() {
        // Concrete is indestructible (Maks's rule): bullets and rockets
        // stop on it but never remove it.
    }
}
