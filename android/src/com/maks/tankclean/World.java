package com.maks.tankclean;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.List;
import java.util.Random;

/** Clean game logic. Coordinates in cells, y down, angle 0=up 90=right.
 *  Movement/shooting pace adapted from the old TankzorsTiles mod:
 *  fixed 60 Hz logic, hull turn 10 deg/logic frame, cardinal driving,
 *  wall sliding, 1-cell passages. Pure Java — headless tests drive it. */
public final class World {
    public static final int EMPTY = 0, STONE = 1, BRICK = 2, METAL = 3,
            HEDGEHOG = 4, HATCH = 5, BONUS = 6;
    public final MapData map;
    public final int[] cellType, cellHp;
    public float speedMul = 1f, turnMul = 1f, bulletMul = 1f;
    // Exact old-mod parameters (cell = 2 old units, 60 Hz logic):
    public static final float TURN_DEG_PER_FRAME = 10f;      // Tank.updateRotation step
    public static final float PLAYER_SPEED = 0.14f * 60 / 2; // TankUser.speed -> cells/s
    public static final float ENEMY_SPEED = 0.07f * 60 / 2;  // TankLight.speed
    public static final float BULLET_SPEED = 0.4f * 60 / 2;  // BulletLight speed 2/5
    public static final float BULLET_INTERVAL = 1.0f;        // Tank.timeBullet
    public static final float TRACK_LIFE = 10f;              // Track HP -= delta/10
    // Old SmallExplosion on bullet impact, one to one: expl_big sheet
    // (28 frames), sprite 3.5/1.5 old units = 1.1667 cells across
    // (render size is 1.7*scale cells), frame duration = one 60 Hz
    // logic frame like old duration=Gdx.graphics.getDeltaTime().
    public static final float IMPACT_EXPL_CELLS = 3.5f / 1.5f / 2f;
    public static final float IMPACT_EXPL_SCALE = IMPACT_EXPL_CELLS / 1.7f;
    public static final float IMPACT_EXPL_TIME = 28f / 60f;
    public static final int PLAYER_BAR_GREEN = 0x28C83C;
    public static final int ENEMY_BAR_RED = 0xD81F14;

    public static final class Tank {
        public float x, y, angle, turretAngle, hp = 5, maxHp = 5, cooldown, invuln, boost;
        public boolean player, alive = true;
        public float aiTimer, stuckTimer, lastX, lastY;
        public int laneDir = -1; // current tile-lane heading (cardinal) or -1
        public int lastLaneDir = -1;
        public int turningTo = -1;      // pending hull turn target, -1 = none (old Tank.angle)
        public float turnRemaining;     // signed degrees still to rotate
        public float rotAcc;            // old rotAcc: fractional turn accumulator
        public float prevX = Float.NaN, prevY = Float.NaN, prevAngle = Float.NaN;
        /** Render interpolation between 60 Hz logic steps, like old renderAngle/X/Y. */
        public float renderX(float alpha) { return Float.isNaN(prevX) || Math.abs(x - prevX) > 1f ? x : prevX + (x - prevX) * alpha; }
        public float renderY(float alpha) { return Float.isNaN(prevY) || Math.abs(y - prevY) > 1f ? y : prevY + (y - prevY) * alpha; }
        public float renderAngle(float alpha) {
            if (Float.isNaN(prevAngle)) return angle;
            return prevAngle + normAngle(angle - prevAngle) * alpha;
        }
        public float trackX = 1e9f, trackY = 1e9f;
        public List<int[]> path;
        Tank(float x, float y, float a, boolean p) {
            this.x = x; this.y = y; angle = a; turretAngle = a; player = p;
            if (!p) { hp = 3; maxHp = 3; }
        }
    }
    public static final class Turret {
        public float x, y, angle, hp = 4, maxHp = 4, cooldown, scanTimer;
        public int scanDir;
        public boolean alive = true;
        Turret(float x, float y, float a) { this.x = x; this.y = y; angle = a; scanDir = ((Math.round(a / 90f) % 4) + 4) % 4 * 90; }
    }
    public static final class Bullet {
        public float x, y, vx, vy, angle; public boolean fromPlayer, alive = true;
    }
    public static final class Particle {
        public float x, y, vx, vy, life, maxLife; public int kind; // 0 spark 1 boom 2 smoke
    }
    /** Old-game explosion animation (expl_big sheet, 28 frames) + smoke. */
    public static final class Expl {
        public float x, y, time, scale; public boolean smoke;
        Expl(float x, float y, float scale, boolean smoke) {
            this.x = x; this.y = y; this.scale = scale; this.smoke = smoke;
        }
    }
    /** Old-game caterpillar track (tracks.png): frame by heading/turn,
     *  fades out over 10 s exactly like old Track (HP -= delta/10). */
    public static final class Track {
        public float x, y, life = TRACK_LIFE;
        public int frame;
    }
    /** Muzzle flash at shot: old expl_small sheet frames at the barrel tip. */
    public static final class Flash {
        public float x, y, angle, time;
    }

