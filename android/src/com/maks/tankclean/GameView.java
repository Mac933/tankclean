package com.maks.tankclean;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Rect;
import android.graphics.RectF;
import android.view.MotionEvent;
import android.view.View;

import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

public class GameView extends View {
    final MainActivity a;
    final Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
    Bitmap atlas, autotiles, grassField, grassDetail, originalObjects, tankSilver, tankGreen, tankEnemy;
    Bitmap oldWalls, oldTurret, oldEnemy, oldBullets, oldExpl, oldTracks, oldExplSmall, oldSpikes;
    Bitmap groundCache, grassSmooth;
    float groundCacheQ = -1;
    // sharp rendering: camera snapped to whole pixels, tank/turret
    // sprites pre-scaled once to their exact drawn size and blitted 1:1
    float camX, camY;
    Bitmap scaledSilver, scaledGreen, scaledEnemy;
    int scaledSilverS, scaledGreenS, scaledEnemyS;
    Bitmap[] turretFrames; int turretS;
    static int evenPx(float v) { int i = Math.round(v); return i % 2 == 0 ? i : i + 1; }
    float snapScreen(float worldPx, float cam) { return Math.round(worldPx - cam) + cam; }
    static final String[] BUILTIN = {
        "bonus_lightning","brick","brick_dark","crater","grass","grass_2","hedgehog","hedgehog_2",
        "metal_block","metal_block_2","pebbles","road_cross","road_end","road_h","road_v","sand",
        "sand_edge","slab","slab_2","slab_broken","slab_broken_2","slab_broken_3","stone","stone_2",
        "tank","tank_2","trench_bend","trench_corner","trench_end","trench_h","trench_v"};
    final Map<String, Integer> builtinIdx = new HashMap<String, Integer>();
    // input state
    int joyPointer = -1, firePointer = -1, sliderPointer = -1;
    float joyCx, joyCy, joyDx, joyDy;
    boolean firing;
    int moveDir = -1, lastDir = -1;
    long lastTime;
    float accumulator;
    float renderAlpha = 1f; // fraction of 60 Hz logic step, old GameStage.renderAlpha
    // settings sliders: label, min, max, getter via index
    static final String[] SLIDER_LABELS = {"Музыка","Эффекты","Масштаб","Размер кнопок",
        "Прозрачность кнопок","Скорость поворота","Скорость движения","Скорость пули",
        "Размер танка","Качество травы"};
    final RectF[] sliderRects = new RectF[SLIDER_LABELS.length];
    int activeSlider = -1;

    GameView(MainActivity a) {
        super(a); this.a = a;
        for (int i = 0; i < BUILTIN.length; i++) builtinIdx.put(BUILTIN[i], i);
        atlas = load("tiles_atlas.png"); autotiles = load("autotiles_atlas.png");
        grassField = load("grass_field.png"); grassDetail = load("grass_detail.png");
        originalObjects = load("original_objects.png");
        tankSilver = load("tank_silver.png"); tankGreen = load("tank_green.png");
        tankEnemy = load("tank_enemy.png");
        oldWalls = load("old_walls.png"); oldTurret = load("old_turret.png");
        oldEnemy = load("old_enemy.png"); oldBullets = load("old_bullets.png");
        oldExpl = load("old_expl.png"); oldTracks = load("old_tracks.png");
        oldExplSmall = load("old_expl_small.png"); oldSpikes = load("old_spikes.png");
        for (int i = 0; i < sliderRects.length; i++) sliderRects[i] = new RectF();
        setFocusable(true);
    }
    Bitmap load(String name) {
        try {
            InputStream in = a.getAssets().open(name);
            Bitmap b = BitmapFactory.decodeStream(in); in.close(); return b;
        } catch (Exception e) { return null; }
    }
    void rebuildGround() { groundCache = null; }

    float sliderValue(int i) {
        switch (i) {
            case 0: return a.musicVol; case 1: return a.fxVol; case 2: return a.zoom;
            case 3: return a.btnSize; case 4: return a.btnAlpha; case 5: return a.turnMul;
            case 6: return a.speedMul; case 7: return a.bulletMul; case 8: return a.tankSize;
            default: return a.grassQ;
        }
    }
    float sliderMin(int i) { return i == 0 || i == 1 || i == 4 || i == 9 ? 0f : 0.5f; }
    float sliderMax(int i) { return i == 0 || i == 1 || i == 4 || i == 9 ? 1f : (i == 8 ? 1.6f : 2f); }
    void setSlider(int i, float frac) {
        float v = sliderMin(i) + Math.max(0, Math.min(1, frac)) * (sliderMax(i) - sliderMin(i));
        switch (i) {
            case 0: a.musicVol = v; break; case 1: a.fxVol = v; break; case 2: a.zoom = v; break;
            case 3: a.btnSize = v; break; case 4: a.btnAlpha = v; break; case 5: a.turnMul = v; break;
            case 6: a.speedMul = v; break; case 7: a.bulletMul = v; break; case 8: a.tankSize = v; break;
            case 9: a.grassQ = v; groundCache = null; break;
        }
        a.saveSettings();
    }

