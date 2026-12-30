package com.tanchiki.libgdx.model.terrains;

// Grass is one continuous 4x4-cell field texture (frames 6-21);
// each cell draws its own subtile, so no squares are visible.
public class Grass extends Terrain {
    public Grass(float x, float y) {
        super(x, y);
        int col = Math.abs((int) (x / 2)) % 4;
        int row = Math.abs((int) (y / 2)) % 4;
        s.setRegion(t[6 + col + (3 - row) * 4]);
    }
}