    public Tank player;
    public final List<Tank> enemies = new ArrayList<Tank>();
    public final List<Turret> turrets = new ArrayList<Turret>();
    public final List<Bullet> bullets = new ArrayList<Bullet>();
    public final List<Particle> particles = new ArrayList<Particle>();
    public final List<Expl> explosions = new ArrayList<Expl>();
    public final List<Track> tracks = new ArrayList<Track>();
    public final List<Flash> flashes = new ArrayList<Flash>();
    public final List<String> events = new ArrayList<String>();
    public int lives = 3;
    public boolean won, lost;
    public float time;
    private final Random rnd = new Random(12345);

    public World(MapData map) {
        this.map = map;
        cellType = new int[map.width * map.height];
        cellHp = new int[map.width * map.height];
        for (int i = 0; i < cellType.length; i++) {
            String o = map.objects[i];
            if (o == null) continue;
            if (o.startsWith("stone")) { cellType[i] = STONE; cellHp[i] = 5; }
            else if (o.startsWith("brick")) { cellType[i] = BRICK; cellHp[i] = 3; }
            else if (o.startsWith("metal_block")) { cellType[i] = METAL; cellHp[i] = 999; }
            else if (o.startsWith("hedgehog")) { cellType[i] = HEDGEHOG; cellHp[i] = 999; }
            else if (o.startsWith("hatch")) { cellType[i] = HATCH; cellHp[i] = 999; }
            else if (o.startsWith("bonus")) { cellType[i] = BONUS; cellHp[i] = 1; }
        }
        player = new Tank(map.spawnX, map.spawnY, map.spawnAngle, true);
        for (MapData.Ent e : map.entities) {
            if ("turret".equals(e.kind)) turrets.add(new Turret(e.x, e.y, e.angle));
            else if ("enemy".equals(e.kind)) enemies.add(new Tank(e.x, e.y, e.angle, false));
        }
        if (enemies.isEmpty() && turrets.isEmpty()) won = false; // sandbox map: just drive
    }

    /** Damage-stage frame in old walls sheet, exactly as old StoneWall/BrickWall. */
    public static int wallFrame(int type, int hp) {
        if (type == STONE) {
            switch (hp) { case 5: return 0; case 4: return 3; case 3: return 5;
                case 2: return 7; default: return 6; }
        }
        if (type == BRICK) {
            switch (hp) { case 3: return 18; case 2: return 19; default: return 21; }
        }
        return -1;
    }
    public int typeAt(int x, int y) {
        if (x < 0 || y < 0 || x >= map.width || y >= map.height) return METAL;
        return cellType[y * map.width + x];
    }
    /** Blocks tank driving (hedgehog yes, bonus/slabs no). */
    public boolean blocksTank(int x, int y) {
        int t = typeAt(x, y);
        return t == STONE || t == BRICK || t == METAL || t == HEDGEHOG || t == HATCH;
    }
    /** Blocks bullets / sight (hedgehog NO — bullets fly through, Maks's rule). */
    public boolean blocksBullet(int x, int y) {
        int t = typeAt(x, y);
        return t == STONE || t == BRICK || t == METAL || t == HATCH;
    }
    private boolean turretCell(int x, int y) {
        for (Turret t : turrets) if (t.alive && (int) t.x == x && (int) t.y == y) return true;
        return false;
    }
    public boolean circleFree(float x, float y, float r, Tank self) {
        int x0 = (int) Math.floor(x - r), x1 = (int) Math.floor(x + r);
        int y0 = (int) Math.floor(y - r), y1 = (int) Math.floor(y + r);
        for (int cy = y0; cy <= y1; cy++) for (int cx = x0; cx <= x1; cx++) {
            if (!blocksTank(cx, cy) && !turretCell(cx, cy)) continue;
            float nx = Math.max(cx, Math.min(x, cx + 1)), ny = Math.max(cy, Math.min(y, cy + 1));
            if ((x - nx) * (x - nx) + (y - ny) * (y - ny) < r * r) return false;
        }
        for (Tank t : enemies) {
            if (t == self || !t.alive) continue;
            if (tankBlocks(x, y, self, t)) return false;
        }
        if (self != player && player.alive && tankBlocks(x, y, self, player)) return false;
        return x > r && y > r && x < map.width - r && y < map.height - r;
    }
    /** Tank-vs-tank block. If tanks already overlap closer than 0.72
     *  (point-blank nose-to-nose), a move that increases the distance
     *  is always allowed — otherwise the player is trapped forever. */
    private boolean tankBlocks(float x, float y, Tank self, Tank other) {
        float nd = dist2(x, y, other.x, other.y);
        if (nd >= 0.72f * 0.72f) return false;
        if (self == null) return true;
        float cd = dist2(self.x, self.y, other.x, other.y);
        return nd <= cd + 1e-6f; // only moves away from the overlap pass
    }
    static float dist2(float x1, float y1, float x2, float y2) {
        float dx = x1 - x2, dy = y1 - y2; return dx * dx + dy * dy;
    }
    public boolean los(float x1, float y1, float x2, float y2) {
        float d = (float) Math.hypot(x2 - x1, y2 - y1);
        int steps = Math.max(1, (int) (d * 8));
        for (int i = 1; i < steps; i++) {
            float t = i / (float) steps;
            if (blocksBullet((int) (x1 + (x2 - x1) * t), (int) (y1 + (y2 - y1) * t))) return false;
        }
        return true;
    }
    static float normAngle(float a) {
        while (a > 180) a -= 360; while (a <= -180) a += 360; return a;
    }
    static float turnToward(float cur, float target, float maxStep) {
        float d = normAngle(target - cur);
        if (Math.abs(d) <= maxStep) return target;
        return cur + Math.signum(d) * maxStep;
    }

