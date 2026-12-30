package com.maks.tankclean;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Map in redaktor-kart editor export format (JSON). Pure Java, headless-testable. */
public final class MapData {
    public String name = "Карта";
    public int width, height;
    public String[] ground, objects;      // slug or null, row-major, y down
    public int[] groundRot, objectsRot;
    public boolean[] groundFlip, objectsFlip;
    public float spawnX = 1.5f, spawnY = 1.5f, spawnAngle = 0f;
    public static final class Ent {
        public String kind; public float x, y, angle;
        Ent(String k, float x, float y, float a) { kind = k; this.x = x; this.y = y; angle = a; }
    }
    public final List<Ent> entities = new ArrayList<Ent>();

    public String groundAt(int x, int y) {
        if (x < 0 || y < 0 || x >= width || y >= height) return null;
        return ground[y * width + x];
    }
    public String objectAt(int x, int y) {
        if (x < 0 || y < 0 || x >= width || y >= height) return null;
        return objects[y * width + x];
    }

    private static float num(String s, String key, float def) {
        Matcher m = Pattern.compile("\"" + key + "\"\\s*:\\s*(-?[0-9]+(?:\\.[0-9]+)?)").matcher(s);
        return m.find() ? Float.parseFloat(m.group(1)) : def;
    }
    private static String arrayBody(String s, String key) {
        int i = s.indexOf("\"" + key + "\"");
        if (i < 0) return "";
        int start = s.indexOf('[', i);
        if (start < 0) return "";
        int depth = 0;
        for (int j = start; j < s.length(); j++) {
            char c = s.charAt(j);
            if (c == '[') depth++;
            else if (c == ']' && --depth == 0) return s.substring(start + 1, j);
        }
        return s.substring(start + 1);
    }
    private static void parseCells(String body, String[] slugs, int[] rots, boolean[] flips) {
        int idx = 0, i = 0, n = body.length();
        while (i < n && idx < slugs.length) {
            char c = body.charAt(i);
            if (body.startsWith("null", i)) { idx++; i += 4; }
            else if (c == '{') {
                int depth = 0, j = i;
                for (; j < n; j++) {
                    if (body.charAt(j) == '{') depth++;
                    else if (body.charAt(j) == '}' && --depth == 0) break;
                }
                String cell = body.substring(i, Math.min(n, j + 1));
                Matcher m = Pattern.compile("\"t\"\\s*:\\s*\"([^\"]*)\"").matcher(cell);
                slugs[idx] = m.find() ? m.group(1) : null;
                rots[idx] = (int) num(cell, "rot", 0);
                flips[idx] = cell.contains("\"flip\":true") || cell.contains("\"flip\": true");
                idx++; i = j + 1;
            } else i++;
        }
    }

    public static MapData parse(String json) {
        if (json == null) throw new IllegalArgumentException("empty map");
        MapData m = new MapData();
        Matcher nm = Pattern.compile("\"name\"\\s*:\\s*\"([^\"]*)\"").matcher(json);
        if (nm.find()) m.name = nm.group(1);
        m.width = (int) num(json, "width", 0);
        m.height = (int) num(json, "height", 0);
        if (m.width < 3 || m.height < 3 || m.width > 200 || m.height > 200)
            throw new IllegalArgumentException("bad map size " + m.width + "x" + m.height);
        int cells = m.width * m.height;
        m.ground = new String[cells]; m.objects = new String[cells];
        m.groundRot = new int[cells]; m.objectsRot = new int[cells];
        m.groundFlip = new boolean[cells]; m.objectsFlip = new boolean[cells];
        parseCells(arrayBody(json, "ground"), m.ground, m.groundRot, m.groundFlip);
        parseCells(arrayBody(json, "objects"), m.objects, m.objectsRot, m.objectsFlip);
        int si = json.indexOf("\"spawn\"");
        if (si >= 0) {
            String sp = json.substring(si, Math.min(json.length(), si + 200));
            m.spawnX = num(sp, "x", m.spawnX); m.spawnY = num(sp, "y", m.spawnY);
            m.spawnAngle = num(sp, "angle", 0);
        }
        String ents = arrayBody(json, "entities");
        Matcher em = Pattern.compile("\\{[^}]*\\}").matcher(ents);
        while (em.find()) {
            String e = em.group();
            Matcher km = Pattern.compile("\"kind\"\\s*:\\s*\"([^\"]*)\"").matcher(e);
            if (!km.find()) continue;
            m.entities.add(new Ent(km.group(1), num(e, "x", 1.5f), num(e, "y", 1.5f), num(e, "angle", 0)));
        }
        // Fallbacks: tank/tank_2 object cells act as spawn/enemy if entities absent.
        boolean hasEnemy = false;
        for (Ent e : m.entities) if ("enemy".equals(e.kind)) hasEnemy = true;
        for (int y = 0; y < m.height; y++) for (int x = 0; x < m.width; x++) {
            String o = m.objectAt(x, y);
            if ("tank".equals(o) && si < 0) { m.spawnX = x + 0.5f; m.spawnY = y + 0.5f; }
            if ("tank_2".equals(o) && !hasEnemy)
                m.entities.add(new Ent("enemy", x + 0.5f, y + 0.5f, 180));
        }
        return m;
    }
}
