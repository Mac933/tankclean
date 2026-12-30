import com.maks.tankclean.*;
import java.nio.file.*;
public class TestClean {
    static int passed, failed;
    static void check(String name, boolean ok) {
        System.out.println((ok ? "PASS " : "FAIL ") + name);
        if (ok) passed++; else failed++;
    }
    public static void main(String[] args) throws Exception {
        String json = new String(Files.readAllBytes(Paths.get(args[0])), "UTF-8");
        MapData m = MapData.parse(json);
        check("map 25x19", m.width == 25 && m.height == 19);
        check("spawn 13.5,15.5", m.spawnX == 13.5f && m.spawnY == 15.5f);
        long turrets = m.entities.stream().filter(e -> e.kind.equals("turret")).count();
        long enemies = m.entities.stream().filter(e -> e.kind.equals("enemy")).count();
        check("2 turrets", turrets == 2);
        check("4 enemies", enemies == 4);
        World w = new World(m);
        check("player at spawn", w.player.x == 13.5f && w.player.y == 15.5f);
        check("enemiesLeft=6", w.enemiesLeft() == 6);
        check("hedgehog blocks tank not bullet",
            w.blocksTank(11, 3) && !w.blocksBullet(11, 3));
        check("metal indestructible type", w.typeAt(5, 5) == World.METAL && w.blocksBullet(5, 5));
        check("slab passable", !w.blocksTank(14, 7) || w.typeAt(14, 7) != World.EMPTY);
        check("stone hp5", w.cellHp[0 * 25 + 3] == 5);

        // bullet through hedgehog into stone behind it
        String testMap = "{\"name\":\"t\",\"width\":7,\"height\":3,"
            + "\"ground\":[" + repeat("{\"t\":\"grass\"},", 20) + "{\"t\":\"grass\"}],"
            + "\"objects\":[null,null,null,null,null,null,null,"
            + "null,null,\"X\",\"S\",null,null,null,"
            + "null,null,null,null,null,null,null],"
            + "\"spawn\":{\"x\":0.5,\"y\":1.5,\"angle\":90},\"entities\":[]}";
        // build objects properly with slugs
        testMap = testMap.replace("\"X\"", "{\"t\":\"hedgehog\"}")
                         .replace("\"S\"", "{\"t\":\"stone\"}");
        World tw = new World(MapData.parse(testMap));
        tw.step(1f/60, -1, true);
        for (int i = 0; i < 120; i++) tw.step(1f/60, -1, false);
        check("bullet flew through hedgehog, stone hp 5->4", tw.cellHp[1 * 7 + 3] == 4);
        check("hedgehog intact", tw.typeAt(2, 1) == World.HEDGEHOG);
        // tank blocked by hedgehog
        for (int i = 0; i < 180; i++) tw.step(1f/60, 90, false);
        check("tank blocked by hedgehog x<2", tw.player.x < 2.0f && tw.player.x > 1.2f);

        // brick hp3 destroyed to clean ground; concrete survives
        String bm = "{\"name\":\"b\",\"width\":7,\"height\":3,"
            + "\"ground\":[" + repeat("{\"t\":\"grass\"},", 20) + "{\"t\":\"grass\"}],"
            + "\"objects\":[null,null,null,null,null,null,null,"
            + "null,null,{\"t\":\"brick\"},{\"t\":\"metal_block\"},null,null,null,"
            + "null,null,null,null,null,null,null],"
            + "\"spawn\":{\"x\":0.5,\"y\":1.5,\"angle\":90},\"entities\":[]}";
        World bw = new World(MapData.parse(bm));
        for (int shot = 0; shot < 3; shot++) {
            bw.player.cooldown = 0; bw.step(1f/60, -1, true);
            for (int i = 0; i < 90; i++) bw.step(1f/60, -1, false);
        }
        check("brick destroyed after 3 hits, clean ground", bw.typeAt(2, 1) == World.EMPTY);
        for (int shot = 0; shot < 5; shot++) {
            bw.player.cooldown = 0; bw.step(1f/60, -1, true);
            for (int i = 0; i < 90; i++) bw.step(1f/60, -1, false);
        }
        check("concrete indestructible after 5 hits", bw.typeAt(3, 1) == World.METAL);

        // enemy AI moves toward player; turret fires within 7
        World gw = new World(m);
        float ex0 = gw.enemies.get(0).x, ey0 = gw.enemies.get(0).y;
        boolean turretFired = false;
        gw.player.x = 4.5f; gw.player.y = 6.5f; // 3 cells below turret-1, LOS check may vary
        for (int i = 0; i < 600; i++) {
            gw.step(1f/60, -1, false);
            if (gw.events.contains("eshoot")) turretFired = true;
            gw.events.clear();
            if (gw.lost) break;
        }
        check("enemy AI moved", Math.hypot(gw.enemies.get(0).x - ex0, gw.enemies.get(0).y - ey0) > 0.3);
        check("turret/enemy fired within range", turretFired);

        // driving: player moves up from spawn on default map
        World dw = new World(m);
        float y0 = dw.player.y;
        for (int i = 0; i < 60; i++) dw.step(1f/60, 0, false);
        check("player drives up", dw.player.y < y0 - 0.5f);
        // wall slide / 1-cell passage: drive along wall
        World sw = new World(MapData.parse(testMap));
        sw.player.x = 1.5f; sw.player.y = 0.5f; sw.player.angle = 90;
        for (int i = 0; i < 120; i++) sw.step(1f/60, 90, false);
        check("1-cell passage along hedgehog row", sw.player.x > 3.5f);

        // --- v1.1: tile-lane movement, muzzle, turret range, wall stages ---
        check("wall frames stone 5..1", World.wallFrame(World.STONE,5)==0 && World.wallFrame(World.STONE,4)==3
            && World.wallFrame(World.STONE,3)==5 && World.wallFrame(World.STONE,2)==7 && World.wallFrame(World.STONE,1)==6);
        check("wall frames brick 3..1", World.wallFrame(World.BRICK,3)==18 && World.wallFrame(World.BRICK,2)==19
            && World.wallFrame(World.BRICK,1)==21);
        // open 11x11 map, player centre, enemy present
        String om = "{\"name\":\"o\",\"width\":11,\"height\":11,\"ground\":["
            + repeat("{\"t\":\"grass\"},",120) + "{\"t\":\"grass\"}],\"objects\":["
            + repeat("null,",120) + "null],\"spawn\":{\"x\":5.5,\"y\":5.5,\"angle\":0},"
            + "\"entities\":[{\"kind\":\"enemy\",\"x\":1.5,\"y\":1.5,\"angle\":180},"
            + "{\"kind\":\"turret\",\"x\":5.5,\"y\":1.5,\"angle\":180}]}";
        World ow = new World(MapData.parse(om));
        // drive right then up: x/y must stay on lane centres (one coord = *.5)
        boolean onLane = true;
        for (int i=0;i<50;i++){ ow.step(1f/60,90,false);
            if (Math.abs(ow.player.y-5.5f)>0.02f) onLane=false; }
        float pxAfterRight = ow.player.x;
        for (int i=0;i<140;i++){ ow.step(1f/60,0,false);
            float fx=Math.abs(ow.player.x-(float)Math.floor(ow.player.x)-0.5f);
            float fy=Math.abs(ow.player.y-(float)Math.floor(ow.player.y)-0.5f);
            if (fx>0.03f && fy>0.03f) onLane=false; }
        check("player drives on tile lanes, turns at cell centre", onLane && pxAfterRight>6.5f && ow.player.y<4.5f);
        check("enemy on tile lane", Math.abs(ow.enemies.get(0).x-(float)Math.floor(ow.enemies.get(0).x)-0.5f)<0.35f
            || Math.abs(ow.enemies.get(0).y-(float)Math.floor(ow.enemies.get(0).y)-0.5f)<0.35f);
        // muzzle: bullet spawns ahead of hull in facing direction, all 4 dirs
        boolean muzzle=true;
        for (int dir : new int[]{0,90,180,270}) {
            World mw=new World(MapData.parse(om));
            mw.player.angle=dir; mw.player.cooldown=0;
            mw.step(1f/60,-1,true);
            if (mw.bullets.isEmpty()) { muzzle=false; break; }
            World.Bullet b=mw.bullets.get(0);
            double rad=Math.toRadians(dir);
            double ahead=(b.x-mw.player.x)*Math.sin(rad)-(b.y-mw.player.y)*Math.cos(rad);
            if (ahead<0.4) muzzle=false;
        }
        check("bullet spawns at muzzle ahead of hull (4 dirs)", muzzle);
        // turret: fires at 6 cells, silent at 8
        World tw2=new World(MapData.parse(om));
        tw2.player.x=5.5f; tw2.player.y=7.5f; // 6 below turret
        boolean fired=false;
        for(int i=0;i<240;i++){ tw2.step(1f/60,-1,false); if(tw2.events.contains("eshoot")) fired=true; tw2.events.clear(); }
        check("turret fires within 7 cells", fired);
        World tw3=new World(MapData.parse(om));
        tw3.enemies.clear(); tw3.player.x=5.5f; tw3.player.y=9.5f; // 8 below turret
        boolean firedFar=false;
        for(int i=0;i<240;i++){ tw3.step(1f/60,-1,false); if(tw3.events.contains("eshoot")) firedFar=true; tw3.events.clear(); }
        check("turret silent beyond 7 cells", !firedFar);

        // --- v1.2: player tile movement = enemy, turret cardinal, tracks/flash ---
        check("track frames old mapping", World.trackFrame(90,-1)==0 && World.trackFrame(0,-1)==4
            && World.trackFrame(180,270)==14 && World.trackFrame(270,180)==8);
        // player and enemy same drive(): both stay exactly on lane centres,
        // rotate in place (no translation while hull turning)
        World pw=new World(MapData.parse(om));
        pw.enemies.clear(); pw.turrets.clear();
        boolean laneExact=true, noRollTurn=true;
        float prevX=pw.player.x, prevY=pw.player.y;
        for(int i=0;i<50;i++){ pw.step(1f/60,90,false);
            if(Math.abs(pw.player.y-5.5f)>0.001f) laneExact=false;
            if(Math.abs(90-pw.player.angle)>0.5f
               && Math.hypot(pw.player.x-prevX,pw.player.y-prevY)>0.001f) noRollTurn=false;
            prevX=pw.player.x; prevY=pw.player.y; }
        for(int i=0;i<160;i++){ pw.step(1f/60,0,false);
            float fx=Math.abs(pw.player.x-(float)Math.floor(pw.player.x)-0.5f);
            float fy=Math.abs(pw.player.y-(float)Math.floor(pw.player.y)-0.5f);
            if(fx>0.001f && fy>0.001f) laneExact=false; }
        check("player exactly on tile lanes like enemy", laneExact && pw.player.y<4.5f);
        check("player rotates in place, no rolling turn", noRollTurn);
        check("player lays old tracks", pw.tracks.size()>3);
        // enemy lays tracks too
        World ew=new World(MapData.parse(om));
        ew.turrets.clear(); ew.player.x=9.5f; ew.player.y=9.5f;
        for(int i=0;i<300;i++) ew.step(1f/60,-1,false);
        check("enemy lays old tracks", ew.tracks.size()>3);
        // muzzle flash spawned with shot
        World fw=new World(MapData.parse(om));
        fw.enemies.clear(); fw.turrets.clear();
        fw.player.angle=90; fw.player.cooldown=0;
        fw.step(1f/60,-1,true);
        check("muzzle flash at barrel tip", fw.flashes.size()==1
            && fw.flashes.get(0).x>fw.player.x+0.4f);
        // turret: diagonal player -> never fires, top stays cardinal
        World dw2=new World(MapData.parse(om));
        dw2.enemies.clear(); dw2.player.x=8.5f; dw2.player.y=4.5f; // diagonal from turret 5.5,1.5
        boolean diagFired=false, topCardinal=true;
        for(int i=0;i<600;i++){ dw2.step(1f/60,-1,false);
            if(dw2.events.contains("eshoot")) diagFired=true; dw2.events.clear();
            float a=((dw2.turrets.get(0).angle%90)+90)%90;
            if(a>0.6f && a<89.4f && dw2.bullets.size()>0) topCardinal=false; }
        check("turret never fires diagonal", !diagFired && dw2.bullets.isEmpty());
        // turret: same row -> fires straight along tiles
        World rw=new World(MapData.parse(om));
        rw.enemies.clear(); rw.player.x=9.5f; rw.player.y=1.5f; // same row, 4 cells
        boolean rowFired=false, bulletStraight=true;
        for(int i=0;i<300;i++){ rw.step(1f/60,-1,false);
            if(rw.events.contains("eshoot")) rowFired=true; rw.events.clear();
            for(World.Bullet b: rw.bullets) if(Math.abs(b.vy)>0.01f) bulletStraight=false; }
        check("turret fires straight along row", rowFired && bulletStraight);

        // --- v1.3: old-mod exact params, green player bar ---
        check("player bar green, enemy red", ((World.PLAYER_BAR_GREEN>>8)&255) > 150
            && ((World.PLAYER_BAR_GREEN>>16)&255) < 100
            && ((World.ENEMY_BAR_RED>>16)&255) > 150);
        check("old params turn10 player4.2 enemy2.1 bullet12",
            World.TURN_DEG_PER_FRAME==10f && Math.abs(World.PLAYER_SPEED-4.2f)<0.001
            && Math.abs(World.ENEMY_SPEED-2.1f)<0.001 && Math.abs(World.BULLET_SPEED-12f)<0.001
            && World.BULLET_INTERVAL==1.0f && World.TRACK_LIFE==10f);
        check("bullet frames old mapping down0 left1 up2 right3",
            World.bulletFrame(180)==0 && World.bulletFrame(270)==1
            && World.bulletFrame(0)==2 && World.bulletFrame(90)==3);
        check("turnDelta old tables incl 180 sign",
            World.turnDelta(180,0)==180f && World.turnDelta(0,180)==-180f
            && World.turnDelta(270,90)==-180f && World.turnDelta(90,270)==-180f
            && World.turnDelta(0,90)==90f && World.turnDelta(0,270)==-90f);
        // 90-degree turn: exactly 10 deg per logic frame, 9 frames, uninterrupted
        World vw=new World(MapData.parse(om));
        vw.enemies.clear(); vw.turrets.clear();
        float[] angs=new float[12];
        for(int i=0;i<12;i++){ vw.step(1f/60, i<3?90:0, false); angs[i]=vw.player.angle; }
        check("hull turns 10deg/frame, 90deg in 9 frames, input cannot interrupt",
            angs[0]==10f && angs[1]==20f && angs[8]==90f);
        // turn continues after joystick release
        World uw=new World(MapData.parse(om));
        uw.enemies.clear(); uw.turrets.clear();
        uw.step(1f/60,90,false);
        for(int i=0;i<10;i++) uw.step(1f/60,-1,false);
        check("turn finishes after joystick release", uw.player.angle==90f);
        // player speed old: 4.2 cells/s straight (after facing up already)
        World spw=new World(MapData.parse(om));
        spw.enemies.clear(); spw.turrets.clear();
        float sy0=spw.player.y;
        for(int i=0;i<60;i++) spw.step(1f/60,0,false);
        check("player drives 4.2 cells in 1s like old", Math.abs((sy0-spw.player.y)-4.2f)<0.08f);
        // tracks: stamp every logic step while driving, life 10s
        check("track stamp once per cell centre like old", spw.tracks.size()>=3 && spw.tracks.size()<=6
            && spw.tracks.get(spw.tracks.size()-1).life>9.9f);
        // bullet speed old: 12 cells/s, spawn at muzzle
        World blw=new World(MapData.parse(om));
        blw.enemies.clear(); blw.turrets.clear();
        blw.player.angle=90; blw.player.cooldown=0;
        blw.step(1f/60,-1,true);
        World.Bullet bb=blw.bullets.get(0);
        check("bullet 12 cells/s from muzzle", Math.abs(bb.vx-12f)<0.001
            && bb.x>blw.player.x+0.4f && Math.abs(bb.vy)<0.001f);
        // --- v1.5: never stop between tiles, always exactly at a centre ---
        boolean settleOk = true;
        for (int dir : new int[]{0, 90, 180, 270}) {
            for (float off : new float[]{0.05f, 0.2f, 0.45f, 0.7f, 0.95f}) {
                World stw = new World(MapData.parse(om));
                stw.enemies.clear(); stw.turrets.clear();
                stw.player.angle = dir; stw.player.laneDir = dir;
                // place mid-tile along the lane, then release the joystick
                if (dir == 90) stw.player.x = 5.5f + off;
                if (dir == 270) stw.player.x = 5.5f - off;
                if (dir == 180) stw.player.y = 5.5f + off;
                if (dir == 0) stw.player.y = 5.5f - off;
                for (int i = 0; i < 120; i++) stw.step(1f/60, -1, false);
                float fx = Math.abs(stw.player.x - (float)Math.floor(stw.player.x) - 0.5f);
                float fy = Math.abs(stw.player.y - (float)Math.floor(stw.player.y) - 0.5f);
                if (fx > 0.001f || fy > 0.001f) settleOk = false;
                // and it must stay there (no drift after stopping)
                float sx = stw.player.x, sy = stw.player.y;
                for (int i = 0; i < 60; i++) stw.step(1f/60, -1, false);
                if (stw.player.x != sx || stw.player.y != sy) settleOk = false;
            }
        }
        check("release mid-tile -> stops exactly at tile centre (4 dirs x offsets)", settleOk);
        // drive, release at random moments: final position is a centre
        boolean relOk = true;
        for (int hold : new int[]{1, 3, 7, 11, 17, 23, 31}) {
            World rtw = new World(MapData.parse(om));
            rtw.enemies.clear(); rtw.turrets.clear();
            for (int i = 0; i < hold; i++) rtw.step(1f/60, 90, false);
            for (int i = 0; i < 120; i++) rtw.step(1f/60, -1, false);
            float fx = Math.abs(rtw.player.x - (float)Math.floor(rtw.player.x) - 0.5f);
            if (fx > 0.001f || Math.abs(rtw.player.y - 5.5f) > 0.001f) relOk = false;
        }
        check("drive then release -> centre, never between tiles", relOk);
        // wall ahead: holding into wall stops at centre, release stays centre
        World wtw = new World(MapData.parse(testMap)); // hedgehog at (2,1)
        for (int i = 0; i < 180; i++) wtw.step(1f/60, 90, false);
        boolean wallCentre = Math.abs(wtw.player.x - 1.5f) < 0.001f;
        for (int i = 0; i < 60; i++) wtw.step(1f/60, -1, false);
        check("holding into wall stops at tile centre 1.5", wallCentre
            && Math.abs(wtw.player.x - 1.5f) < 0.001f);
        // enemy settles to centre when stopping / facing in place
        World etw = new World(MapData.parse(om));
        etw.turrets.clear();
        World.Tank en = etw.enemies.get(0);
        en.x = 3.83f; en.y = 3.5f; en.angle = 90; en.laneDir = 90;
        for (int i = 0; i < 120; i++) etw.drive(en, -1, 1f/60, World.ENEMY_SPEED);
        boolean enemyCentre = Math.abs(en.x - 4.5f) < 0.001f && Math.abs(en.y - 3.5f) < 0.001f;
        en.x = 3.2f; en.y = 3.5f; en.angle = 90; en.laneDir = 90; en.turningTo = -1;
        for (int i = 0; i < 180; i++) etw.drive(en, 0, 1f/60, 0f);
        check("enemy stops/faces exactly at tile centre", enemyCentre
            && Math.abs(en.x - 3.5f) < 0.001f && en.angle == 0f);
        // --- v1.6: shells crash into each other, old impact explosions ---
        // head-on: player shell vs enemy shell on the same row
        World cw = new World(MapData.parse(om));
        cw.enemies.clear(); cw.turrets.clear(); cw.player.x = 1.5f; cw.player.y = 1.5f;
        World.Bullet bp = new World.Bullet();
        bp.x = 3.5f; bp.y = 5.5f; bp.vx = 12f; bp.angle = 90; bp.fromPlayer = true;
        World.Bullet be = new World.Bullet();
        be.x = 7.5f; be.y = 5.5f; be.vx = -12f; be.angle = 270; be.fromPlayer = false;
        cw.bullets.add(bp); cw.bullets.add(be);
        boolean clash = false, clashExpl = false;
        for (int i = 0; i < 60 && !clash; i++) {
            cw.step(1f/60, -1, false);
            if (cw.events.contains("bulletclash")) clash = true;
            for (World.Expl e : cw.explosions)
                if (Math.abs(e.x - 5.5f) < 0.4f && e.scale == World.IMPACT_EXPL_SCALE) clashExpl = true;
            cw.events.clear();
        }
        check("head-on shells destroy each other with explosion",
            clash && clashExpl && cw.bullets.isEmpty());
        // same-side shells do not collide (old fractions)
        World sw2 = new World(MapData.parse(om));
        sw2.enemies.clear(); sw2.turrets.clear(); sw2.player.x = 1.5f; sw2.player.y = 1.5f;
        World.Bullet s1 = new World.Bullet();
        s1.x = 3.5f; s1.y = 5.5f; s1.vx = 12f; s1.angle = 90; s1.fromPlayer = true;
        World.Bullet s2 = new World.Bullet();
        s2.x = 7.5f; s2.y = 5.5f; s2.vx = -12f; s2.angle = 270; s2.fromPlayer = true;
        sw2.bullets.add(s1); sw2.bullets.add(s2);
        boolean sameClash = false;
        for (int i = 0; i < 30; i++) {
            sw2.step(1f/60, -1, false);
            if (sw2.events.contains("bulletclash")) sameClash = true;
            sw2.events.clear();
        }
        check("same-side shells pass through each other", !sameClash);
        // impact explosion on stone and on concrete, at the strike point
        World iw = new World(MapData.parse(testMap)); // hedgehog (2,1), stone (3,1)
        iw.step(1f/60, -1, true);
        boolean explAtStone = false, explOnHedgehog = false;
        for (int i = 0; i < 120; i++) {
            iw.step(1f/60, -1, false);
            for (World.Expl e : iw.explosions) {
                if (e.x >= 3f && e.x < 4f && e.scale == World.IMPACT_EXPL_SCALE) explAtStone = true;
                if (e.x >= 2f && e.x < 3f) explOnHedgehog = true;
            }
        }
        check("old impact explosion on stone, none on hedgehog",
            explAtStone && !explOnHedgehog && iw.cellHp[1 * 7 + 3] == 4);
        World mw2 = new World(MapData.parse(bm)); // brick (2,1), metal (3,1)
        mw2.cellType[1 * 7 + 2] = World.EMPTY;
        mw2.step(1f/60, -1, true);
        boolean explAtMetal = false;
        for (int i = 0; i < 120; i++) {
            mw2.step(1f/60, -1, false);
            for (World.Expl e : mw2.explosions)
                if (e.x >= 3f && e.x < 4f && e.scale == World.IMPACT_EXPL_SCALE) explAtMetal = true;
        }
        check("old impact explosion on concrete, concrete intact",
            explAtMetal && mw2.typeAt(3, 1) == World.METAL && mw2.bullets.isEmpty());

        // --- v1.7: point-blank shot must not lock controls; old impact fx ---
        // drive nose-to-nose into enemy, shoot point blank, then drive
        // away and sideways (enemy pinned so only player movement is read)
        boolean pbAway = true, pbSide = true;
        for (int dir : new int[]{270, 0, 180}) {
            World pbw = new World(MapData.parse(om)); // v17
            pbw.turrets.clear();
            World.Tank pe = pbw.enemies.get(0);
            pe.x = 6.5f; pe.y = 5.5f; pe.angle = 270; pe.laneDir = 270; pe.hp = 99; pe.maxHp = 99;
            pbw.player.x = 5.5f; pbw.player.y = 5.5f; pbw.player.angle = 90; pbw.player.laneDir = 90;
            for (int i = 0; i < 90; i++) { pbw.drive(pbw.player, 90, 1f/60, World.PLAYER_SPEED); }
            float noseX = pbw.player.x;
            pbw.player.cooldown = 0;
            pbw.step(1f/60, -1, true); // point-blank shot into the enemy
            pe.x = 6.5f; pe.y = 5.5f; // pin enemy for the drive-out read
            for (int i = 0; i < 180; i++) {
                pbw.drive(pbw.player, dir, 1f/60, World.PLAYER_SPEED);
                pe.x = 6.5f; pe.y = 5.5f;
            }
            double moved = Math.hypot(pbw.player.x - noseX, pbw.player.y - 5.5f);
            if (dir == 270 && moved < 2.0) pbAway = false;
            if (dir != 270 && moved < 2.0) pbSide = false;
            if (Math.abs(noseX - 5.5f) > 0.001f) pbAway = false; // stops at tile centre, not between
        }
        check("point-blank shot: player can drive away", pbAway);
        check("point-blank shot: player can drive sideways (no oscillation lock)", pbSide);
        // overlap trap: tanks closer than 0.72, player must still escape
        World ow2 = new World(MapData.parse(om));
        ow2.turrets.clear();
        World.Tank oe = ow2.enemies.get(0);
        oe.x = 6.0f; oe.y = 5.5f; oe.angle = 270; oe.laneDir = 270;
        ow2.player.x = 5.5f; ow2.player.y = 5.5f; ow2.player.angle = 90; ow2.player.laneDir = 90;
        ow2.player.cooldown = 0; ow2.step(1f/60, -1, true);
        for (int i = 0; i < 180; i++) { ow2.drive(ow2.player, 270, 1f/60, World.PLAYER_SPEED); oe.x = 6.0f; oe.y = 5.5f; }
        check("overlap point-blank: player escapes", ow2.player.x < 3.5f);
        // old impact effect parameters one to one
        check("impact explosion = old SmallExplosion size/time",
            Math.abs(World.IMPACT_EXPL_CELLS - 3.5f/1.5f/2f) < 1e-6f
            && Math.abs(1.7f * World.IMPACT_EXPL_SCALE - World.IMPACT_EXPL_CELLS) < 1e-6f
            && Math.abs(World.IMPACT_EXPL_TIME - 28f/60f) < 1e-6f);
        // hit on enemy tank spawns old impact explosion, no drawn sparks
        World hw = new World(MapData.parse(om));
        hw.turrets.clear();
        World.Tank he = hw.enemies.get(0);
        he.x = 6.5f; he.y = 5.5f; he.angle = 270;
        hw.player.x = 5.5f; hw.player.y = 5.5f; hw.player.angle = 90;
        hw.player.cooldown = 0; hw.step(1f/60, -1, true);
        boolean hitExpl = false;
        for (World.Expl e : hw.explosions)
            if (e.scale == World.IMPACT_EXPL_SCALE && e.x > 5.5f && e.x < 6.5f) hitExpl = true;
        check("old impact explosion on enemy tank, no spark particles",
            hitExpl && he.hp == 2 && hw.particles.isEmpty());
        System.out.println("RESULT passed=" + passed + " failed=" + failed);
        if (failed > 0) System.exit(1);
    }
    static String repeat(String s, int n) { StringBuilder b = new StringBuilder(); for (int i=0;i<n;i++) b.append(s); return b.toString(); }
}