    /** Tile driving exactly like Tankzors, same for player and enemies:
     *  tank runs along editor cell-centre lanes, a direction change is
     *  taken only at a cell centre, hull rotates in place 10 deg per
     *  60 Hz frame (no rolling while turning), then drives straight. */
    /** Signed turn delta with old Tank direction tables: shortest way,
     *  180-degree turn goes clockwise only from facing down, else counter. */
    public static float turnDelta(float cur, int target) {
        float d = normAngle(target - cur);
        if (Math.abs(Math.abs(d) - 180f) < 0.5f)
            return ((Math.round(cur) % 360) + 360) % 360 == 180 ? 180f : -180f;
        return d;
    }
    /** Old Tank.updateRotation(): integer degrees per logic frame,
     *  10 deg/frame (player scaled by turn setting, clamped 0.3..3 like
     *  old Settings.tankTurnSpeed; enemies always 1), rotAcc carries the
     *  fraction. A started turn cannot be interrupted by new input. */
    private void rotateStep(Tank t, float dt) {
        float mult = t.player ? Math.max(0.3f, Math.min(3f, Float.isNaN(turnMul) ? 1f : turnMul)) : 1f;
        t.rotAcc += TURN_DEG_PER_FRAME * mult * (dt * 60f);
        int step = Math.min((int) Math.abs(t.turnRemaining), (int) t.rotAcc);
        t.rotAcc -= step;
        float signed = Math.signum(t.turnRemaining) * step;
        t.angle = ((t.angle + signed) % 360 + 360) % 360;
        t.turnRemaining -= signed;
        if (t.turnRemaining == 0) { t.angle = t.turningTo; t.turningTo = -1; t.rotAcc = 0; }
        t.turretAngle = t.angle;
    }
    private void startTurn(Tank t, int dir, float dt) {
        t.turningTo = dir;
        t.turnRemaining = turnDelta(t.angle, dir);
        if (t.turnRemaining == 0) { t.turningTo = -1; return; }
        rotateStep(t, dt);
    }

