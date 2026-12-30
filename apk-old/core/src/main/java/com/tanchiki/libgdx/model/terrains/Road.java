package com.tanchiki.libgdx.model.terrains;

import com.badlogic.gdx.math.MathUtils;
import com.badlogic.gdx.utils.Align;
import com.tanchiki.libgdx.util.ObjectVariables;

public class Road extends Terrain {
    Object center = last_block;

    public Road(float x, float y) {
        super(x, y);
    }

    public void init() {
        int xx = (int) getX(Align.center);
        int yy = (int) getY(Align.center);

        Object right = null;
        if (g.world_obj.length > xx + ObjectVariables.size_block * 2)
            right = g.world_obj[xx + ObjectVariables.size_block * 2][yy];

        Object left = null;
        if (xx - ObjectVariables.size_block * 2 >= 0)
            left = g.world_obj[xx - ObjectVariables.size_block * 2][yy];

        Object top = null;
        if (g.world_obj[0].length > yy + ObjectVariables.size_block * 2)
            top = g.world_obj[xx][yy + ObjectVariables.size_block * 2];

        Object bottom = null;
        if (yy - ObjectVariables.size_block * 2 >= 0)
            bottom = g.world_obj[xx][yy - ObjectVariables.size_block * 2];

        if (center instanceof Sand) {
            if (right instanceof Road && left instanceof Road) {
                s.setRegion(t[91]);
                //s.setRegion(t[MathUtils.random(91,92)]);
            } else if (top instanceof Road && bottom instanceof Road) {
                s.setRegion(t[94]);
                //s.setRegion(t[MathUtils.random(94,95)]);
            } else if (left instanceof Road) {
                s.setRegion(t[93]);
            } else if (right instanceof Road) {
                s.setRegion(t[90]);
            } else if (bottom instanceof Road) {
                s.setRegion(t[96]);
            } else if (top instanceof Road) {
                s.setRegion(t[97]);
            }
        } else if (center instanceof Grass) {
            boolean r = right instanceof Road && !(right instanceof DirtTrack);
            boolean l = left instanceof Road && !(left instanceof DirtTrack);
            boolean tp = top instanceof Road && !(top instanceof DirtTrack);
            boolean b = bottom instanceof Road && !(bottom instanceof DirtTrack);
            if (r && l && tp && b) s.setRegion(t[75]);            // cross
            else if (r && l && b) s.setRegion(t[76]);             // T opening down
            else if (r && l && tp) s.setRegion(t[77]);            // T opening up
            else if (r && tp && b) s.setRegion(t[78]);            // T opening right
            else if (l && tp && b) s.setRegion(t[81]);            // T opening left
            else if (r && b) s.setRegion(t[82]);                  // corner
            else if (l && b) s.setRegion(t[83]);
            else if (r && tp) s.setRegion(t[84]);
            else if (l && tp) s.setRegion(t[85]);
            else if (r && l) s.setRegion(t[24]);
            else if (tp && b) s.setRegion(t[27]);
            else if (tp) s.setRegion(t[30]);
            else if (b) s.setRegion(t[29]);
            else if (l) s.setRegion(t[26]);
            else if (r) s.setRegion(t[23]);
        }
        isDraw = false;
    }

    private boolean isDraw = true;

    /*@Override
    public void draw(Batch batch, float parentAlpha) {
        if (isDraw)
            init();

        super.draw(batch, parentAlpha);
    }*/

    public static void createRoadGrass(MainTerrain mt, float x, float y, float w, float h) {
        int block = ObjectVariables.size_block * 2;
        //mt.ground.addActor(new Begin(x,y,2));
        if (h == 0)
            for (int i = 0; i < w; i++) {
                if (i == 0) {
                    mt.road.addActor(new Begin(x, y, 1));
                    continue;
                }
                mt.road.addActor(new R(x + block * i, y, 1));
                if (i == (x - 1))
                    mt.road.addActor(new End(x + block * i, y, 1));
            }
        else if (w == 0)
            for (int i = 0; i < h; i++) {
                if (i == 0) {
                    mt.road.addActor(new Begin(x, y, 2));
                    continue;
                }

                mt.road.addActor(new R(x, y + block * i, 2));

                if (i == (h - 1))
                    mt.road.addActor(new End(x, y + block * i, 2));
            }
    }

    public static void createRoadSand(MainTerrain mt, float x, float y, float w, float h) {
        int block = ObjectVariables.size_block * 2;
        //mt.ground.addActor(new Begin(x,y,2));
        if (h == 0)
            for (int i = 0; i < w; i++) {
                if (i == 0) {
                    mt.road.addActor(new Begin(x, y, 1, 1));
                    continue;
                }
                mt.road.addActor(new R(x + block * i, y, 1, 1));
                if (i == (x - 1))
                    mt.road.addActor(new End(x + block * i, y, 1, 1));
            }
        else if (w == 0)
            for (int i = 0; i < h; i++) {
                if (i == 0) {
                    mt.road.addActor(new Begin(x, y, 2, 1));
                    continue;
                }

                mt.road.addActor(new R(x, y + block * i, 2, 1));

                if (i == (h - 1))
                    mt.road.addActor(new End(x, y + block * i, 2, 1));
            }
    }

    private static class Begin extends Road {
        public Begin(float x, float y, int o) {
            super(x, y);
            if (o == 1)
                s.setRegion(t[23]);
            else
                s.setRegion(t[30]);
        }


        public Begin(float x, float y, int o, int i) {
            super(x, y);
            if (o == 1)
                s.setRegion(t[90]);
            else
                s.setRegion(t[97]);
        }
    }

    private static class R extends Road {
        public R(float x, float y, int o) {
            super(x, y);
            if (o == 1)
                s.setRegion(t[MathUtils.random(24, 25)]);
            else
                s.setRegion(t[MathUtils.random(27, 28)]);
            //toFront();
        }


        public R(float x, float y, int o, int i) {
            super(x, y);
            if (o == 1)
                s.setRegion(t[MathUtils.random(91, 92)]);
            else
                s.setRegion(t[MathUtils.random(94, 95)]);
            //toFront();
        }
    }

    private static class End extends Road {
        public End(float x, float y, int o) {
            super(x, y);
            if (o == 1)
                s.setRegion(t[26]);
            else
                s.setRegion(t[29]);
            //toFront();
        }


        public End(float x, float y, int o, int i) {
            super(x, y);
            if (o == 1)
                s.setRegion(t[93]);
            else
                s.setRegion(t[96]);
            //toFront();
        }
    }
}
