package com.tanchiki.libgdx.util;

import com.badlogic.gdx.assets.AssetManager;
import com.badlogic.gdx.graphics.Texture;
import com.badlogic.gdx.graphics.g2d.TextureRegion;

public class TextureLoader {

    private static TextureLoader textureLoader = null;

    public static TextureLoader getInstance() {
        if (textureLoader == null) textureLoader = new TextureLoader();
        return textureLoader;
    }

    private Texture bonus;
    private Texture icons;
    private Texture expl;
    private Texture tank_light;
    private Texture tank_heavy;
    private Texture tank_siege;
    private Texture tank_kamikaze;
    private Texture walls;
    private Texture terrains;
    private Texture exactMap, plates;
    public Texture getPlates() { return plates; }
    private Texture terrains2;
    private Texture terrains3;
    private Texture rings;
    private Texture bullets;
    private Texture builds;
    private Texture buildings;
    private Texture track;
    private Texture tree;
    private Texture mines;
    private Texture health_red, health_yell;
    private Texture airplane;
    private Texture spike;
    private Texture cloud;
    private Texture art;
    private Texture triggers;
    private Texture panel_health;
    private Texture overrlaps;
    private Texture turret;
    private Texture grassDetail;
    private Texture[] tankSkins = new Texture[3];
    private TextureRegion[][][] skinRegions = new TextureRegion[3][][];
    private Texture overlay_corner;
    private Texture explRed;
    private Texture explPlazma;
    private TextureRegion[][] tl;
    private TextureRegion[][] te;
    private TextureRegion[][] th;
    private TextureRegion[][] w;
    private TextureRegion[][] t;
    private TextureRegion[][] ts;
    private TextureRegion[][] tk;
    private TextureRegion[][] r;
    private TextureRegion[][] b;
    private TextureRegion[][] e;
    private TextureRegion[][] bu;
    private TextureRegion[][] bui;
    private TextureRegion[][] tr;
    private TextureRegion[][] hr, hy;
    private TextureRegion[][] i;
    private TextureRegion[][] bo;
    private TextureRegion[][] m;
    private TextureRegion[][] air;
    private TextureRegion[][] s;
    private TextureRegion[][] c;
    private TextureRegion[][] tu;
    private TextureRegion[][] trig;
    private TextureRegion[][] ph;
    private TextureRegion[][] o;
    private TextureRegion[][] co;
    private TextureRegion[][] er;
    private TextureRegion[][] ep;

    public TextureRegion d = new TextureRegion(new Texture("texture/ui/billet.png"));
    public static AssetManager manager = new AssetManager();

    public TextureLoader() {
        icons = manager.get("texture/ui/icons.png");
        track = manager.get("texture/terrain/tracks.png");
        buildings = manager.get("texture/builds/buildings.png");
        expl = manager.get("texture/explosion/expl_big.png");
        builds = manager.get("texture/builds/big_builds.png");
        tank_heavy = manager.get("texture/tanks/tank_heavy.png");
        tank_light = manager.get("texture/tanks/tank_light.png");
        tank_siege = manager.get("texture/tanks/tank_siege.png");
        tank_kamikaze = manager.get("texture/tanks/tank_kamikaze.png");
        rings = manager.get("texture/ui/rings.png");
        walls = manager.get("texture/terrain/walls.png");
        bullets = manager.get("texture/bullet/bullets.png");
        terrains = manager.get("texture/terrain/ground.png");
        exactMap = manager.get("texture/terrain/exact_map.jpg");
        grassDetail = manager.get("texture/terrain/grass_detail.png");
        grassDetail.setFilter(Texture.TextureFilter.Linear, Texture.TextureFilter.Linear);
        plates = manager.get("texture/terrain/plates.png");
        plates.setFilter(Texture.TextureFilter.Linear, Texture.TextureFilter.Linear);
        exactMap.setFilter(Texture.TextureFilter.Linear, Texture.TextureFilter.Linear);
        terrains2 = manager.get("texture/terrain/ground2.png");
        terrains3 = manager.get("texture/terrain/ground3.png");
        health_red = manager.get("texture/ui/health_red.png");
        health_yell = manager.get("texture/ui/health_yell.png");
        tree = manager.get("texture/ui/palms.png");
        bonus = manager.get("texture/ui/powerups.png");
        mines = manager.get("texture/terrain/mines.png");
        airplane = manager.get("texture/builds/aircrafts.png");
        spike = manager.get("texture/terrain/spikes.png");
        cloud = manager.get("texture/terrain/clouds.png");
        triggers = manager.get("texture/terrain/triggers.png");
        panel_health = manager.get("texture/ui/panel_health.png");
        overrlaps = manager.get("texture/ui/overlays.png");
        turret = manager.get("texture/tanks/turret.png");
        for (int i = 0; i < 3; i++)
            tankSkins[i] = manager.get("texture/tanks/tank_skin" + (i + 1) + ".png");
        overlay_corner = manager.get("texture/ui/overlay_corn.png");
        explRed = manager.get("texture/explosion/expl_big_red.png");
        explPlazma = manager.get("texture/explosion/expl_big_plasma.png");
        // Smooth scaling: tiles are drawn much larger than their texture size.
        for (Texture tex : new Texture[]{terrains, terrains2, terrains3, walls, spike, turret,
                tank_light, tank_heavy, tank_siege, tank_kamikaze, buildings, builds, tree, track, mines,
                tankSkins[0], tankSkins[1], tankSkins[2]})
            tex.setFilter(Texture.TextureFilter.Linear, Texture.TextureFilter.Linear);
        split();
    }