    /** Tankzors rule (Maks): a tank NEVER stands between tiles. When the
     *  joystick is released (or an enemy stops / wants to face in place)
     *  mid-tile, it rolls on to the centre of the next tile in its lane
     *  and only there stops. If that centre is unreachable (wall/tank
     *  ahead), it rolls back to the centre behind it instead.
     *  Returns true while still settling (not yet at a centre). */
    private boolean settleToCentre(Tank t, float dt, float speed) {
        int cur = ((Math.round(t.angle / 90f) % 4) + 4) % 4 * 90;
        if (t.laneDir < 0) t.laneDir = cur;
        boolean vert = t.laneDir == 0 || t.laneDir == 180;
        // perpendicular coordinate locked to the lane centre
        if (vert) {
            float laneX = (float) Math.floor(t.x) + 0.5f;
            if (Math.abs(t.x - laneX) > 0.001f && circleFree(laneX, t.y, 0.36f, t)) t.x = laneX;
        } else {
            float laneY = (float) Math.floor(t.y) + 0.5f;
            if (Math.abs(t.y - laneY) > 0.001f && circleFree(t.x, laneY, 0.36f, t)) t.y = laneY;
        }
        float along = vert ? t.y : t.x;
        float centre = nextCentre(along, t.laneDir);
        float dist = Math.abs(centre - along);
        if (dist < 0.001f) { // exactly at a tile centre: stopped properly
            if (vert) t.y = centre; else t.x = centre;
            return false;
        }
        float stepLen = Math.max(speed, t.player ? PLAYER_SPEED : ENEMY_SPEED) * dt;
        float move = Math.min(stepLen, dist);
        int fwd = t.laneDir;
        float dx = fwd == 90 ? move : fwd == 270 ? -move : 0;
        float dy = fwd == 180 ? move : fwd == 0 ? -move : 0;
        if (circleFree(t.x + dx, t.y + dy, 0.36f, t)) {
            layTrack(t, fwd);
            t.x += dx; t.y += dy;
            if (move >= dist - 0.0001f) { if (vert) t.y = centre; else t.x = centre; return false; }
            return true;
        }
        // centre ahead unreachable (wall/tank): roll back to centre behind
        float back = centre + ((fwd == 90 || fwd == 180) ? -1f : 1f);
        float backDist = Math.abs(along - back);
        if (backDist < 0.001f) { if (vert) t.y = back; else t.x = back; return false; }
        float bmove = Math.min(stepLen, backDist);
        float bx = fwd == 90 ? -bmove : fwd == 270 ? bmove : 0;
        float by = fwd == 180 ? -bmove : fwd == 0 ? bmove : 0;
        if (circleFree(t.x + bx, t.y + by, 0.36f, t)) {
            t.x += bx; t.y += by;
            if (bmove >= backDist - 0.0001f) { if (vert) t.y = back; else t.x = back; return false; }
        }
        return true; // boxed in both ways: keep trying, never snap through
    }
    private boolean atTileCentre(Tank t) {
        float fx = Math.abs(t.x - (float) Math.floor(t.x) - 0.5f);
        float fy = Math.abs(t.y - (float) Math.floor(t.y) - 0.5f);
        return fx < 0.001f && fy < 0.001f;
    }

