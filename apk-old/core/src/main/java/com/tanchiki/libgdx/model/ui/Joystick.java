package com.tanchiki.libgdx.model.ui;

import com.badlogic.gdx.Gdx;
import com.badlogic.gdx.graphics.Texture;
import com.badlogic.gdx.graphics.g2d.Batch;
import com.badlogic.gdx.graphics.g2d.Sprite;
import com.badlogic.gdx.scenes.scene2d.Actor;
import com.badlogic.gdx.scenes.scene2d.InputEvent;
import com.badlogic.gdx.scenes.scene2d.InputListener;
import com.tanchiki.libgdx.model.tanks.TankUser;
import com.tanchiki.libgdx.stage.GameStage;
import com.tanchiki.libgdx.util.Settings;

// Modern floating joystick: touch anywhere in the left area, the base moves
// to the finger and the knob follows smoothly. Direction is the dominant
// axis, matching the game's four-direction movement.
public class Joystick extends Actor {
    private final Sprite base = new Sprite(ModernUi.joystickBase());
    private final Sprite knob = new Sprite(ModernUi.joystickKnob());
    private float baseX, baseY;       // base centre, stage coords
    private float knobX, knobY;       // current knob centre (smoothed)
    private float targetX, targetY;   // where the finger wants the knob
    private int activePointer = -1;
    private TankUser.Vec current = TankUser.Vec.NONE;

    public Joystick() {
        setSize(Gdx.graphics.getWidth() * 0.42f, Gdx.graphics.getHeight() * 0.72f);
        setPosition(0, 0);
        resetBase();
        addListener(new InputListener() {
            @Override
            public boolean touchDown(InputEvent event, float x, float y, int pointer, int button) {
                // Take over if the previous finger was lost (pause/settings
                // disabled the panel mid-touch and touchUp never arrived):
                // otherwise the joystick stayed dead forever.
                if (activePointer != -1 && Gdx.input.isTouched(activePointer)) return false;
                activePointer = -1;
                activePointer = pointer;
                float r = radius();
                baseX = clamp(getX() + x, r, Gdx.graphics.getWidth() * 0.45f);
                baseY = clamp(getY() + y, r, Gdx.graphics.getHeight() * 0.75f);
                targetX = knobX = baseX;
                targetY = knobY = baseY;
                updateDirection(getX() + x, getY() + y);
                return true;
            }

            @Override
            public void touchDragged(InputEvent event, float x, float y, int pointer) {
                if (pointer != activePointer) return;
                updateDirection(getX() + x, getY() + y);
            }

            @Override
            public void touchUp(InputEvent event, float x, float y, int pointer, int button) {
                if (pointer != activePointer) return;
                activePointer = -1;
                targetX = baseX;
                targetY = baseY;
                setDirection(TankUser.Vec.NONE);
            }
        });
    }

    private float radius() {
        return Gdx.graphics.getHeight() * 0.16f * Settings.controlScale;
    }

    private static float clamp(float v, float lo, float hi) {
        return Math.max(lo, Math.min(hi, v));
    }

    private void resetBase() {
        float r = radius();
        baseX = r * 1.25f;
        baseY = r * 1.25f;
        knobX = targetX = baseX;
        knobY = targetY = baseY;
    }

    private void updateDirection(float touchX, float touchY) {
        float dx = touchX - baseX;
        float dy = touchY - baseY;
        float r = radius();
        float len = (float) Math.sqrt(dx * dx + dy * dy);
        float max = r * 0.62f;
        if (len > max) {
            dx = dx / len * max;
            dy = dy / len * max;
        }
        targetX = baseX + dx;
        targetY = baseY + dy;
        float dead = r * 0.16f;
        if (len < dead) {
            setDirection(TankUser.Vec.NONE);
        } else if (Math.abs(dx) > Math.abs(dy)) {
            setDirection(dx > 0 ? TankUser.Vec.RIGHT : TankUser.Vec.LEFT);
        } else {
            setDirection(dy > 0 ? TankUser.Vec.UP : TankUser.Vec.DOWN);
        }
    }

    private void setDirection(TankUser.Vec vec) {
        if (vec == current) return;
        current = vec;
        if (GameStage.getInstance().tankUser != null)
            GameStage.getInstance().tankUser.setStateMotion(vec);
    }

    @Override
    public void act(float delta) {
        super.act(delta);
        // Watchdog: finger gone but touchUp lost -> release the stick.
        if (activePointer != -1 && !Gdx.input.isTouched(activePointer)) {
            activePointer = -1;
            targetX = baseX;
            targetY = baseY;
            setDirection(TankUser.Vec.NONE);
        }
        if (activePointer == -1 && (Math.abs(baseX - radius() * 1.25f) > 1
                || Math.abs(baseY - radius() * 1.25f) > 1)) {
            // glide back to the resting corner
            float k = Math.min(1f, delta * 6f);
            baseX += (radius() * 1.25f - baseX) * k;
            baseY += (radius() * 1.25f - baseY) * k;
            targetX = baseX;
            targetY = baseY;
        }
        float k = Math.min(1f, delta * 18f); // smooth knob follow
        knobX += (targetX - knobX) * k;
        knobY += (targetY - knobY) * k;
    }

    @Override
    public void draw(Batch batch, float parentAlpha) {
        float r = radius();
        float alpha = Settings.controlOpacity * parentAlpha;
        base.setSize(r * 2, r * 2);
        base.setCenter(baseX, baseY);
        base.setAlpha(alpha);
        base.draw(batch);
        float kr = r * 0.46f;
        knob.setSize(kr * 2, kr * 2);
        knob.setCenter(knobX, knobY);
        knob.setAlpha(Math.min(1f, alpha + 0.15f));
        knob.draw(batch);
    }
}