    public static void load() {
        manager.load("texture/ui/icons.png", Texture.class);
        manager.load("texture/terrain/tracks.png", Texture.class);
        manager.load("texture/builds/buildings.png", Texture.class);
        manager.load("texture/explosion/expl_big.png", Texture.class);
        manager.load("texture/builds/big_builds.png", Texture.class);
        manager.load("texture/tanks/tank_heavy.png", Texture.class);
        manager.load("texture/tanks/tank_light.png", Texture.class);
        manager.load("texture/tanks/tank_siege.png", Texture.class);
        manager.load("texture/tanks/tank_kamikaze.png", Texture.class);
        manager.load("texture/ui/rings.png", Texture.class);
        manager.load("texture/terrain/walls.png", Texture.class);
        manager.load("texture/bullet/bullets.png", Texture.class);
        manager.load("texture/terrain/ground.png", Texture.class);
        manager.load("texture/terrain/exact_map.jpg", Texture.class);
        manager.load("texture/terrain/grass_detail.png", Texture.class);
        manager.load("texture/terrain/plates.png", Texture.class);
        manager.load("texture/terrain/ground2.png", Texture.class);
        manager.load("texture/terrain/ground3.png", Texture.class);
        manager.load("texture/ui/health_red.png", Texture.class);
        manager.load("texture/ui/health_yell.png", Texture.class);
        manager.load("texture/ui/palms.png", Texture.class);
        manager.load("texture/ui/powerups.png", Texture.class);
        manager.load("texture/terrain/mines.png", Texture.class);
        manager.load("texture/builds/aircrafts.png", Texture.class);
        manager.load("texture/terrain/spikes.png", Texture.class);
        manager.load("texture/terrain/clouds.png", Texture.class);
        manager.load("texture/terrain/triggers.png", Texture.class);
        manager.load("texture/ui/panel_health.png", Texture.class);
        manager.load("texture/ui/overlays.png", Texture.class);
        manager.load("texture/tanks/turret.png", Texture.class);
        manager.load("texture/tanks/tank_skin1.png", Texture.class);
        manager.load("texture/tanks/tank_skin2.png", Texture.class);
        manager.load("texture/tanks/tank_skin3.png", Texture.class);
        manager.load("texture/ui/overlay_corn.png", Texture.class);
        manager.load("texture/explosion/expl_big_red.png", Texture.class);
        manager.load("texture/explosion/expl_big_plasma.png", Texture.class);
    }