    public void drive(Tank t, int dir, float dt, float speed) {
        if (!t.alive) return;
        if (t.turningTo >= 0) { rotateStep(t, dt); return; } // old: angle!=0 blocks new commands
        if (dir < 0) { settleToCentre(t, dt, speed); return; } // released: finish the tile, stop at centre
        if (speed <= 0) { // face a direction in place: settle to centre first, then turn there
            if (!atTileCentre(t)) { settleToCentre(t, dt, speed); return; }
            if (Math.abs(normAngle(dir - t.angle)) > 0.5f) startTurn(t, dir, dt);
            return;
        }
        int cur = ((Math.round(t.angle / 90f) % 4) + 4) % 4 * 90;
        if (t.laneDir < 0) t.laneDir = cur;
        if (dir != t.laneDir) {
            // finish this tile first: roll in the old lane to the next centre
            float along = (t.laneDir == 0 || t.laneDir == 180) ? t.y : t.x;
            float centre = nextCentre(along, t.laneDir);
            float dist = Math.abs(centre - along);
            float stepLen = speed * dt;
            boolean atCentre = Math.abs(along - (Math.floor(along) + 0.5f)) < 0.02f;
            // Centre ahead must be REACHABLE, not just one step rollable:
            // nose-to-nose with an enemy the next centre is occupied, and
            // a one-step check oscillated roll-forward/settle-back forever,
            // locking the controls after a point-blank shot.
            boolean vertLane = t.laneDir == 0 || t.laneDir == 180;
            float centreX = vertLane ? (float) Math.floor(t.x) + 0.5f : centre;
            float centreY = vertLane ? centre : (float) Math.floor(t.y) + 0.5f;
            boolean centreFree = circleFree(centreX, centreY, 0.36f, t);
            if (!atCentre && dist > stepLen + 0.001f && centreFree && canRoll(t, t.laneDir, stepLen)) {
                dir = t.laneDir;
            } else if (!atCentre && dist > stepLen + 0.001f) {
                // centre ahead unreachable: settle back to a centre first,
                // never turn between tiles
                settleToCentre(t, dt, speed);
                return;
            } else {
                // snap exactly to the tile centre before turning there
                float snap = (float) Math.floor(along) + 0.5f;
                if (Math.abs(along - snap) >= Math.abs(along - centre)) snap = centre;
                if (t.laneDir == 0 || t.laneDir == 180) t.y = snap; else t.x = snap;
                t.lastLaneDir = t.laneDir;
                t.laneDir = dir;
            }
        }
        // rotate in place until hull is exactly on the cardinal, like old
        // Tank.step(): movement only when !rotate.
        if (Math.abs(normAngle(dir - t.angle)) > 0.5f) {
            startTurn(t, dir, dt);
            return;
        }
        t.angle = dir; t.turretAngle = dir;
        float stepLen = speed * dt;
        // perpendicular coordinate locked to the lane centre (tile line)
        if (dir == 90 || dir == 270) {
            float laneY = (float) Math.floor(t.y) + 0.5f;
            if (circleFree(t.x, laneY, 0.36f, t)) t.y = laneY;
        } else {
            float laneX = (float) Math.floor(t.x) + 0.5f;
            if (circleFree(laneX, t.y, 0.36f, t)) t.x = laneX;
        }
        // never roll past a tile centre into a blocked next tile: stop
        // exactly at that centre (tank stands on one tile, not between)
        {
            boolean vert = dir == 0 || dir == 180;
            float along = vert ? t.y : t.x;
            int sign = (dir == 90 || dir == 180) ? 1 : -1;
            float cellCentre = (float) Math.floor(along) + 0.5f;
            int beyondAlong = (int) Math.floor(along) + sign;
            int perpCell = (int) Math.floor(vert ? t.x : t.y);
            int bx = vert ? perpCell : beyondAlong;
            int by = vert ? beyondAlong : perpCell;
            boolean tankAhead = false;
            for (Tank o : enemies)
                if (o != t && o.alive && (int) Math.floor(o.x) == bx && (int) Math.floor(o.y) == by) tankAhead = true;
            if (t != player && player.alive
                    && (int) Math.floor(player.x) == bx && (int) Math.floor(player.y) == by) tankAhead = true;
            if (blocksTank(bx, by) || turretCell(bx, by) || tankAhead) {
                // next tile blocked: roll at most to this tile's centre
                float toCentre = sign > 0 ? cellCentre - along : along - cellCentre;
                stepLen = Math.min(stepLen, Math.max(0f, toCentre));
            }
        }
        float dx = dir == 90 ? stepLen : dir == 270 ? -stepLen : 0;
        float dy = dir == 180 ? stepLen : dir == 0 ? -stepLen : 0;
        if (stepLen > 0 && circleFree(t.x + dx, t.y + dy, 0.36f, t)) {
            layTrack(t, dir); // old: createTrack() at centre, then updateMove()
            t.x += dx; t.y += dy;
            // land exactly on the centre when the step reaches it
            boolean vert = dir == 0 || dir == 180;
            float along = vert ? t.y : t.x;
            float c = (float) Math.floor(along) + 0.5f;
            if (Math.abs(along - c) < 0.001f) { if (vert) t.y = c; else t.x = c; }
        }
    }
    private float nextCentre(float along, int laneDir) {
        float c = (float) Math.floor(along) + 0.5f;
        boolean forward = laneDir == 90 || laneDir == 180;
        if (forward && along > c + 0.001f) c += 1f;
        if (!forward && along < c - 0.001f) c -= 1f;
        return c;
    }
    private boolean canRoll(Tank t, int laneDir, float stepLen) {
        float dx = laneDir == 90 ? stepLen : laneDir == 270 ? -stepLen : 0;
        float dy = laneDir == 180 ? stepLen : laneDir == 0 ? -stepLen : 0;
        return circleFree(t.x + dx, t.y + dy, 0.36f, t);
    }
    /** Old createTrack(): called from step() only when isOnBlock(), i.e.
     *  once per cell centre while driving; stamp 1 cell at the centre,
     *  frame by heading/previous heading. */
    private void layTrack(Tank t, int dir) {
        float cx = (float) Math.floor(t.x) + 0.5f, cy = (float) Math.floor(t.y) + 0.5f;
        if (Math.hypot(cx - t.trackX, cy - t.trackY) < 0.95f && dir == t.lastLaneDir) return; // corner stamp may share centre
        if (Math.hypot(t.x - cx, t.y - cy) > 0.12f) return; // not at centre yet
        t.trackX = cx; t.trackY = cy;
        Track tr = new Track();
        tr.x = cx; tr.y = cy;
        tr.frame = trackFrame(dir, t.lastLaneDir);
        if (t.lastLaneDir != dir) t.lastLaneDir = dir;
        tracks.add(tr);
        if (tracks.size() > 4000) tracks.remove(0);
    }
    /** Frame in old tracks.png (20 frames): horiz 0, vert 4, corners
     *  8/11/14/17 — same mapping as old Tank.createTrack(). */
    public static int trackFrame(int dir, int lastDir) {
        switch (dir) {
            case 180: return lastDir == 270 ? 14 : lastDir == 90 ? 17 : 4;
            case 90:  return lastDir == 0 ? 14 : lastDir == 180 ? 11 : 0;
            case 0:   return lastDir == 270 ? 11 : lastDir == 90 ? 8 : 4;
            default:  return lastDir == 0 ? 17 : lastDir == 180 ? 8 : 0; // 270
        }
    }

