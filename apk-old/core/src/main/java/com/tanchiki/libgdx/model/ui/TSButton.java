package com.tanchiki.libgdx.model.ui;

import com.badlogic.gdx.Gdx;
import com.badlogic.gdx.graphics.Texture;
import com.badlogic.gdx.graphics.g2d.Batch;
import com.badlogic.gdx.graphics.g2d.Sprite;
import com.badlogic.gdx.graphics.g2d.TextureRegion;
import com.badlogic.gdx.scenes.scene2d.InputEvent;
import com.badlogic.gdx.scenes.scene2d.ui.Table;
import com.badlogic.gdx.scenes.scene2d.ui.TextButton;
import com.badlogic.gdx.scenes.scene2d.ui.TextButton.TextButtonStyle;
import com.badlogic.gdx.scenes.scene2d.utils.ClickListener;
import com.badlogic.gdx.scenes.scene2d.utils.SpriteDrawable;
import com.badlogic.gdx.scenes.scene2d.utils.TextureRegionDrawable;
import com.badlogic.gdx.utils.Align;
import com.tanchiki.libgdx.stage.GameStage;
import com.tanchiki.libgdx.stage.WeaponMenuStage;
import com.tanchiki.libgdx.util.FontLoader;
import com.tanchiki.libgdx.util.Settings;
import com.tanchiki.libgdx.util.TextureLoader;
import com.tanchiki.libgdx.util.WeaponData;

public class TSButton extends Table {
    TextureRegion[] reg;
    TextButton hangar, weapon, fix, fire, mines, air, radar;
    float size = Gdx.graphics.getHeight() / 7.2f;
    SpriteDrawable t, t1;
    GameStage GameStage;

    TextButtonStyle style;
    TextButtonStyle fireStyle;

    public TSButton() {
        GameStage = GameStage.getInstance();

        style = new TextButtonStyle(
                new TextureRegionDrawable(new TextureRegion(ModernUi.roundButton(false))),
                new TextureRegionDrawable(new TextureRegion(ModernUi.roundButton(true))),
                null, FontLoader.f16);
        fireStyle = new TextButtonStyle(
                new TextureRegionDrawable(new TextureRegion(ModernUi.fireButton(false))),
                new TextureRegionDrawable(new TextureRegion(ModernUi.fireButton(true))),
                null, FontLoader.f16);

        Texture t = new Texture("texture/ui/icons_ts.png");
        reg = TextureRegion.split(t, t.getWidth() / 12, t.getHeight())[0];
        fix = new TextButton("", new TextButtonStyle(new TextureRegionDrawable(reg[9]), new TextureRegionDrawable(reg[10]), null, FontLoader.f16));
        fix.setSize(size, size);
        fix.setPosition(Gdx.graphics.getWidth() - fix.getWidth() - 5, 5);
        addActor(fix);
        fix.addListener(new ClickListener() {
            public void clicked(InputEvent e, float x, float y) {
                super.clicked(e, x, y);
                if (GameStage.tankUser != null)
                    GameStage.tankUser.doRepair();
            }
        });
        hangar = new TextButton("", new TextButtonStyle(new TextureRegionDrawable(reg[6]), new TextureRegionDrawable(reg[7]), null, FontLoader.f16));
        hangar.setSize(size, size);
        hangar.setPosition(Gdx.graphics.getWidth() - hangar.getWidth() - 5, fix.getHeight() + 5);
        addActor(hangar);
        hangar.addListener(new ClickListener() {
            public void clicked(InputEvent e, float x, float y) {
                super.clicked(e, x, y);
                if (GameStage.tankUser != null) GameStage.tankUser.enterHangar();
            }
        });
        weapon = new TextButton("", new TextButtonStyle(new TextureRegionDrawable(reg[0]), new TextureRegionDrawable(reg[1]), null, FontLoader.f16));
        weapon.setSize(size, size);
        weapon.setPosition(Gdx.graphics.getWidth() - weapon.getWidth() - 5, hangar.getHeight() * 2 + 5);
        addActor(weapon);
        weapon.addListener(new ClickListener() {
            public void clicked(InputEvent e, float x, float y) {
                super.clicked(e, x, y);
                //Settings.pause = true;
                WeaponMenuStage.getInstance().showMenu();
            }
        });

        fire = new FireButton();
        addActor(fire);

        mines = new MinesButton();
        addActor(mines);

        air = new AirButton();
        addActor(air);
    }