    // ---------- ground cache: editor rendering, grass one cloth ----------
    Bitmap buildGround() {
        MapData m = a.currentMap;
        int cell = 112;
        Bitmap bmp = Bitmap.createBitmap(m.width * cell, m.height * cell, Bitmap.Config.ARGB_8888);
        Canvas c = new Canvas(bmp);
        Paint paint = new Paint(Paint.FILTER_BITMAP_FLAG);
        // grass cloth tiled aligned to map origin (896px = 8 cells)
        if (grassField != null) {
            for (int y = 0; y < m.height * cell; y += 896)
                for (int x = 0; x < m.width * cell; x += 896)
                    c.drawBitmap(grassField, x, y, paint);
        } else { c.drawColor(Color.rgb(95, 128, 19)); }
        // Grass quality around the editor default 0.7: below it the cloth
        // is smoothed (minimum = smooth), at 0.7 it is exactly the editor
        // grass, above it a strong blade-detail overlay fades in (maximum
        // = visibly more detailed). The old overlay was near-transparent
        // and the same colour as the field, so the slider changed nothing.
        float q = Math.max(0f, Math.min(1f, a.grassQ));
        if (q < 0.7f && grassField != null) {
            if (grassSmooth == null)
                grassSmooth = Bitmap.createScaledBitmap(grassField, 112, 112, true);
            paint.setAlpha((int) (255 * (0.7f - q) / 0.7f));
            for (int y = 0; y < m.height * cell; y += 896)
                for (int x = 0; x < m.width * cell; x += 896)
                    c.drawBitmap(grassSmooth, null, new RectF(x, y, x + 896, y + 896), paint);
            paint.setAlpha(255);
        } else if (q > 0.7f && grassDetail != null) {
            float t = (q - 0.7f) / 0.3f;
            paint.setAlpha((int) (170 * t));
            for (int y = 0; y < m.height * cell; y += 896)
                for (int x = 0; x < m.width * cell; x += 896)
                    c.drawBitmap(grassDetail, x, y, paint);
            // second, half-tile-offset pass for density at high quality
            paint.setAlpha((int) (90 * t));
            for (int y = -448; y < m.height * cell; y += 896)
                for (int x = -448; x < m.width * cell; x += 896)
                    c.drawBitmap(grassDetail, x, y, paint);
            paint.setAlpha(255);
        }
        for (int y = 0; y < m.height; y++) for (int x = 0; x < m.width; x++) {
            String g = m.groundAt(x, y);
            if (g == null || g.equals("grass") || g.equals("grass_2")) continue;
            drawGroundCell(c, g, x * cell, y * cell, cell,
                    m.groundRot[y * m.width + x], m.groundFlip[y * m.width + x]);
        }
        // spawn lime hatch
        float sx = m.spawnX * cell, sy = m.spawnY * cell;
        paint.setColor(Color.rgb(140, 220, 40));
        c.drawCircle(sx, sy, cell * 0.42f, paint);
        paint.setColor(Color.rgb(90, 160, 20));
        c.drawCircle(sx, sy, cell * 0.30f, paint);
        return bmp;
    }
    void drawGroundCell(Canvas c, String g, float px, float py, float size, int rot, boolean flip) {
        Paint paint = new Paint(Paint.FILTER_BITMAP_FLAG);
        c.save();
        c.translate(px + size / 2, py + size / 2);
        if (rot != 0) c.rotate(rot);
        if (flip) c.scale(-1, 1);
        RectF dst = new RectF(-size / 2, -size / 2, size / 2, size / 2);
        if (g.startsWith("auto:")) {
            // auto:<family>:<mask>:<phase>, atlas idx family*32+phase*16+mask
            String[] parts = g.split(":");
            int mask = parts.length > 2 ? Integer.parseInt(parts[2]) : 0;
            int phase = parts.length > 3 ? Integer.parseInt(parts[3]) : 0;
            int idx = ("road".equals(parts[1]) ? 32 : 0) + phase * 16 + mask;
            if (autotiles != null)
                c.drawBitmap(autotiles, new Rect((idx % 8) * 112 + 1, (idx / 8) * 112 + 1,
                        (idx % 8) * 112 + 111, (idx / 8) * 112 + 111), dst, paint);
        } else if (g.startsWith("sandauto:")) {
            String[] parts = g.split(":");
            int mask = Integer.parseInt(parts[1]);
            Bitmap sand = sandTile(mask);
            if (sand != null) c.drawBitmap(sand, null, dst, paint);
        } else {
            Integer idx = builtinIdx.get(g);
            if (idx != null && atlas != null)
                c.drawBitmap(atlas, new Rect((idx % 8) * 112 + 1, (idx / 8) * 112 + 1,
                        (idx % 8) * 112 + 111, (idx / 8) * 112 + 111), dst, paint);
        }
        c.restore();
    }
    final Map<Integer, Bitmap> sandCache = new HashMap<Integer, Bitmap>();
    Bitmap sandTile(int mask) {
        Bitmap cached = sandCache.get(mask);
        if (cached != null) return cached;
        Integer idx = builtinIdx.get("sand");
        if (idx == null || atlas == null) return null;
        Bitmap tile = Bitmap.createBitmap(atlas, (idx % 8) * 112, (idx / 8) * 112, 112, 112)
                .copy(Bitmap.Config.ARGB_8888, true);
        if (mask != 255) {
            int[] px = new int[112 * 112];
            tile.getPixels(px, 0, 112, 0, 0, 112, 112);
            for (int y = 0; y < 112; y++) for (int x = 0; x < 112; x++) {
                float d = 1e9f;
                if ((mask & 1) == 0) d = Math.min(d, y);
                if ((mask & 4) == 0) d = Math.min(d, 112 - x);
                if ((mask & 16) == 0) d = Math.min(d, 112 - y);
                if ((mask & 64) == 0) d = Math.min(d, x);
                float t = Math.max(0, Math.min(1, d / 55f));
                float alpha = t * t * (3 - 2 * t);
                int i = y * 112 + x;
                px[i] = ((int) (alpha * 255) << 24) | (px[i] & 0x00FFFFFF);
            }
            tile.setPixels(px, 0, 112, 0, 0, 112, 112);
        }
        sandCache.put(mask, tile);
        return tile;
    }