    private void split() {
        tr = TextureRegion.split(track, track.getWidth() / 20, track.getHeight() / 1);
        tl = TextureRegion.split(tank_light, tank_light.getWidth() / 16, tank_light.getHeight() / 1);
        ts = TextureRegion.split(tank_siege, tank_siege.getWidth() / 16, tank_siege.getHeight() / 1);
        th = TextureRegion.split(tank_heavy, tank_light.getWidth() / 16, tank_light.getHeight() / 1);
        tk = TextureRegion.split(tank_kamikaze, tank_kamikaze.getWidth() / 16, tank_kamikaze.getHeight() / 1);
        w = TextureRegion.split(walls, walls.getHeight(), walls.getHeight() / 1);
        // Ground sheet is split into 3 textures (76px tiles would exceed GPU
        // texture size limits in one sheet); merge frames back into one array.
        TextureRegion[] g1 = TextureRegion.split(terrains, terrains.getHeight(), terrains.getHeight())[0];
        TextureRegion[] g2 = TextureRegion.split(terrains2, terrains2.getHeight(), terrains2.getHeight())[0];
        TextureRegion[] g3 = TextureRegion.split(terrains3, terrains3.getHeight(), terrains3.getHeight())[0];
        t = new TextureRegion[1][g1.length + g2.length + g3.length];
        System.arraycopy(g1, 0, t[0], 0, g1.length);
        System.arraycopy(g2, 0, t[0], g1.length, g2.length);
        System.arraycopy(g3, 0, t[0], g1.length + g2.length, g3.length);
        r = TextureRegion.split(rings, rings.getWidth() / 5, rings.getHeight() / 1);
        bu = TextureRegion.split(builds, builds.getWidth() / 2, builds.getHeight() / 1);
        e = TextureRegion.split(expl, expl.getWidth() / 28, expl.getHeight() / 1);
        bui = TextureRegion.split(buildings, buildings.getWidth() / 5, buildings.getHeight() / 1);
        b = TextureRegion.split(bullets, bullets.getWidth() / 23, bullets.getHeight() / 1);
        hr = TextureRegion.split(health_red, health_red.getWidth() / 12, health_red.getHeight() / 1);
        hy = TextureRegion.split(health_yell, health_yell.getWidth() / 12, health_yell.getHeight() / 1);
        te = TextureRegion.split(tree, tree.getWidth() / 5, tree.getHeight() / 1);
        i = TextureRegion.split(icons, icons.getWidth() / 43, icons.getHeight() / 1);
        bo = TextureRegion.split(bonus, bonus.getWidth() / 20, bonus.getHeight() / 1);
        m = TextureRegion.split(mines, mines.getWidth() / 5, mines.getHeight() / 1);
        air = TextureRegion.split(airplane, airplane.getWidth() / 2, airplane.getHeight());
        s = TextureRegion.split(spike, spike.getWidth() / 3, spike.getHeight());
        c = TextureRegion.split(cloud, cloud.getWidth() / 6, cloud.getHeight());
        trig = TextureRegion.split(triggers, triggers.getWidth() / 10, triggers.getHeight());
        ph = TextureRegion.split(panel_health, panel_health.getWidth() / 6, panel_health.getHeight() / 1);
        o = TextureRegion.split(overrlaps, overrlaps.getWidth() / 5, overrlaps.getHeight() / 1);
        tu = TextureRegion.split(turret, turret.getWidth() / 16, turret.getHeight() / 1);
        for (int i = 0; i < 3; i++)
            skinRegions[i] = TextureRegion.split(tankSkins[i], tankSkins[i].getWidth() / 16, tankSkins[i].getHeight());
        co = TextureRegion.split(overlay_corner, overlay_corner.getWidth() / 4, overlay_corner.getHeight());
        er = TextureRegion.split(explRed, explRed.getWidth() / 12, explRed.getHeight());
        ep = TextureRegion.split(explPlazma, explPlazma.getWidth() / 12, explPlazma.getHeight());
    }

    public static void init() {
        getInstance();
    }

    public TextureRegion[][] getOverlayCorner() {
        return co;
    }

    public TextureRegion[][] getTurrets() {
        return tu;
    }

    // skin: 1..3, returns null for the original skin (0)
    public TextureRegion[] getTankSkin(int skin) {
        if (skin < 1 || skin > 3) return null;
        return skinRegions[skin - 1][0];
    }

    public TextureRegion[][] getOverlayers() {
        return o;
    }

    public TextureRegion[][] getPanelHealth() {
        return ph;
    }

    public TextureRegion[][] getTriggers() {
        return trig;
    }

    public TextureRegion[][] getClouds() {
        return c;
    }

    public TextureRegion[][] getSpike() {
        return s;
    }

    public TextureRegion[][] getAirplane() {
        return air;
    }

    public TextureRegion[][] getMines() {
        return m;
    }

    public TextureRegion[][] getBonus() {
        return bo;
    }

    public TextureRegion[][] getIcons() {
        return i;
    }

    public TextureRegion[][] getPalms() {
        return te;
    }

    public TextureRegion[][] getHealthRed() {
        return hr;
    }

    public TextureRegion[][] getHealthYell() {
        return hy;
    }

    public TextureRegion[][] getTracks() {
        return tr;
    }

    public TextureRegion[][] getBuildings() {
        return bui;
    }

    public TextureRegion[][] getRedExpl() {
        return er;
    }

    public TextureRegion[][] getBlueExpl() {
        return ep;
    }

    public TextureRegion[][] getExpl() {
        return e;
    }

    public TextureRegion[][] getBuilds() {
        return bu;
    }

    public TextureRegion[][] getTankLight() {
        return tl;
    }

    public TextureRegion[][] getTankHeavy() {
        return th;
    }

    public TextureRegion[][] getTankSiege() {
        return ts;
    }

    public TextureRegion[][] getTankKamikaze() {
        return tk;
    }

    public TextureRegion[][] getWalls() {
        return w;
    }

    public TextureRegion getExactMap() {
        return new TextureRegion(exactMap);
    }

    public TextureRegion getGrassDetail() {
        return new TextureRegion(grassDetail);
    }

    public TextureRegion[][] getTerrains() {
        return t;
    }

    public TextureRegion[][] getRings() {
        return r;
    }

    public TextureRegion[][] getBullets() {
        return b;
    }
}