    public void shoot(Tank t) {
        if (!t.alive || t.cooldown > 0) return;
        int dir = ((Math.round(t.angle / 90f) % 4) + 4) % 4 * 90;
        if (Math.abs(normAngle(dir - t.angle)) > 0.5f) return; // still rotating
        t.cooldown = t.player && t.boost > 0 ? 0.5f : BULLET_INTERVAL;
        spawnBullet(t.x, t.y, dir, t.player);
        events.add(t.player ? "shoot" : "eshoot");
    }
    private void spawnBullet(float x, float y, float angle, boolean fromPlayer) {
        double rad = Math.toRadians(angle);
        Bullet b = new Bullet();
        // shell leaves from the muzzle tip, ahead of the hull, never behind
        b.angle = angle;
        b.x = x + (float) Math.sin(rad) * 0.68f;
        b.y = y - (float) Math.cos(rad) * 0.68f;
        float sp = BULLET_SPEED * (fromPlayer ? bulletMul : 1f);
        b.vx = (float) Math.sin(rad) * sp; b.vy = (float) -Math.cos(rad) * sp;
        b.fromPlayer = fromPlayer;
        bullets.add(b);
        Flash f = new Flash(); // old expl_small flash at the muzzle tip
        f.x = b.x; f.y = b.y; f.angle = angle;
        flashes.add(f);
    }

    /** Frame in old bullets.png for BulletLight, exactly old Bullet.draw():
     *  down->0, left->1, up->2, right->3 (no sprite rotation). */
    public static int bulletFrame(float angle) {
        int dir = ((Math.round(angle / 90f) % 4) + 4) % 4 * 90;
        switch (dir) { case 180: return 0; case 270: return 1; case 0: return 2; default: return 3; }
    }


    private void damageCell(int cx, int cy, float bx, float by) {
        int i = cy * map.width + cx;
        int t = cellType[i];
        if (t == STONE || t == BRICK) {
            cellHp[i]--;
            events.add("hitwall");
            // old SmallExplosion exactly where the shell struck the object
            explosions.add(new Expl(bx, by, IMPACT_EXPL_SCALE, false));
            if (cellHp[i] <= 0) {
                cellType[i] = EMPTY; // clean ground underneath, no debris
                events.add("walldown");
                explosions.add(new Expl(cx + 0.5f, cy + 0.5f, 1.0f, false));
                explosions.add(new Expl(cx + 0.5f, cy + 0.5f, 0.8f, true));
            }
        } else if (t == METAL || t == HATCH) {
            events.add("hitmetal"); // concrete/hatch: indestructible
            explosions.add(new Expl(bx, by, IMPACT_EXPL_SCALE, false));
        }
    }

    private void hurtTank(Tank t, float dmg, float bx, float by) {
        if (!t.alive || t.invuln > 0) return;
        t.hp -= dmg;
        events.add("hit");
        explosions.add(new Expl(bx, by, IMPACT_EXPL_SCALE, false));
        if (t.hp <= 0) {
            t.alive = false;
            explosions.add(new Expl(t.x, t.y, 1.4f, false));
            explosions.add(new Expl(t.x, t.y, 1.0f, true));
            events.add("explosion");
            if (t.player) {
                lives--;
                if (lives > 0) {
                    t.alive = true; t.hp = t.maxHp;
                    t.x = map.spawnX; t.y = map.spawnY; t.angle = map.spawnAngle;
                    t.invuln = 2.5f;
                    events.add("respawn");
                } else lost = true;
            }
        }
    }

    private List<int[]> bfs(int sx, int sy, int tx, int ty) {
        int w = map.width, h = map.height;
        int[] prev = new int[w * h];
        java.util.Arrays.fill(prev, -2);
        ArrayDeque<Integer> q = new ArrayDeque<Integer>();
        int s = sy * w + sx, goal = ty * w + tx;
        prev[s] = -1; q.add(s);
        int[][] dirs = {{0,-1},{1,0},{0,1},{-1,0}};
        while (!q.isEmpty()) {
            int cur = q.poll();
            if (cur == goal) break;
            int cx = cur % w, cy = cur / w;
            for (int[] d : dirs) {
                int nx = cx + d[0], ny = cy + d[1];
                if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
                int ni = ny * w + nx;
                if (prev[ni] != -2) continue;
                if (blocksTank(nx, ny) && ni != goal) continue;
                prev[ni] = cur; q.add(ni);
            }
        }
        if (prev[goal] == -2) return null;
        List<int[]> path = new ArrayList<int[]>();
        for (int cur = goal; cur != -1; cur = prev[cur]) path.add(0, new int[]{cur % w, cur / w});
        return path;
    }