    // ---------- drawing ----------
    float cellPx() {
        // whole pixels per cell: tile positions/sizes land on the pixel
        // grid instead of cycling through sub-pixel phases (blur/shimmer)
        return Math.max(16, Math.round(Math.min(getWidth() / 13f, getHeight() / 8f) * a.zoom));
    }
    @Override protected void onDraw(Canvas c) {
        super.onDraw(c);
        long now = System.nanoTime();
        float frame = lastTime == 0 ? 0 : (now - lastTime) / 1e9f;
        lastTime = now;
        if (a.screen == MainActivity.GAME && !a.world.won && !a.world.lost) {
            accumulator += Math.min(frame, 0.1f);
            float step = 1f / 60f;
            while (accumulator >= step) {
                a.world.step(step, moveDir, firing);
                accumulator -= step;
            }
            renderAlpha = Math.max(0f, Math.min(1f, accumulator / step));
            for (String e : a.world.events) {
                if (e.equals("shoot") || e.equals("eshoot")) a.play("shell_default");
                else if (e.equals("hitwall") || e.equals("walldown")) a.play("hit_wall_def0" + (1 + (int) (Math.random() * 2)));
                else if (e.equals("hitmetal")) a.play("hit_metal0" + (1 + (int) (Math.random() * 2)));
                else if (e.equals("hit")) a.play("hit_metal0" + (1 + (int) (Math.random() * 2))); // old Bullet.act getHitMetal
                else if (e.equals("explosion")) a.play("explosion_medium01");
                else if (e.equals("bulletclash")) a.play("explosion_small0" + (1 + (int) (Math.random() * 2)));
                else if (e.equals("bonus")) a.play("fx_powerup_pickup");
            }
            a.world.events.clear();
        }
        drawWorld(c);
        if (a.screen == MainActivity.MENU) drawMenu(c);
        else if (a.screen == MainActivity.SETTINGS) drawSettings(c);
        else if (a.screen == MainActivity.PAUSE) drawPause(c);
        else drawHud(c);
        if (a.screen == MainActivity.GAME && (a.world.won || a.world.lost)) drawEnd(c);
        postInvalidateOnAnimation();
    }

