package com.maks.tankclean;

import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Rect;
import android.graphics.RectF;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.media.SoundPool;
import android.net.Uri;
import android.os.Bundle;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.Toast;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

/** TankClean: clean tank game, maps from redaktor-kart editor.
 *  One Activity, Canvas rendering, no scrollable settings (sliders are
 *  drawn and dragged directly — the old ScrollPane ate their touches). */
public class MainActivity extends Activity {
    static final int MENU = 0, GAME = 1, SETTINGS = 2, PAUSE = 3;
    int screen = MENU, settingsFrom = MENU;
    GameView view;
    SharedPreferences prefs;
    // settings
    float musicVol = 0.5f, fxVol = 0.8f, zoom = 1f, btnSize = 1f, btnAlpha = 0.75f;
    float speedMul = 1f, turnMul = 1f, bulletMul = 1f, tankSize = 1f, grassQ = 0.7f;
    int skin = 0; // 0 silver 1 green
    String mapName = "Первая карта (физическая)";
    MapData currentMap;
    World world;
    SoundPool sounds;
    Map<String, Integer> soundIds = new HashMap<String, Integer>();
    MediaPlayer music;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        prefs = getSharedPreferences("tankclean", MODE_PRIVATE);
        loadSettings();
        currentMap = loadMap();
        world = newWorld();
        view = new GameView(this);
        setContentView(view);
        initAudio();
    }
    World newWorld() {
        World w = new World(currentMap);
        w.speedMul = speedMul; w.turnMul = turnMul; w.bulletMul = bulletMul;
        return w;
    }
    MapData loadMap() {
        try {
            File f = new File(getFilesDir(), "imported_map.json");
            String json;
            if (f.exists()) {
                json = readAll(new FileInputStream(f));
            } else {
                json = readAll(getAssets().open("default_map.json"));
            }
            MapData m = MapData.parse(json);
            mapName = m.name;
            return m;
        } catch (Exception e) {
            try {
                MapData m = MapData.parse(readAll(getAssets().open("default_map.json")));
                mapName = m.name; return m;
            } catch (Exception e2) { throw new RuntimeException(e2); }
        }
    }
    static String readAll(InputStream in) throws Exception {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[8192]; int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        in.close();
        return new String(out.toByteArray(), "UTF-8");
    }
    void loadSettings() {
        musicVol = prefs.getFloat("music", 0.5f); fxVol = prefs.getFloat("fx", 0.8f);
        zoom = prefs.getFloat("zoom", 1f); btnSize = prefs.getFloat("btnSize", 1f);
        btnAlpha = prefs.getFloat("btnAlpha", 0.75f); speedMul = prefs.getFloat("speed", 1f);
        turnMul = prefs.getFloat("turn", 1f); bulletMul = prefs.getFloat("bullet", 1f);
        tankSize = prefs.getFloat("tankSize", 1f); grassQ = prefs.getFloat("grassQ", 0.7f);
        skin = prefs.getInt("skin", 0);
    }
    void saveSettings() {
        prefs.edit().putFloat("music", musicVol).putFloat("fx", fxVol).putFloat("zoom", zoom)
            .putFloat("btnSize", btnSize).putFloat("btnAlpha", btnAlpha).putFloat("speed", speedMul)
            .putFloat("turn", turnMul).putFloat("bullet", bulletMul).putFloat("tankSize", tankSize)
            .putFloat("grassQ", grassQ).putInt("skin", skin).apply();
        if (world != null) { world.speedMul = speedMul; world.turnMul = turnMul; world.bulletMul = bulletMul; }
        if (music != null) music.setVolume(musicVol * 0.6f, musicVol * 0.6f);
    }
    void initAudio() {
        try {
            sounds = new SoundPool.Builder().setMaxStreams(10)
                .setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_GAME)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build()).build();
            String[] names = {"shell_default","hit_wall_def01","hit_wall_def02","hit_metal01","hit_metal02","explosion_small01","explosion_small02",
                "explosion_medium01","explosion_large","fx_powerup_pickup","ui_button_down","hit_ap"};
            for (String n : names)
                soundIds.put(n, sounds.load(getAssets().openFd("sounds/" + n + ".wav"), 1));
            music = new MediaPlayer();
            android.content.res.AssetFileDescriptor fd = getAssets().openFd("music_loop.wav");
            music.setDataSource(fd.getFileDescriptor(), fd.getStartOffset(), fd.getLength());
            music.setLooping(true);
            music.setVolume(musicVol * 0.6f, musicVol * 0.6f);
            music.prepare(); music.start();
        } catch (Exception ignored) { }
    }
    void play(String name) {
        if (sounds == null || fxVol <= 0.01f) return;
        Integer id = soundIds.get(name);
        if (id != null) sounds.play(id, fxVol, fxVol, 1, 0, 1f);
    }
    void importMap() {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        i.setType("*/*"); i.addCategory(Intent.CATEGORY_OPENABLE);
        startActivityForResult(i, 42);
    }
    @Override protected void onActivityResult(int req, int res, Intent data) {
        super.onActivityResult(req, res, data);
        if (req != 42 || res != RESULT_OK || data == null) return;
        try {
            Uri uri = data.getData();
            String json = readAll(getContentResolver().openInputStream(uri));
            MapData m = MapData.parse(json); // validate before saving
            FileOutputStream out = new FileOutputStream(new File(getFilesDir(), "imported_map.json"));
            out.write(json.getBytes("UTF-8")); out.close();
            currentMap = m; mapName = m.name; world = newWorld();
            view.rebuildGround();
            Toast.makeText(this, "Карта загружена: " + m.name + " " + m.width + "×" + m.height,
                    Toast.LENGTH_LONG).show();
        } catch (Exception e) {
            Toast.makeText(this, "Не удалось прочитать карту: " + e.getMessage(), Toast.LENGTH_LONG).show();
        }
    }
    void resetMap() {
        new File(getFilesDir(), "imported_map.json").delete();
        currentMap = loadMap(); world = newWorld(); view.rebuildGround();
        Toast.makeText(this, "Карта редактора по умолчанию", Toast.LENGTH_SHORT).show();
    }
    @Override protected void onPause() {
        super.onPause();
        if (music != null && music.isPlaying()) music.pause();
        if (screen == GAME) screen = PAUSE;
    }
    @Override protected void onResume() {
        super.onResume();
        if (music != null && !music.isPlaying()) music.start();
    }
    @Override public void onBackPressed() {
        if (screen == GAME) screen = PAUSE;
        else if (screen == SETTINGS) screen = settingsFrom;
        else if (screen == PAUSE) screen = GAME;
        else super.onBackPressed();
    }
}
