package com.tanchiki.libgdx.model.ui;

import com.badlogic.gdx.graphics.Color;
import com.badlogic.gdx.graphics.Pixmap;
import com.badlogic.gdx.graphics.Texture;

// Smooth round touch-button textures generated at high resolution.
public class ModernUi {
    private static Texture circle(int size, Color fill, Color ring, float ringWidth) {
        Pixmap p = new Pixmap(size, size, Pixmap.Format.RGBA8888);
        p.setBlending(Pixmap.Blending.None);
        p.setColor(fill);
        p.fillCircle(size / 2, size / 2, size / 2 - 2);
        p.setColor(ring);
        for (int i = 0; i < ringWidth; i++)
            p.drawCircle(size / 2, size / 2, size / 2 - 2 - i);
        Texture t = new Texture(p);
        t.setFilter(Texture.TextureFilter.Linear, Texture.TextureFilter.Linear);
        p.dispose();
        return t;
    }

    public static Texture roundButton(boolean pressed) {
        return circle(256,
                pressed ? new Color(0.35f, 0.42f, 0.30f, 0.92f) : new Color(0.10f, 0.12f, 0.10f, 0.78f),
                pressed ? new Color(0.85f, 0.95f, 0.70f, 1f) : new Color(1f, 1f, 1f, 0.55f),
                pressed ? 7 : 5);
    }

    public static Texture fireButton(boolean pressed) {
        return circle(256,
                pressed ? new Color(0.55f, 0.22f, 0.14f, 0.95f) : new Color(0.28f, 0.13f, 0.10f, 0.82f),
                pressed ? new Color(1f, 0.75f, 0.55f, 1f) : new Color(1f, 0.65f, 0.45f, 0.65f),
                pressed ? 8 : 5);
    }

    // direction: 0 left, 1 up, 2 right, 3 down
    public static Texture arrowButton(int direction, boolean pressed) {
        int size = 256;
        Pixmap p = new Pixmap(size, size, Pixmap.Format.RGBA8888);
        p.setBlending(Pixmap.Blending.None);
        p.setColor(pressed ? new Color(0.35f, 0.42f, 0.30f, 0.92f)
                : new Color(0.10f, 0.12f, 0.10f, 0.78f));
        p.fillCircle(size / 2, size / 2, size / 2 - 2);
        p.setColor(pressed ? new Color(0.85f, 0.95f, 0.70f, 1f) : new Color(1f, 1f, 1f, 0.55f));
        for (int i = 0; i < (pressed ? 7 : 5); i++)
            p.drawCircle(size / 2, size / 2, size / 2 - 2 - i);
        // arrow triangle, drawn pointing up then rotated by choosing points
        int c = size / 2, a = size / 5, b = size / 7;
        int[][] pts = new int[3][2];
        switch (direction) {
            case 0: pts = new int[][]{{c - a, c}, {c + b, c - a}, {c + b, c + a}}; break;
            case 1: pts = new int[][]{{c, c - a}, {c - a, c + b}, {c + a, c + b}}; break;
            case 2: pts = new int[][]{{c + a, c}, {c - b, c - a}, {c - b, c + a}}; break;
            default: pts = new int[][]{{c, c + a}, {c - a, c - b}, {c + a, c - b}}; break;
        }
        p.setColor(new Color(1f, 1f, 1f, 0.92f));
        p.fillTriangle(pts[0][0], pts[0][1], pts[1][0], pts[1][1], pts[2][0], pts[2][1]);
        Texture t = new Texture(p);
        t.setFilter(Texture.TextureFilter.Linear, Texture.TextureFilter.Linear);
        p.dispose();
        return t;
    }

    public static Texture joystickBase() {
        return circle(384, new Color(0.08f, 0.10f, 0.08f, 0.45f),
                new Color(1f, 1f, 1f, 0.45f), 5);
    }

    public static Texture joystickKnob() {
        int size = 256;
        Pixmap p = new Pixmap(size, size, Pixmap.Format.RGBA8888);
        p.setBlending(Pixmap.Blending.None);
        // simple radial shading: concentric circles from dark edge to light centre
        for (int r = size / 2 - 2; r > 0; r -= 4) {
            float k = 1f - (float) r / (size / 2);
            p.setColor(new Color(0.16f + 0.30f * k, 0.20f + 0.32f * k, 0.15f + 0.24f * k, 0.95f));
            p.fillCircle(size / 2, size / 2, r);
        }
        p.setColor(new Color(1f, 1f, 1f, 0.65f));
        for (int i = 0; i < 5; i++)
            p.drawCircle(size / 2, size / 2, size / 2 - 2 - i);
        Texture t = new Texture(p);
        t.setFilter(Texture.TextureFilter.Linear, Texture.TextureFilter.Linear);
        p.dispose();
        return t;
    }
}