    void drawWorld(Canvas c) {
        if (groundCache == null || groundCacheQ != a.grassQ) {
            groundCache = buildGround(); groundCacheQ = a.grassQ;
        }
        World w = a.world; MapData m = a.currentMap;
        float cell = cellPx();
        // camera follows the interpolated render position (same as the
        // tank sprite), not the 60 Hz logic position: before, camera
        // stepped while the tank glided, so the sprite cycled through
        // sub-pixel phases and periodically went blurry. Snap to whole
        // pixels so ground/objects/tanks are always resampled identically.
        camX = clamp(w.player.renderX(renderAlpha) * cell - getWidth() / 2f, 0, Math.max(0, m.width * cell - getWidth()));
        camY = clamp(w.player.renderY(renderAlpha) * cell - getHeight() / 2f, 0, Math.max(0, m.height * cell - getHeight()));
        if (m.width * cell < getWidth()) camX = (m.width * cell - getWidth()) / 2f;
        if (m.height * cell < getHeight()) camY = (m.height * cell - getHeight()) / 2f;
        camX = Math.round(camX); camY = Math.round(camY);
        c.drawColor(Color.rgb(60, 85, 25));
        Paint paint = new Paint(Paint.FILTER_BITMAP_FLAG);
        c.save(); c.translate(-camX, -camY);
        c.drawBitmap(groundCache, null, new RectF(0, 0, m.width * cell, m.height * cell), paint);
        // caterpillar tracks: old tracks.png stamp, 1 cell, alpha fades
        // over 10 s like old Track (HP -= delta/10), player and enemies
        if (oldTracks != null) {
            for (World.Track t : w.tracks) {
                paint.setAlpha((int) (255 * Math.max(0, Math.min(1, t.life / 10f))));
                c.drawBitmap(oldTracks, new Rect(t.frame * 20, 0, t.frame * 20 + 20, 20),
                        new RectF(t.x * cell - cell / 2, t.y * cell - cell / 2,
                                t.x * cell + cell / 2, t.y * cell + cell / 2), paint);
            }
            paint.setAlpha(255);
        }
        // objects
        for (int y = 0; y < m.height; y++) for (int x = 0; x < m.width; x++) {
            int type = w.typeAt(x, y);
            if (type == World.EMPTY) continue;
            String slug = m.objectAt(x, y);
            // same-type neighbours: stone/brick/concrete clusters merge
            // into one mass, no dark seam between cells (Maks)
            int nb = 0;
            if (type == World.STONE || type == World.BRICK || type == World.METAL) {
                if (w.typeAt(x - 1, y) == type) nb |= 1;
                if (w.typeAt(x + 1, y) == type) nb |= 2;
                if (w.typeAt(x, y - 1) == type) nb |= 4;
                if (w.typeAt(x, y + 1) == type) nb |= 8;
            }
            drawObject(c, slug, type, w.cellHp[y * m.width + x],
                    x * cell, y * cell, cell, m.objectsRot[y * m.width + x], nb);
        }
        for (World.Turret t : w.turrets) if (t.alive) drawTurret(c, t, cell);
        for (World.Tank e : w.enemies) if (e.alive) drawTank(c, e, cell, tankEnemy, 1f);
        if (w.player.alive) {
            boolean blink = w.player.invuln > 0 && ((int) (w.time * 8) % 2 == 0);
            if (!blink) drawTank(c, w.player, cell, a.skin == 0 ? tankSilver : tankGreen, a.tankSize);
        }
        for (World.Bullet b : w.bullets) {
            if (oldBullets != null) {
                // old Bullet.draw(): frame by direction, sprite 24/10 units = 1.2 cells
                int bf = World.bulletFrame(b.angle);
                float bs = cell * 1.2f;
                c.drawBitmap(oldBullets, new Rect(bf * 24, 0, bf * 24 + 24, 24),
                        new RectF(b.x * cell - bs / 2, b.y * cell - bs / 2,
                                b.x * cell + bs / 2, b.y * cell + bs / 2), paint);
            } else {
                p.setColor(Color.rgb(255, 220, 80));
                c.drawCircle(b.x * cell, b.y * cell, cell * 0.07f, p);
            }
        }
        // muzzle flash: old expl_small frames at the barrel tip
        if (oldExplSmall != null) {
            for (World.Flash f : w.flashes) {
                int fr = Math.min(6, (int) (f.time / 0.16f * 7));
                float fs = cell * (0.55f + f.time * 2.2f);
                paint.setAlpha((int) (255 * Math.max(0, 1 - f.time / 0.16f)));
                c.drawBitmap(oldExplSmall, new Rect(fr * 15, 0, fr * 15 + 15, 15),
                        new RectF(f.x * cell - fs / 2, f.y * cell - fs / 2,
                                f.x * cell + fs / 2, f.y * cell + fs / 2), paint);
            }
            paint.setAlpha(255);
        }
        for (World.Expl e : w.explosions) {
            if (oldExpl == null) break;
            int fr = e.smoke ? 15 : Math.min(27, (int) (e.time / World.IMPACT_EXPL_TIME * 28));
            float es = cell * 1.7f * e.scale * (e.smoke ? 1f + e.time * 0.4f : 1f);
            paint.setAlpha(e.smoke ? (int) (200 * Math.max(0, 1 - e.time / 2f)) : 255);
            c.drawBitmap(oldExpl, new Rect(fr * 35, 0, fr * 35 + 35, 35),
                    new RectF(e.x * cell - es / 2, e.y * cell - es / 2,
                            e.x * cell + es / 2, e.y * cell + es / 2), paint);
            paint.setAlpha(255);
        }
        for (World.Particle pt : w.particles) {
            float f = pt.life / pt.maxLife;
            p.setColor(pt.kind == 1 ? Color.argb((int) (220 * f), 255, 140, 30)
                    : Color.argb((int) (200 * f), 255, 230, 150));
            c.drawCircle(pt.x * cell, pt.y * cell, cell * (pt.kind == 1 ? 0.16f : 0.08f) * f + 2, p);
        }
        c.restore();
    }
    static float clamp(float v, float lo, float hi) { return Math.max(lo, Math.min(hi, v)); }