    @Override
    public void act(float delta) {
        size = Gdx.graphics.getHeight() / 7.2f * Settings.controlScale;
        float gap = size * 0.14f;
        float w = Gdx.graphics.getWidth();
        TextButton[] right = {fix, hangar, weapon};
        for (int i = 0; i < right.length; i++) {
            right[i].setSize(size, size);
            right[i].setPosition(w - size - gap, gap + i * (size + gap));
        }
        float fireSize = size * 1.32f;
        fire.setSize(fireSize, fireSize);
        fire.setPosition(weapon.getX() - fireSize - gap,
                weapon.getY() - (fireSize - size) / 2f);
        mines.setSize(size, size);
        mines.setPosition(hangar.getX() - size - gap, hangar.getY());
        air.setSize(size, size);
        air.setPosition(fix.getX() - size - gap, fix.getY());
        for (TextButton b : new TextButton[]{fix, hangar, weapon, fire, mines, air}) {
            b.setOrigin(b.getWidth() / 2, b.getHeight() / 2);
            b.getColor().a = Settings.controlOpacity;
            float target = b.isPressed() ? 0.90f : 1f;
            float sc = b.getScaleX() + (target - b.getScaleX()) * Math.min(1f, delta * 16f);
            b.setScale(sc);
        }
        super.act(delta);
    }

    private class AirButton extends TextButton {
        TextureRegion[] t;
        Sprite s;

        public AirButton() {
            super("", style);
            setSize(size, size);
            setPosition(fix.getX() - getWidth(), fix.getY());
            addListener(new ClickListener() {
                public void clicked(InputEvent e, float x, float y) {
                    super.clicked(e, x, y);
                    //if(GameStage.TankUser != null)
                    if (GameStage.tankUser != null) GameStage.tankUser.defaultAI.AIR();
                }

            });
            t = TextureLoader.getInstance().getIcons()[0];
            s = new Sprite(t[0]);
        }

        @Override
        public void draw(Batch batch, float parentAlpha) {
            super.draw(batch, parentAlpha);
            s.setSize(getWidth() / 2.2f, getWidth() / 2.2f);
            s.setCenter(this.getX(Align.center), this.getY(Align.center));
            int count = 0;
            switch (Settings.TankUserSettings.plus_bullet_type2) {
                case 1: {
                    count = WeaponData.art;
                    s.setRegion(t[WeaponData.Type.art]);
                    break;
                }
                case 2: {
                    count = WeaponData.air;
                    s.setRegion(t[WeaponData.Type.air]);
                    break;
                }
            }
            s.draw(batch);
            FontLoader.f16.draw(batch, "" + count, s.getX(), s.getY());
        }

    }

    private class MinesButton extends TextButton {
        TextureRegion[] t;
        Sprite s;

        public MinesButton() {
            super("", style);
            setSize(size, size);
            setPosition(hangar.getX() - getWidth(), hangar.getY());
            addListener(new ClickListener() {
                public void clicked(InputEvent e, float x, float y) {
                    super.clicked(e, x, y);
                    //if(GameStage.TankUser != null)
                    if (GameStage.tankUser != null) GameStage.tankUser.defaultAI.MINES();
                }

            });
            t = TextureLoader.getInstance().getIcons()[0];
            s = new Sprite(t[0]);
        }