    private void updateEnemy(Tank e, float dt) {
        if (!e.alive) return;
        if (!player.alive) { drive(e, -1, dt, ENEMY_SPEED); return; } // settle to tile centre
        e.aiTimer -= dt;
        float d = (float) Math.hypot(player.x - e.x, player.y - e.y);
        boolean see = d < 9 && los(e.x, e.y, player.x, player.y);
        if (see) {
            float want = (float) Math.toDegrees(Math.atan2(player.x - e.x, -(player.y - e.y)));
            int dir = ((Math.round(want / 90f) % 4) + 4) % 4 * 90;
            // shoot only when roughly facing the player along a row/column
            boolean aligned = Math.abs(player.x - e.x) < 0.45f || Math.abs(player.y - e.y) < 0.45f;
            if (aligned && Math.abs(normAngle(dir - e.angle)) < 12f) shoot(e);
            if (d > 2.2f) drive(e, dir, dt, ENEMY_SPEED);
            else drive(e, dir, dt, 0f); // face player, same tile rules
            e.turretAngle = e.angle;
            return;
        }
        if (e.aiTimer <= 0) {
            e.aiTimer = 0.6f;
            e.path = bfs((int) e.x, (int) e.y, (int) player.x, (int) player.y);
        }
        if (e.path != null && e.path.size() > 1) {
            int[] next = e.path.get(1);
            float tx = next[0] + 0.5f, ty = next[1] + 0.5f;
            if (Math.hypot(tx - e.x, ty - e.y) < 0.12f) e.path.remove(0);
            else {
                int dir;
                if (Math.abs(tx - e.x) > Math.abs(ty - e.y)) dir = tx > e.x ? 90 : 270;
                else dir = ty > e.y ? 180 : 0;
                drive(e, dir, dt, ENEMY_SPEED);
            }
        } else {
            drive(e, -1, dt, ENEMY_SPEED); // no path: stop exactly at tile centre
        }
        // stuck watchdog: nudge to cell centre
        e.stuckTimer += dt;
        if (e.stuckTimer > 1.2f) {
            if (Math.hypot(e.x - e.lastX, e.y - e.lastY) < 0.05f) {
                e.x = (int) e.x + 0.5f; e.y = (int) e.y + 0.5f; e.aiTimer = 0;
            }
            e.lastX = e.x; e.lastY = e.y; e.stuckTimer = 0;
        }
    }

    /** Turret fires ONLY straight along tiles: player must be on the same
     *  row or column of cells, within 7 cells, clear line. The top turns
     *  only to the 4 cardinal directions — never diagonal aim or shots. */
    private void updateTurret(Turret t, float dt) {
        if (!t.alive || !player.alive) return;
        int tcx = (int) Math.floor(t.x), tcy = (int) Math.floor(t.y);
        int pcx = (int) Math.floor(player.x), pcy = (int) Math.floor(player.y);
        int dir = -1;
        if (pcx == tcx && pcy != tcy) dir = pcy > tcy ? 180 : 0;
        else if (pcy == tcy && pcx != tcx) dir = pcx > tcx ? 90 : 270;
        int cellDist = Math.abs(pcx - tcx) + Math.abs(pcy - tcy);
        boolean canFire = dir >= 0 && cellDist <= 7 && los(t.x, t.y, player.x, player.y);
        if (canFire) {
            t.angle = turnToward(t.angle, dir, 140f * dt);
            if (Math.abs(normAngle(dir - t.angle)) < 0.5f && t.cooldown <= 0) {
                t.angle = dir;
                t.cooldown = 1.0f; // old weapon-1 interval
                spawnBullet(t.x, t.y, dir, false);
                events.add("eshoot");
            }
        } else {
            // idle scan between cardinal directions only
            int cur = ((Math.round(t.angle / 90f) % 4) + 4) % 4 * 90;
            if (Math.abs(normAngle(cur - t.angle)) < 0.5f) {
                t.scanTimer -= dt;
                if (t.scanTimer <= 0) { t.scanTimer = 2.5f; t.scanDir = (cur + 90) % 360; }
            }
            t.angle = turnToward(t.angle, t.scanDir, 60f * dt);
        }
    }