    void drawObject(Canvas c, String slug, int type, int hp, float px, float py, float cell, int rot, int nb) {
        Paint paint = new Paint(Paint.FILTER_BITMAP_FLAG);
        boolean wall = type == World.STONE || type == World.BRICK || type == World.METAL;
        // soft shadow like editor (not under hedgehogs: old APK drew the
        // transparent spikes sprite straight on the grass, no dark spot).
        // Walls: shadow only on the cluster's outer right/bottom edge,
        // never between same-type neighbours.
        if (wall) {
            p.setColor(Color.argb(70, 10, 20, 0));
            if ((nb & 2) == 0) c.drawRect(px + cell, py + cell * 0.08f, px + cell * 1.02f, py + cell * 1.02f, p);
            if ((nb & 8) == 0) c.drawRect(px + cell * 0.06f, py + cell, px + cell * 1.02f, py + cell * 1.02f, p);
        } else if (type != World.HEDGEHOG) {
            p.setColor(Color.argb(70, 10, 20, 0));
            c.drawRect(px + cell * 0.06f, py + cell * 0.08f, px + cell * 1.02f, py + cell * 1.02f, p);
        }
        c.save(); c.translate(px + cell / 2, py + cell / 2); if (rot != 0) c.rotate(rot);
        RectF dst = new RectF(-cell / 2, -cell / 2, cell / 2, cell / 2);
        if (type == World.HEDGEHOG && oldSpikes != null) {
            // old Spike: spikes.png frame 0, 112x112, transparent, 1 cell
            c.drawBitmap(oldSpikes, new Rect(0, 0, 112, 112), dst, paint);
        } else if (type == World.HATCH && originalObjects != null) {
            c.drawBitmap(originalObjects, new Rect(1, 1, 111, 111), dst, paint);
        } else if ((type == World.STONE || type == World.BRICK) && oldWalls != null) {
            int fr = World.wallFrame(type, hp); // old damage-stage picture
            // crop the frame's dark border on sides with a same-type
            // neighbour so the cluster reads as one mass; the frame
            // stays only on the outer edge (single blocks unchanged)
            int in = 7;
            c.drawBitmap(oldWalls, new Rect(fr * 76 + ((nb & 1) != 0 ? in : 0),
                    (nb & 4) != 0 ? in : 0,
                    fr * 76 + 76 - ((nb & 2) != 0 ? in : 0),
                    76 - ((nb & 8) != 0 ? in : 0)), dst, paint);
        } else {
            Integer idx = slug == null ? null : builtinIdx.get(slug);
            if (idx != null && atlas != null) {
                int in = type == World.METAL ? 10 : 0; // concrete cluster: no seam
                c.drawBitmap(atlas, new Rect((idx % 8) * 112 + 1 + ((nb & 1) != 0 ? in : 0),
                        (idx / 8) * 112 + 1 + ((nb & 4) != 0 ? in : 0),
                        (idx % 8) * 112 + 111 - ((nb & 2) != 0 ? in : 0),
                        (idx / 8) * 112 + 111 - ((nb & 8) != 0 ? in : 0)), dst, paint);
            }
        }
        c.restore();
    }
    void drawTurret(Canvas c, World.Turret t, float cell) {
        float px = snapScreen(t.x * cell, camX), py = snapScreen(t.y * cell, camY);
        if (oldTurret != null) {
            int fr = ((Math.round((t.angle - 180f) / 22.5f) % 16) + 16) % 16;
            int s2 = evenPx(cell * 1.12f);
            if (turretFrames == null || turretS != s2) {
                turretS = s2; turretFrames = new Bitmap[16];
                for (int i = 0; i < 16; i++)
                    turretFrames[i] = Bitmap.createScaledBitmap(
                        Bitmap.createBitmap(oldTurret, i * 76, 0, 76, 76), s2, s2, true);
            }
            c.drawBitmap(turretFrames[fr], px - s2 / 2f, py - s2 / 2f, null);
        }
        hpBar(c, px, py - cell * 0.72f, cell, t.hp / t.maxHp);
    }
    void drawTank(Canvas c, World.Tank t, float cell, Bitmap bmp, float sizeMul) {
        // snap centre to a whole screen pixel: 1px steps are invisible
        // at driving speed, but the sprite is then identical every frame
        float px = snapScreen(t.renderX(renderAlpha) * cell, camX);
        float py = snapScreen(t.renderY(renderAlpha) * cell, camY);
        float ra = t.renderAngle(renderAlpha);
        // old draw sizes: hull 2.6 old units = 1.3 cells, photo skin 2.35 = 1.175
        if (!t.player && oldEnemy != null) {
            int es = evenPx(cell * 1.3f);
            if (scaledEnemy == null || scaledEnemyS != es) {
                scaledEnemyS = es;
                scaledEnemy = Bitmap.createScaledBitmap(
                    Bitmap.createBitmap(oldEnemy, 0, 0, 24, 24), es, es, true);
            }
            c.save(); c.translate(px, py); c.rotate(ra - 180);
            c.drawBitmap(scaledEnemy, -es / 2f, -es / 2f, null);
            c.restore();
        } else if (bmp != null) {
            int s = evenPx(cell * 1.175f * sizeMul);
            // pre-scale the 512px skin once (high quality) to the exact
            // drawn size, then blit 1:1 with no per-frame bilinear resample
            Bitmap scaled;
            if (bmp == tankSilver) {
                if (scaledSilver == null || scaledSilverS != s) {
                    scaledSilver = Bitmap.createScaledBitmap(bmp, s, s, true);
                    scaledSilverS = s;
                }
                scaled = scaledSilver;
            } else {
                if (scaledGreen == null || scaledGreenS != s) {
                    scaledGreen = Bitmap.createScaledBitmap(bmp, s, s, true);
                    scaledGreenS = s;
                }
                scaled = scaledGreen;
            }
            c.save(); c.translate(px, py);
            // skin picture barrel points right; rotate so barrel = hull angle
            c.rotate(ra - 90);
            c.drawBitmap(scaled, -s / 2f, -s / 2f, null);
            c.restore();
        }
        hpBar(c, px, py - cell * 0.68f, cell, t.hp / t.maxHp, t.player);
    }
    void hpBar(Canvas c, float cx, float y, float cell, float frac) {
        hpBar(c, cx, y, cell, frac, false);
    }
    void hpBar(Canvas c, float cx, float y, float cell, float frac, boolean player) {
        float w = cell * 0.9f, h = Math.max(5, cell * 0.13f);
        p.setColor(Color.argb(200, 40, 10, 8));
        c.drawRect(cx - w / 2, y, cx + w / 2, y + h, p);
        p.setColor(0xFF000000 | (player ? World.PLAYER_BAR_GREEN : World.ENEMY_BAR_RED));
        c.drawRect(cx - w / 2, y, cx - w / 2 + w * clamp(frac, 0, 1), y + h, p);
    }