        @Override
        public void draw(Batch batch, float parentAlpha) {
            super.draw(batch, parentAlpha);
            s.setSize(getWidth() / 2.2f, getWidth() / 2.2f);
            s.setCenter(this.getX(Align.center), this.getY(Align.center));
            int count = 0;
            switch (Settings.TankUserSettings.plus_bullet_type1) {
                case 1: {
                    count = WeaponData.mine1;
                    s.setRegion(t[WeaponData.Type.mine1]);
                    break;
                }
                case 2: {
                    count = WeaponData.mine2;
                    s.setRegion(t[WeaponData.Type.mine2]);
                    break;
                }
                case 3: {
                    count = WeaponData.tnt1;
                    s.setRegion(t[WeaponData.Type.tnt1]);
                    break;
                }
                case 4: {
                    count = WeaponData.tnt2;
                    s.setRegion(t[WeaponData.Type.tnt2]);
                    break;
                }
                case 5: {
                    count = WeaponData.tnt3;
                    s.setRegion(t[WeaponData.Type.tnt3]);
                    break;
                }
            }
            s.draw(batch);
            FontLoader.f16.draw(batch, "" + count, s.getX(), s.getY());
        }

    }

    private class FireButton extends TextButton {
        TextureRegion[] t;
        Sprite s;
        boolean touch = false;
        int touchPointer = -1;

        public FireButton() {
            super("", fireStyle);
            setSize(size, size);
            setPosition(weapon.getX() - getWidth(), weapon.getY());
            addListener(new ClickListener() {

                @Override
                public boolean touchDown(InputEvent event, float x, float y, int pointer, int button) {
                    touch = true;
                    touchPointer = pointer;
                    return super.touchDown(event, x, y, pointer, button);
                }

                @Override
                public void touchUp(InputEvent event, float x, float y, int pointer, int button) {
                    super.touchUp(event, x, y, pointer, button);
                    touch = false;
                    touchPointer = -1;
                }
            });
            t = TextureLoader.getInstance().getIcons()[0];
            s = new Sprite(t[0]);
        }

        @Override
        public void draw(Batch batch, float parentAlpha) {
            super.draw(batch, parentAlpha);
            s.setSize(getWidth() / 2.2f, getWidth() / 2.2f);
            s.setCenter(this.getX(Align.center), this.getY(Align.center));
            int count = 0;
            switch (Settings.TankUserSettings.bullet_type) {
                case 1: {
                    count = WeaponData.light_bullet;
                    s.setRegion(t[WeaponData.Type.light_bullet]);
                    break;
                }
                case 2: {
                    count = WeaponData.plazma;
                    s.setRegion(t[WeaponData.Type.plazma]);
                    break;
                }
                case 3: {
                    count = WeaponData.double_light_bullet;
                    s.setRegion(t[WeaponData.Type.double_light_bullet]);
                    break;
                }
                case 4: {
                    count = WeaponData.double_palzma;
                    s.setRegion(t[WeaponData.Type.double_plazma_bullet]);
                    break;
                }
                case 5: {
                    count = WeaponData.bronet_bullet;
                    s.setRegion(t[WeaponData.Type.bronet_bullet]);
                    break;
                }
                case 6: {
                    count = WeaponData.bronet_bullet2;
                    s.setRegion(t[WeaponData.Type.bronet_bullet2]);
                    break;
                }
                case 7: {
                    count = WeaponData.rocket;
                    s.setRegion(t[WeaponData.Type.rocket]);
                    break;
                }
            }
            s.draw(batch);
            FontLoader.f16.draw(batch, "" + count, s.getX(), s.getY());
        }

        @Override
        public void act(float delta) {
            if (touch && (touchPointer < 0 || !Gdx.input.isTouched(touchPointer))) {
                touch = false; // lost finger: never fire forever
                touchPointer = -1;
            }
            if (touch && !Settings.pause && GameStage.tankUser != null)
                GameStage.tankUser.defaultAI.BULLET();
            super.act(delta);
        }
    }
}
