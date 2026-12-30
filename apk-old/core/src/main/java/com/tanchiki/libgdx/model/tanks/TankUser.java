package com.tanchiki.libgdx.model.tanks;

import com.badlogic.gdx.Input;
import com.badlogic.gdx.graphics.g2d.Animation;
import com.badlogic.gdx.graphics.g2d.Batch;
import com.badlogic.gdx.graphics.g2d.TextureRegion;
import com.badlogic.gdx.utils.Align;
import com.tanchiki.libgdx.model.buildes.Flag;
import com.tanchiki.libgdx.model.terrains.MainTerrain;
import com.tanchiki.libgdx.stage.PanelStage;
import com.tanchiki.libgdx.stage.StoreStage;
import com.tanchiki.libgdx.util.*;


public class TankUser extends DefaultTank {
    public Flag flag = null;
    private final Animation<TextureRegion> animModern = new Animation<>(360 / 16f, TextureLoader.getInstance().getTankHeavy()[0]);
    private Animation<TextureRegion> animSkin = null;

    public void applySkin() {
        TextureRegion[] regions = TextureLoader.getInstance().getTankSkin(Settings.tankSkin);
        animSkin = regions == null ? null : new Animation<>(360 / 16f, regions);
    }

    public TankUser(float x, float y) {
        super(x, y, ObjectVariables.tank_ally, TextureLoader.getInstance().getTankLight()[0], 1);
        Settings.TankUserSettings.HPbackup = 5 + ((WeaponData.modern_tank > 0) ? 9 : 0) + WeaponData.brone1 + WeaponData.brone2;
        HPBackup = Settings.TankUserSettings.HPbackup;
        Settings.TankUserSettings.HP = (int) HPBackup;
        HP = HPBackup;

        HPShieldBackup = Settings.TankUserSettings.HPShieldBackup;
        Settings.TankUserSettings.HPShield = (int) HPShieldBackup;
        HPShield = HPShieldBackup;

        speed = 0.14f;
        applySkin();
        ring.setRing(Ring.USER);
        setAI(new UserAI());
    }

    public TankUser(float x, float y, short f, TextureRegion[] regions, int weapon) {
        super(x, y, f, regions, weapon);
    }

    @Override
    public void draw(Batch batch, float parentAlpha) {
        if (animSkin != null)
            anim = animSkin;
        else if (WeaponData.modern_tank > 0)
            anim = animModern;
        super.draw(batch, parentAlpha);
    }

    @Override
    protected float drawSize() {
        // Photo skins fill the frame (hull ~88% of it): 2.35 units puts the
        // hull at almost a whole 2-unit cell. Hitbox unchanged.
        return (animSkin != null ? 2.35f : super.drawSize()) * Settings.tankSize;
    }

    @Override
    void incrementSize() {
    }

    @Override
    void decrementSize() {
    }

    @Override
    public void destroyTank(float damage) {
        MainTerrain.getCurrentTerrain().damageUser += (int) damage;
        super.destroyTank(damage);
    }

    @Override
    protected void createBullet() {
        super.createBullet();
        MainTerrain.getCurrentTerrain().countFire++;
    }

    @Override
    void createLightBullet() {
        if (WeaponData.light_bullet <= 0) return;
        super.createLightBullet();
        WeaponData.light_bullet -= 1;
    }

    @Override
    void createPlasmaBullet() {
        if (WeaponData.plazma <= 0) return;
        super.createPlasmaBullet();
        WeaponData.plazma -= 1;
    }

    @Override
    void createDoubleLightBullet() {
        if (WeaponData.double_light_bullet <= 0) return;
        super.createDoubleLightBullet();
        WeaponData.double_light_bullet -= 1;
    }

    @Override
    void createDoublePlasmaBullet() {
        if (WeaponData.double_palzma <= 0) return;
        super.createDoublePlasmaBullet();
        WeaponData.double_palzma -= 1;
    }

    @Override
    void createArmoredBullet1() {
        if (WeaponData.bronet_bullet <= 0) return;
        super.createArmoredBullet1();
        WeaponData.bronet_bullet -= 1;
    }

    @Override
    void createArmoredBullet2() {
        if (WeaponData.bronet_bullet2 <= 0) return;
        super.createArmoredBullet2();
        WeaponData.bronet_bullet2 -= 1;
    }

