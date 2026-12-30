package com.tanchiki.libgdx.model.ui;

import com.badlogic.gdx.Gdx;
import com.badlogic.gdx.graphics.g2d.BitmapFont;
import com.badlogic.gdx.scenes.scene2d.Group;
import com.badlogic.gdx.scenes.scene2d.InputEvent;
import com.badlogic.gdx.scenes.scene2d.ui.TextButton;
import com.badlogic.gdx.scenes.scene2d.utils.ClickListener;
import com.badlogic.gdx.scenes.scene2d.utils.TextureRegionDrawable;
import com.badlogic.gdx.graphics.g2d.TextureRegion;
import com.tanchiki.libgdx.model.tanks.TankUser;
import com.tanchiki.libgdx.stage.GameStage;
import com.tanchiki.libgdx.util.Settings;

// Classic four-button D-pad, modern round translucent look.
public class Buttons extends Group {
    private final TextButton[] buttons = new TextButton[4];
    private final TankUser.Vec[] dirs = {
            TankUser.Vec.LEFT, TankUser.Vec.UP, TankUser.Vec.RIGHT, TankUser.Vec.DOWN};

    public Buttons() {
        for (int i = 0; i < 4; i++) {
            final TankUser.Vec current = dirs[i];
            TextButton.TextButtonStyle style = new TextButton.TextButtonStyle(
                    new TextureRegionDrawable(new TextureRegion(ModernUi.arrowButton(i, false))),
                    new TextureRegionDrawable(new TextureRegion(ModernUi.arrowButton(i, true))),
                    null, new BitmapFont());
            TextButton button = new TextButton("", style);
            button.addListener(new ClickListener() {
                @Override
                public boolean touchDown(InputEvent event, float x, float y, int pointer, int button) {
                    if (GameStage.getInstance().tankUser != null)
                        GameStage.getInstance().tankUser.setStateMotion(current);
                    return super.touchDown(event, x, y, pointer, button);
                }

                @Override
                public void touchUp(InputEvent event, float x, float y, int pointer, int button) {
                    if (GameStage.getInstance().tankUser != null)
                        GameStage.getInstance().tankUser.setStateMotion(TankUser.Vec.NONE);
                    super.touchUp(event, x, y, pointer, button);
                }
            });
            buttons[i] = button;
            addActor(button);
        }
        layout();
    }

    private void layout() {
        float size = Gdx.graphics.getHeight() / 7.2f * Settings.controlScale;
        float gap = size * 0.12f;
        float x0 = gap, y0 = gap;
        // left, up, right, down
        float[][] pos = {
                {x0, y0 + size + gap},
                {x0 + size + gap, y0 + (size + gap) * 2},
                {x0 + (size + gap) * 2, y0 + size + gap},
                {x0 + size + gap, y0},
        };
        for (int i = 0; i < 4; i++) {
            buttons[i].setSize(size, size);
            buttons[i].setPosition(pos[i][0], pos[i][1]);
            buttons[i].setOrigin(size / 2, size / 2);
            buttons[i].getColor().a = Settings.controlOpacity;
        }
        setSize((size + gap) * 3, (size + gap) * 3);
    }

    @Override
    public void act(float delta) {
        layout();
        for (TextButton b : buttons) {
            float target = b.isPressed() ? 0.90f : 1f;
            float s = b.getScaleX() + (target - b.getScaleX()) * Math.min(1f, delta * 16f);
            b.setScale(s);
        }
        super.act(delta);
    }
}
