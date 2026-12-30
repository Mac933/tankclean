package com.tanchiki.libgdx.util;

import com.badlogic.gdx.Application;
import com.badlogic.gdx.Gdx;
import com.tanchiki.libgdx.stage.GameStage;

import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.lang.reflect.Field;
import java.nio.ByteBuffer;

public class SavePreferences {
    private static SavePreferences instance = null;

    public static SavePreferences getInstance() {
        if (instance == null)
            instance = new SavePreferences();
        return instance;
    }

    // Was hardcoded to the original package com.tanchiki.libgdx, but this
    // build is com.maks.tankzorstiles: every save silently failed.
    private final String dir = Gdx.files.getLocalStoragePath();

    private SavePreferences() {
    }

    public void save(int slot) {
        save("slot" + slot);
    }

    public void load(int slot) {
        load("slot" + slot);
    }

    public void loadContinues() {
        load("slot_autosave");
    }

    public void saveContinues() {
        save("slot_autosave");
    }

    public void reset() {
        try {
            GameStage.next_level = 0;
            for (Field f : WeaponData.class.getFields()) {
                f.set(null, 0);
            }
            for (Field f : WeaponData.Upgrade.class.getFields()) {
                f.set(null, 0);
            }
            Settings.TankUserSettings.coin = 100;
            Settings.TankUserSettings.star = 0;
            Settings.TankUserSettings.tank_level = 1;
            Settings.TankUserSettings.bullet_type = 1;
            Settings.TankUserSettings.plus_bullet_type1 = 1;
            Settings.TankUserSettings.plus_bullet_type2 = 1;

            WeaponData.live = 4;
            WeaponData.light_bullet = 100;
        } catch (Exception e) {
            e.printStackTrace();
        }
    }

    public boolean haveContinues() {
        loadContinues();
        return GameStage.next_level > 0;
    }

    private synchronized void save(String name) {
        try {
            FileOutputStream out = new FileOutputStream(dir + name);
            out.write(ByteBuffer.allocate(4).putInt(GameStage.next_level).array());
            for (Field f : WeaponData.class.getFields()) {
                out.write(ByteBuffer.allocate(4).putInt(f.getInt(null)).array());
            }
            for (Field f : Settings.TankUserSettings.class.getFields()) {
                out.write(ByteBuffer.allocate(4).putInt(f.getInt(null)).array());
            }
            for (Field f : WeaponData.Upgrade.class.getFields()) {
                out.write(ByteBuffer.allocate(4).putInt(f.getInt(null)).array());
            }
            out.close();
        } catch (Exception e) {
            e.printStackTrace();
        }
    }

    private void load(String name) {
        try {
            FileInputStream in = new FileInputStream(dir + name);
            byte[] bytes = new byte[4];
            in.read(bytes);
            GameStage.next_level = ByteBuffer.wrap(bytes).getInt();
            for (Field f : WeaponData.class.getFields()) {
                in.read(bytes);
                f.set(null, ByteBuffer.wrap(bytes).getInt());
            }
            for (Field f : Settings.TankUserSettings.class.getFields()) {
                in.read(bytes);
                f.set(null, ByteBuffer.wrap(bytes).getInt());
            }
            for (Field f : WeaponData.Upgrade.class.getFields()) {
                in.read(bytes);
                f.set(null, ByteBuffer.wrap(bytes).getInt());
            }
            in.close();
        } catch (Exception e) {
            e.printStackTrace();
        }
    }

    public synchronized void saveSettings() {
        try {
            FileOutputStream out = new FileOutputStream(dir + "settings");
            out.write(ByteBuffer.allocate(10).putFloat(Settings.volumeMusic).array());
            out.write(ByteBuffer.allocate(10).putFloat(Settings.volumeEffect).array());
            out.write(ByteBuffer.allocate(10).putFloat(Settings.zoom).array());
            out.write(ByteBuffer.allocate(10).putInt(Settings.tankSkin).array());
            out.write(ByteBuffer.allocate(10).putInt(Settings.controlType).array());
            out.write(ByteBuffer.allocate(10).putFloat(Settings.controlScale).array());
            out.write(ByteBuffer.allocate(10).putFloat(Settings.controlOpacity).array());
            out.write(ByteBuffer.allocate(10).putFloat(Settings.tankTurnSpeed).array());
            out.write(ByteBuffer.allocate(10).putFloat(Settings.tankMoveSpeed).array());
            out.write(ByteBuffer.allocate(10).putFloat(Settings.bulletSpeed).array());
            out.write(ByteBuffer.allocate(10).putFloat(Settings.tankSize).array());
            out.write(ByteBuffer.allocate(10).putFloat(Settings.grassQuality).array());
            out.close();
        } catch (Exception e) {
            e.printStackTrace();
        }
    }

    public void loadSettings() {
        try {
            FileInputStream in = new FileInputStream(dir + "settings");
            byte[] bytes = new byte[10];
            in.read(bytes);
            float vm = ByteBuffer.wrap(bytes).getFloat();
            if (vm >= 0f && vm <= 1f) Settings.volumeMusic = vm;
            in.read(bytes);
            float ve = ByteBuffer.wrap(bytes).getFloat();
            if (ve >= 0f && ve <= 1f) Settings.volumeEffect = ve;
            in.read(bytes);
            float zm = ByteBuffer.wrap(bytes).getFloat();
            if (zm >= 0.5f && zm <= 4f) Settings.zoom = zm;
            if (in.read(bytes) == bytes.length) {
                int skin = ByteBuffer.wrap(bytes).getInt();
                Settings.tankSkin = Math.max(0, Math.min(3, skin));
            }
            if (in.read(bytes) == bytes.length) {
                int type = ByteBuffer.wrap(bytes).getInt();
                Settings.controlType = Math.max(0, Math.min(1, type));
            }
            if (in.read(bytes) == bytes.length) {
                float scale = ByteBuffer.wrap(bytes).getFloat();
                if (scale > 0.3f && scale < 3f) Settings.controlScale = scale;
            }
            if (in.read(bytes) == bytes.length) {
                float opacity = ByteBuffer.wrap(bytes).getFloat();
                if (opacity > 0.05f && opacity <= 1f) Settings.controlOpacity = opacity;
            }
            if (in.read(bytes) == bytes.length) {
                float v = ByteBuffer.wrap(bytes).getFloat();
                if (v >= 0.3f && v <= 3f) Settings.tankTurnSpeed = v;
            }
            if (in.read(bytes) == bytes.length) {
                float v = ByteBuffer.wrap(bytes).getFloat();
                if (v >= 0.3f && v <= 3f) Settings.tankMoveSpeed = v;
            }
            if (in.read(bytes) == bytes.length) {
                float v = ByteBuffer.wrap(bytes).getFloat();
                if (v >= 0.3f && v <= 3f) Settings.bulletSpeed = v;
            }
            if (in.read(bytes) == bytes.length) {
                float v = ByteBuffer.wrap(bytes).getFloat();
                if (v >= 0.4f && v <= 2f) Settings.tankSize = v;
            }
            if (in.read(bytes) == bytes.length) {
                float v = ByteBuffer.wrap(bytes).getFloat();
                if (v >= 0.5f && v <= 2f) Settings.grassQuality = v;
            }
            in.close();
        } catch (Exception e) {
            e.printStackTrace();
        }
    }
}