    @Override
    void createRocket() {
        if (WeaponData.rocket <= 0) return;
        super.createRocket();
        WeaponData.rocket -= 1;
    }

    @Override
    public void act(float delta) {
        updateStateMotion();
        updateStateFire();
        super.act(delta);
        userConfig();
    }

    protected void userConfig() {
        Settings.TankUserSettings.HPbackup = 5 + ((WeaponData.modern_tank > 0) ? 9 : 0) + WeaponData.brone1 + WeaponData.brone2;
        Settings.TankUserSettings.HP = (int) HP;
        HPBackup = Settings.TankUserSettings.HPbackup;

        Settings.TankUserSettings.HPShield = (int) HPShield;
        HPShieldBackup = Settings.TankUserSettings.HPShieldBackup;
    }

    private Vec currentStateMotion = Vec.NONE;

    public void updateStateMotion() {
        if (defaultAI.isOnBlockWithoutTransform()) {
            defaultAI.isRiding = true;
            switch (currentStateMotion) {
                case UP:
                    top();
                    break;
                case LEFT:
                    left();
                    break;
                case DOWN:
                    bottom();
                    break;
                case RIGHT:
                    right();
                    break;
                default:
                    defaultAI.isRiding = false;
            }
        }
    }

    public void setStateMotion(Vec vec) {
        currentStateMotion = vec;
    }

    public Vec getCurrentStateMotion() {
        return currentStateMotion;
    }

    public enum Vec {
        UP(Input.Keys.W), DOWN(Input.Keys.S), LEFT(Input.Keys.A), RIGHT(Input.Keys.D), NONE(0);

        public final int key;

        Vec(int key) {
            this.key = key;
        }
    }

    private Fire currentStateFire = Fire.NONE;

    private void updateStateFire() {
        switch (currentStateFire) {
            case NONE: /* NONE */
                break;
            case AIR:
                defaultAI.AIR();
                break;
            case BULLET:
                defaultAI.BULLET();
                break;
        }
    }

    public void setStateFire(Fire fire) {
        currentStateFire = fire;
    }

    public Fire getCurrentStateFire() {
        return currentStateFire;
    }

    public enum Fire {
        BULLET(Input.Keys.NUMPAD_1), AIR(Input.Keys.NUMPAD_3), NONE(0);

        public final int key;

        Fire(int key) {
            this.key = key;
        }
    }

    @Override
    protected void updateMove() {
        MainTerrain.getCurrentTerrain().distance += speed;
        super.updateMove();
    }

    public void doRepair() {
        if (gameStage.tankUser.HP != gameStage.tankUser.HPBackup)
            if (WeaponData.fix > 0) {
                gameStage.tankUser.HP = gameStage.tankUser.HPBackup;
                WeaponData.fix -= 1;
                SoundLoader.getInstance().getRepairPickup().play(Settings.volumeEffect);
            } else {
                PanelStage.getInstance().addToast("Рем. комплект закончился");
            }
        else
            PanelStage.getInstance().addToast("Танк не нуждаеться в ремонте");
    }

    public void enterHangar() {
        if (gameStage.worldBuilds[(int) getX(Align.center)][(int) getY(Align.center)] != null) {
            StoreStage.getInstance().show();
        } else {
            PanelStage.getInstance().addToast("Вернитесь на базу!");
        }
    }

    public class UserAI extends DefaultAI {
        private float lastX = Float.NaN, lastY = Float.NaN;
        private int stuckFrames = 0;

        @Override
        public void update() {
            // Watchdog: commanded to move, not turning, but position has
            // not changed for 0.5s (blocked short of the goal cell) ->
            // re-sync goal to the current cell so turning works again
            // instead of the tank freezing forever.
            float cx = getX(Align.center), cy = getY(Align.center);
            if (currentStateMotion != Vec.NONE && !rotate
                    && cx == lastX && cy == lastY) {
                if (++stuckFrames > 30) {
                    syncGoalToCell();
                    stuckFrames = 0;
                }
            } else {
                stuckFrames = 0;
            }
            lastX = cx;
            lastY = cy;
            weapon = Settings.TankUserSettings.bullet_type;

            if (isOnBlock()) {
                updateDirection();
                detectGround();

                if (isRiding)
                    stepWithoutTurn();
            } else {
                updateMove();
            }
        }
    }
}