    void text(Canvas c, String s, float x, float y, float size, int color, Paint.Align align) {
        p.setColor(color); p.setTextSize(size); p.setTextAlign(align);
        p.setFakeBoldText(true);
        c.drawText(s, x, y, p);
        p.setFakeBoldText(false);
    }
    RectF button(Canvas c, String label, float cx, float cy, float w, float h, int bg) {
        RectF r = new RectF(cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2);
        p.setColor(bg);
        c.drawRoundRect(r, h * 0.25f, h * 0.25f, p);
        text(c, label, cx, cy + h * 0.16f, h * 0.42f, Color.WHITE, Paint.Align.CENTER);
        return r;
    }
    final RectF[] menuBtns = new RectF[4];
    void drawMenu(Canvas c) {
        p.setColor(Color.argb(120, 0, 0, 0)); c.drawRect(0, 0, getWidth(), getHeight(), p);
        float cx = getWidth() / 2f, h = getHeight();
        text(c, "ТАНЧИКИ", cx, h * 0.20f, h * 0.11f, Color.rgb(255, 140, 40), Paint.Align.CENTER);
        text(c, "чистые", cx, h * 0.27f, h * 0.045f, Color.WHITE, Paint.Align.CENTER);
        text(c, "Карта: " + a.mapName, cx, h * 0.34f, h * 0.035f, Color.rgb(220, 240, 180), Paint.Align.CENTER);
        float bw = Math.min(getWidth() * 0.42f, 520), bh = h * 0.11f;
        menuBtns[0] = button(c, "⚔ В бой", cx, h * 0.47f, bw, bh, Color.rgb(190, 60, 35));
        menuBtns[1] = button(c, "🗺 Загрузить карту", cx, h * 0.61f, bw, bh, Color.rgb(70, 110, 60));
        menuBtns[2] = button(c, "⚙ Настройки", cx, h * 0.75f, bw, bh, Color.rgb(80, 80, 90));
        menuBtns[3] = button(c, "Выход", cx, h * 0.89f, bw, bh, Color.rgb(60, 60, 60));
    }
    final RectF[] pauseBtns = new RectF[3];
    void drawPause(Canvas c) {
        p.setColor(Color.argb(150, 0, 0, 0)); c.drawRect(0, 0, getWidth(), getHeight(), p);
        float cx = getWidth() / 2f, h = getHeight();
        text(c, "Пауза", cx, h * 0.24f, h * 0.09f, Color.WHITE, Paint.Align.CENTER);
        float bw = Math.min(getWidth() * 0.42f, 520), bh = h * 0.11f;
        pauseBtns[0] = button(c, "Продолжить", cx, h * 0.42f, bw, bh, Color.rgb(70, 130, 60));
        pauseBtns[1] = button(c, "⚙ Настройки", cx, h * 0.57f, bw, bh, Color.rgb(80, 80, 90));
        pauseBtns[2] = button(c, "В меню", cx, h * 0.72f, bw, bh, Color.rgb(60, 60, 60));
    }
    RectF endBtn, endMenuBtn;
    void drawEnd(Canvas c) {
        p.setColor(Color.argb(150, 0, 0, 0)); c.drawRect(0, 0, getWidth(), getHeight(), p);
        float cx = getWidth() / 2f, h = getHeight();
        text(c, a.world.won ? "🏆 Победа!" : "💥 Танк уничтожен", cx, h * 0.32f, h * 0.09f,
                a.world.won ? Color.rgb(255, 210, 60) : Color.rgb(255, 90, 70), Paint.Align.CENTER);
        float bw = Math.min(getWidth() * 0.42f, 520), bh = h * 0.11f;
        endBtn = button(c, "Ещё раз", cx, h * 0.52f, bw, bh, Color.rgb(190, 60, 35));
        endMenuBtn = button(c, "В главное меню", cx, h * 0.68f, bw, bh, Color.rgb(60, 60, 60));
    }
    RectF closeBtn, skinBtn, resetMapBtn;
    void drawSettings(Canvas c) {
        p.setColor(Color.argb(215, 18, 22, 14)); c.drawRect(0, 0, getWidth(), getHeight(), p);
        float w = getWidth(), h = getHeight();
        text(c, "Настройки", w / 2f, h * 0.09f, h * 0.06f, Color.WHITE, Paint.Align.CENTER);
        closeBtn = button(c, "✕ Закрыть", w * 0.90f, h * 0.07f, w * 0.16f, h * 0.09f, Color.rgb(150, 50, 40));
        // two columns, five sliders each — everything on one screen, no scrolling
        float colW = w * 0.44f, rowH = h * 0.135f, top = h * 0.20f;
        for (int i = 0; i < SLIDER_LABELS.length; i++) {
            int col = i / 5, row = i % 5;
            float x = w * 0.04f + col * (colW + w * 0.04f);
            float y = top + row * rowH;
            text(c, SLIDER_LABELS[i], x, y, h * 0.038f, Color.WHITE, Paint.Align.LEFT);
            if (i == 9) drawGrassPreview(c, new RectF(x + colW * 0.62f, y - h * 0.042f,
                    x + colW, y + h * 0.012f));
            RectF r = sliderRects[i];
            r.set(x, y + h * 0.025f, x + colW, y + h * 0.075f);
            float frac = (sliderValue(i) - sliderMin(i)) / (sliderMax(i) - sliderMin(i));
            p.setColor(Color.rgb(90, 80, 30));
            c.drawRoundRect(r, r.height() / 2, r.height() / 2, p);
            p.setColor(Color.rgb(255, 200, 0)); // yellow sliders
            c.drawRoundRect(new RectF(r.left, r.top, r.left + r.width() * frac, r.bottom),
                    r.height() / 2, r.height() / 2, p);
            p.setColor(Color.rgb(255, 225, 60));
            c.drawCircle(r.left + r.width() * frac, r.centerY(), r.height() * 0.75f, p);
            p.setColor(Color.rgb(180, 140, 0));
            c.drawCircle(r.left + r.width() * frac, r.centerY(), r.height() * 0.75f, strokePaint());
        }
        skinBtn = button(c, "Скин танка: " + (a.skin == 0 ? "Серебристый" : "Зелёный"),
                w * 0.26f, h * 0.94f, w * 0.44f, h * 0.09f, Color.rgb(80, 100, 60));
        resetMapBtn = button(c, "Карта по умолчанию", w * 0.74f, h * 0.94f, w * 0.44f, h * 0.09f,
                Color.rgb(80, 80, 90));
    }
    // live grass preview next to the quality slider, same recipe as the
    // ground cache, so the effect is visible while dragging in settings
    void drawGrassPreview(Canvas c, RectF r) {
        if (grassField == null) return;
        Paint paint = new Paint(Paint.FILTER_BITMAP_FLAG);
        c.save(); c.clipRect(r);
        c.drawBitmap(grassField, new Rect(0, 0, 448, 448), r, paint);
        float q = Math.max(0f, Math.min(1f, a.grassQ));
        if (q < 0.7f) {
            if (grassSmooth == null)
                grassSmooth = Bitmap.createScaledBitmap(grassField, 112, 112, true);
            paint.setAlpha((int) (255 * (0.7f - q) / 0.7f));
            c.drawBitmap(grassSmooth, new Rect(0, 0, 56, 56), r, paint);
        } else if (q > 0.7f && grassDetail != null) {
            float t = (q - 0.7f) / 0.3f;
            paint.setAlpha((int) (170 * t));
            c.drawBitmap(grassDetail, new Rect(0, 0, 448, 448), r, paint);
            paint.setAlpha((int) (90 * t));
            c.drawBitmap(grassDetail, new Rect(224, 224, 672, 672), r, paint);
        }
        c.restore();
        p.setColor(Color.rgb(255, 200, 0));
        c.drawRect(r, strokePaint());
    }
    Paint strokePaint() {
        Paint s = new Paint(Paint.ANTI_ALIAS_FLAG);
        s.setStyle(Paint.Style.STROKE); s.setStrokeWidth(3); s.setColor(Color.rgb(180, 140, 0));
        return s;
    }
    void drawHud(Canvas c) {
        float w = getWidth(), h = getHeight();
        text(c, "❤ " + Math.max(0, a.world.lives) + "   Врагов: " + a.world.enemiesLeft(),
                w * 0.02f, h * 0.07f, h * 0.045f, Color.WHITE, Paint.Align.LEFT);
        // pause top centre
        p.setColor(Color.argb((int) (200 * a.btnAlpha), 30, 30, 30));
        c.drawCircle(w / 2f, h * 0.07f, h * 0.05f * a.btnSize, p);
        text(c, "⏸", w / 2f, h * 0.085f, h * 0.05f, Color.WHITE, Paint.Align.CENTER);
        // joystick bottom-left
        float jr = h * 0.16f * a.btnSize;
        joyCx = jr * 1.25f; joyCy = h - jr * 1.25f;
        p.setColor(Color.argb((int) (110 * a.btnAlpha), 20, 20, 20));
        c.drawCircle(joyCx, joyCy, jr, p);
        p.setColor(Color.argb((int) (190 * a.btnAlpha), 200, 200, 200));
        c.drawCircle(joyCx + joyDx * jr * 0.55f, joyCy + joyDy * jr * 0.55f, jr * 0.45f, p);
        // fire bottom-right
        float fr = h * 0.14f * a.btnSize;
        p.setColor(Color.argb((int) (200 * a.btnAlpha), 190, 50, 35));
        c.drawCircle(w - fr * 1.3f, h - fr * 1.3f, fr, p);
        text(c, "🔥", w - fr * 1.3f, h - fr * 1.3f + fr * 0.35f, fr * 0.9f, Color.WHITE, Paint.Align.CENTER);
    }

