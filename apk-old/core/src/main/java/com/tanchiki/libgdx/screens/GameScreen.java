package com.tanchiki.libgdx.screens;

import com.badlogic.gdx.ApplicationListener;
import com.badlogic.gdx.Gdx;
import com.badlogic.gdx.InputMultiplexer;
import com.badlogic.gdx.graphics.GL20;
import com.badlogic.gdx.scenes.scene2d.Touchable;
import com.kotcrab.vis.ui.VisUI;
import com.tanchiki.libgdx.stage.*;
import com.tanchiki.libgdx.util.FontLoader;
import com.tanchiki.libgdx.util.Settings;
import com.tanchiki.libgdx.util.SoundLoader;
import com.tanchiki.libgdx.util.TextureLoader;

public class GameScreen implements ApplicationListener {
    GameStage gameStage;
    PanelStage panelStage;
    MenuStage menuStage;
    MiniMapStage miniMapStage;
    StoreStage storeStage;
    WeaponMenuStage weaponMenuStage;
    LoadingStage LoadingStage;
    PauseStage pauseStage;

    public InputMultiplexer input;
    public boolean isLoading = true;

    // Game logic was written per-frame (tank speed, rotation, bullets), so on
    // 90/120 Hz screens everything ran 1.5-2x too fast. Run logic at a fixed
    // 60 steps/sec regardless of display refresh rate; draw every frame.
    private static final float STEP = 1f / 60f;
    private float accumulator = 0;

    @Override
    public void create() {
        FontLoader.init();
        TextureLoader.load();
        SoundLoader.load();

        LoadingStage = new LoadingStage();
    }

    @Override
    public void resize(int width, int height) {
        if (width <= 0 || height <= 0) return;
        com.badlogic.gdx.scenes.scene2d.Stage[] stages = {
                gameStage, panelStage, menuStage, miniMapStage,
                storeStage, weaponMenuStage, LoadingStage, pauseStage};
        for (com.badlogic.gdx.scenes.scene2d.Stage s : stages)
            if (s != null) s.getViewport().update(width, height, true);
        if (gameStage != null && gameStage.cam != null) {
            gameStage.cam.viewportWidth = 64;
            gameStage.cam.viewportHeight = 64f * height / width;
            gameStage.cam.update();
        }
    }

    @Override
    public void render() {
        if (TextureLoader.manager.update() && SoundLoader.manager.update() && isLoading) {
            init();
            isLoading = false;
        }

        if (TextureLoader.manager.update() && SoundLoader.manager.update() && gameStage != null) {
            accumulator += Math.min(Gdx.graphics.getDeltaTime(), 0.25f);
            int steps = 0;
            while (accumulator >= STEP && steps < 3) {
                accumulator -= STEP;
                steps++;
            }
            if (steps == 3) accumulator = 0;
            GameStage.renderAlpha = Math.min(1f, accumulator / STEP);
            if (steps == 0) {
                clear();
                draw(false, true);
            } else {
                for (int i = 0; i < steps; i++) {
                    boolean present = i == steps - 1;
                    if (present) clear();
                    draw(true, present);
                }
            }
        } else {
            clear();
            LoadingStage.act();
            LoadingStage.draw();
        }
    }

    @Override
    public void pause() {
    }

    @Override
    public void resume() {
    }

    @Override
    public void dispose() {
    }

    private void clear() {
        // Grass-green clear colour: area outside the map blends with the
        // ground instead of showing a black strip above/beside the map.
        Gdx.gl20.glClearColor(0.30f, 0.48f, 0.12f, 1);
        Gdx.gl20.glClear(GL20.GL_COLOR_BUFFER_BIT);
    }

    private void draw(boolean update, boolean present) {
        if (gameStage == null) return;
        gameStage.drawStage(STEP, update, present);

        boolean inGame = Settings.start_game && !Settings.pause
                && !Settings.show_main_menu && !Settings.store_menu && !Settings.pauseView;

        if (Settings.start_game) {
            // Act even while paused so input watchdogs can release a lost
            // joystick finger; touches stay disabled during pause.
            panelStage.getRoot().setTouchable(Settings.pause
                    ? Touchable.disabled : Touchable.enabled);
            if (update) panelStage.act(STEP);
            if (present && !Settings.pause) panelStage.draw();
        } else {
            panelStage.getRoot().setTouchable(Touchable.disabled);
        }
        // Safety: pause with nothing on screen must never freeze the game.
        if (Settings.pause && Settings.start_game && !Settings.pauseView
                && !Settings.show_map && !Settings.show_main_menu
                && !Settings.store_menu && !AboutStage.getInstance().hasContent())
            Settings.pause = false;

        // Weapon menu / minimap must not cover pause, settings or main menu.
        if (Settings.show_map && !Settings.show_main_menu) {
            if (update) miniMapStage.act(STEP);
            if (present) miniMapStage.draw();
        }

        if (inGame) {
            if (update) weaponMenuStage.act(STEP);
            if (present) weaponMenuStage.draw();
        }

        if (Settings.show_main_menu) {
            menuStage.getRoot().setTouchable(Touchable.enabled);
            if (update) menuStage.act(STEP);
            if (present) menuStage.draw();
        } else {
            menuStage.getRoot().setTouchable(Touchable.disabled);
        }

        if (Settings.store_menu) {
            storeStage.getRoot().setTouchable(Touchable.enabled);
            if (update) storeStage.act(STEP);
            if (present) storeStage.draw();
        } else {
            storeStage.getRoot().setTouchable(Touchable.disabled);
        }
        if (Settings.pause && !Settings.pauseView) {
            if (update) AboutStage.getInstance().act(STEP);
            if (present) AboutStage.getInstance().draw();
        }
        if (Settings.pauseView) {
            pauseStage.getRoot().setTouchable(Touchable.enabled);
            if (update) pauseStage.act(STEP);
            if (present) pauseStage.draw();
        } else {
            pauseStage.getRoot().setTouchable(Touchable.disabled);
        }
    }

    private void init() {
        if (!VisUI.isLoaded()) VisUI.load(VisUI.SkinScale.X2);

        TextureLoader.init();

        initStage();
        initInput();
    }

    private void initStage() {
        gameStage = GameStage.getInstance();
        panelStage = PanelStage.getInstance();
        weaponMenuStage = WeaponMenuStage.getInstance();
        menuStage = MenuStage.getInstance();
        storeStage = StoreStage.getInstance();
        miniMapStage = MiniMapStage.getInstance();
        pauseStage = PauseStage.getInstance();
    }

    private void initInput() {
        input = new InputMultiplexer();

        input.addProcessor(pauseStage);
        input.addProcessor(menuStage);
        input.addProcessor(weaponMenuStage);
        input.addProcessor(AboutStage.getInstance());
        input.addProcessor(panelStage);
        input.addProcessor(storeStage);
        input.addProcessor(gameStage);
        input.addProcessor(miniMapStage);

        Gdx.input.setCatchBackKey(true);
        Gdx.input.setInputProcessor(input);
    }
}