    /** One fixed logic step. dir: player direction or -1, fire: player shooting. */
    public void step(float dt, int dir, boolean fire) {
        if (won || lost) return;
        time += dt;
        player.prevX = player.x; player.prevY = player.y; player.prevAngle = player.angle;
        for (Tank e : enemies) { e.prevX = e.x; e.prevY = e.y; e.prevAngle = e.angle; }
        player.cooldown -= dt; player.invuln -= dt; player.boost -= dt;
        drive(player, dir, dt, PLAYER_SPEED * speedMul * (player.boost > 0 ? 1.35f : 1f));
        if (fire) shoot(player);
        // bonus pickup
        int pcx = (int) player.x, pcy = (int) player.y;
        if (typeAt(pcx, pcy) == BONUS) {
            cellType[pcy * map.width + pcx] = EMPTY;
            player.boost = 10f; player.hp = Math.min(player.maxHp, player.hp + 2);
            events.add("bonus");
        }
        for (Tank e : enemies) { e.cooldown -= dt; updateEnemy(e, dt); }
        for (Turret t : turrets) { t.cooldown -= dt; updateTurret(t, dt); }
        // bullets with substeps so fast shells cannot tunnel through
        // objects or through each other
        for (int s = 0; s < 6; s++) {
            for (Bullet b : bullets) {
                if (!b.alive) continue;
                b.x += b.vx * dt / 6; b.y += b.vy * dt / 6;
                int cx = (int) Math.floor(b.x), cy = (int) Math.floor(b.y);
                if (cx < 0 || cy < 0 || cx >= map.width || cy >= map.height) { b.alive = false; continue; }
                // hedgehog is not blocksBullet: shell flies through, no
                // damage and no explosion on it (Maks's rule)
                if (blocksBullet(cx, cy)) { damageCell(cx, cy, b.x, b.y); b.alive = false; continue; }
                if (b.fromPlayer) {
                    for (Turret t : turrets)
                        if (t.alive && dist2(b.x, b.y, t.x, t.y) < 0.42f * 0.42f) {
                            t.hp -= 1; b.alive = false; events.add("hit");
                            explosions.add(new Expl(b.x, b.y, IMPACT_EXPL_SCALE, false));
                            if (t.hp <= 0) { t.alive = false; explosions.add(new Expl(t.x, t.y, 1.3f, false)); explosions.add(new Expl(t.x, t.y, 0.9f, true)); events.add("explosion"); }
                            break;
                        }
                    if (!b.alive) continue;
                    for (Tank e : enemies)
                        if (e.alive && dist2(b.x, b.y, e.x, e.y) < 0.42f * 0.42f) {
                            hurtTank(e, 1, b.x, b.y); b.alive = false; break;
                        }
                } else if (player.alive && dist2(b.x, b.y, player.x, player.y) < 0.42f * 0.42f) {
                    hurtTank(player, 1, b.x, b.y); b.alive = false;
                }
            }
            // shells crash into each other, like old Bullet.act(): only
            // opposing fractions (ally vs enemy), both are destroyed and
            // a SmallExplosion goes off where they met
            for (int i = 0; i < bullets.size(); i++) {
                Bullet a = bullets.get(i);
                if (!a.alive) continue;
                for (int j = i + 1; j < bullets.size(); j++) {
                    Bullet c = bullets.get(j);
                    if (!c.alive || c.fromPlayer == a.fromPlayer) continue;
                    if (dist2(a.x, a.y, c.x, c.y) < 0.30f * 0.30f) {
                        a.alive = false; c.alive = false;
                        float mx = (a.x + c.x) / 2, my = (a.y + c.y) / 2;
                        explosions.add(new Expl(mx, my, IMPACT_EXPL_SCALE, false));
                        events.add("bulletclash");
                        break;
                    }
                }
            }
        }
        for (int i = bullets.size() - 1; i >= 0; i--) if (!bullets.get(i).alive) bullets.remove(i);
        for (int i = explosions.size() - 1; i >= 0; i--) {
            Expl e = explosions.get(i);
            e.time += dt;
            if (e.time > (e.smoke ? 2.0f : IMPACT_EXPL_TIME)) explosions.remove(i); // 28 frames old sheet
        }
        for (int i = particles.size() - 1; i >= 0; i--) {
            Particle p = particles.get(i);
            p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt;
            if (p.life <= 0) particles.remove(i);
        }
        for (int i = flashes.size() - 1; i >= 0; i--) {
            flashes.get(i).time += dt;
            if (flashes.get(i).time > 0.16f) flashes.remove(i);
        }
        for (int i = tracks.size() - 1; i >= 0; i--) {
            tracks.get(i).life -= dt;
            if (tracks.get(i).life <= 0) tracks.remove(i);
        }
        boolean anyEnemy = false;
        for (Tank e : enemies) if (e.alive) anyEnemy = true;
        for (Turret t : turrets) if (t.alive) anyEnemy = true;
        if (!anyEnemy && (!enemies.isEmpty() || !turrets.isEmpty())) won = true;
    }

    public int enemiesLeft() {
        int n = 0;
        for (Tank e : enemies) if (e.alive) n++;
        for (Turret t : turrets) if (t.alive) n++;
        return n;
    }
}