    // ---------- input ----------
    static boolean hit(RectF r, float x, float y) { return r != null && r.contains(x, y); }
    @Override public boolean onTouchEvent(MotionEvent e) {
        int action = e.getActionMasked();
        int idx = e.getActionIndex();
        int id = e.getPointerId(idx);
        float x = e.getX(idx), y = e.getY(idx);
        if (a.screen == MainActivity.GAME && (a.world.won || a.world.lost)) {
            if (action == MotionEvent.ACTION_DOWN && hit(endBtn, x, y)) {
                a.world = a.newWorld(); a.screen = MainActivity.GAME; a.play("ui_button_down");
            } else if (action == MotionEvent.ACTION_DOWN && hit(endMenuBtn, x, y)) {
                // fresh world so the end overlay doesn't cover the menu
                a.world = a.newWorld(); a.screen = MainActivity.MENU; a.play("ui_button_down");
                moveDir = -1; firing = false; joyPointer = firePointer = -1; joyDx = joyDy = 0;
            }
            return true;
        }
        if (a.screen == MainActivity.MENU) {
            if (action == MotionEvent.ACTION_DOWN) {
                a.play("ui_button_down");
                if (hit(menuBtns[0], x, y)) { a.world = a.newWorld(); a.screen = MainActivity.GAME; }
                else if (hit(menuBtns[1], x, y)) a.importMap();
                else if (hit(menuBtns[2], x, y)) { a.settingsFrom = MainActivity.MENU; a.screen = MainActivity.SETTINGS; }
                else if (hit(menuBtns[3], x, y)) a.finish();
            }
            return true;
        }
        if (a.screen == MainActivity.PAUSE) {
            if (action == MotionEvent.ACTION_DOWN) {
                a.play("ui_button_down");
                if (hit(pauseBtns[0], x, y)) a.screen = MainActivity.GAME;
                else if (hit(pauseBtns[1], x, y)) { a.settingsFrom = MainActivity.PAUSE; a.screen = MainActivity.SETTINGS; }
                else if (hit(pauseBtns[2], x, y)) a.screen = MainActivity.MENU;
            }
            return true;
        }
        if (a.screen == MainActivity.SETTINGS) {
            if (action == MotionEvent.ACTION_DOWN || action == MotionEvent.ACTION_POINTER_DOWN) {
                if (hit(closeBtn, x, y)) { a.screen = a.settingsFrom; a.play("ui_button_down"); return true; }
                if (hit(skinBtn, x, y)) { a.skin = 1 - a.skin; a.saveSettings(); a.play("ui_button_down"); return true; }
                if (hit(resetMapBtn, x, y)) { a.resetMap(); return true; }
                for (int i = 0; i < sliderRects.length; i++) {
                    RectF r = sliderRects[i];
                    RectF big = new RectF(r.left - 30, r.top - 40, r.right + 30, r.bottom + 40);
                    if (big.contains(x, y)) {
                        activeSlider = i; sliderPointer = id;
                        setSlider(i, (x - r.left) / r.width());
                        return true;
                    }
                }
            } else if (action == MotionEvent.ACTION_MOVE) {
                for (int i = 0; i < e.getPointerCount(); i++) {
                    if (e.getPointerId(i) == sliderPointer && activeSlider >= 0) {
                        RectF r = sliderRects[activeSlider];
                        setSlider(activeSlider, (e.getX(i) - r.left) / r.width());
                    }
                }
            } else if (action == MotionEvent.ACTION_UP || action == MotionEvent.ACTION_POINTER_UP
                    || action == MotionEvent.ACTION_CANCEL) {
                if (id == sliderPointer) { sliderPointer = -1; activeSlider = -1; }
            }
            return true;
        }
        // GAME
        float w = getWidth(), h = getHeight();
        if (action == MotionEvent.ACTION_DOWN || action == MotionEvent.ACTION_POINTER_DOWN) {
            if (Math.hypot(x - w / 2f, y - h * 0.07f) < h * 0.08f) {
                a.screen = MainActivity.PAUSE; moveDir = -1; firing = false;
                joyPointer = firePointer = -1; joyDx = joyDy = 0;
                return true;
            }
            if (x < w * 0.45f && joyPointer < 0) { joyPointer = id; updateJoy(x, y); }
            else if (x >= w * 0.45f && firePointer < 0) { firePointer = id; firing = true; }
        } else if (action == MotionEvent.ACTION_MOVE) {
            for (int i = 0; i < e.getPointerCount(); i++)
                if (e.getPointerId(i) == joyPointer) updateJoy(e.getX(i), e.getY(i));
        } else if (action == MotionEvent.ACTION_UP || action == MotionEvent.ACTION_POINTER_UP
                || action == MotionEvent.ACTION_CANCEL) {
            if (id == joyPointer) { joyPointer = -1; joyDx = joyDy = 0; moveDir = -1; lastDir = -1; }
            if (id == firePointer) { firePointer = -1; firing = false; }
            if (action == MotionEvent.ACTION_CANCEL) {
                joyPointer = firePointer = -1; firing = false; moveDir = -1; joyDx = joyDy = 0;
            }
        }
        return true;
    }
    void updateJoy(float x, float y) {
        float jr = getHeight() * 0.16f * a.btnSize;
        float dx = (x - joyCx) / jr, dy = (y - joyCy) / jr;
        float len = (float) Math.hypot(dx, dy);
        if (len > 1) { dx /= len; dy /= len; }
        joyDx = dx; joyDy = dy;
        if (len < 0.28f) { moveDir = -1; return; }
        // cardinal with hysteresis so diagonals don't flip-flop
        int dir;
        float ax = Math.abs(dx), ay = Math.abs(dy);
        if (lastDir == 90 || lastDir == 270) dir = ay > ax * 1.35f ? (dy > 0 ? 180 : 0) : (dx > 0 ? 90 : 270);
        else if (lastDir == 0 || lastDir == 180) dir = ax > ay * 1.35f ? (dx > 0 ? 90 : 270) : (dy > 0 ? 180 : 0);
        else dir = ax > ay ? (dx > 0 ? 90 : 270) : (dy > 0 ? 180 : 0);
        moveDir = dir; lastDir = dir;
    }
}
