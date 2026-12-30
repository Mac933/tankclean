package com.tanchiki.libgdx.stage;

import com.badlogic.gdx.Gdx;
import com.badlogic.gdx.graphics.Color;
import com.badlogic.gdx.graphics.Pixmap;
import com.badlogic.gdx.graphics.Texture;
import com.badlogic.gdx.graphics.g2d.GlyphLayout;
import com.badlogic.gdx.graphics.g2d.NinePatch;
import com.badlogic.gdx.math.Interpolation;
import com.badlogic.gdx.scenes.scene2d.Actor;
import com.badlogic.gdx.scenes.scene2d.InputEvent;
import com.badlogic.gdx.scenes.scene2d.Stage;
import com.badlogic.gdx.scenes.scene2d.Touchable;
import com.badlogic.gdx.scenes.scene2d.actions.Actions;
import com.badlogic.gdx.scenes.scene2d.ui.*;
import com.badlogic.gdx.scenes.scene2d.utils.ClickListener;
import com.badlogic.gdx.scenes.scene2d.utils.NinePatchDrawable;
import com.badlogic.gdx.scenes.scene2d.utils.TextureRegionDrawable;
import com.badlogic.gdx.utils.Align;
import com.kotcrab.vis.ui.widget.ScrollableTextArea;
import com.kotcrab.vis.ui.widget.VisSlider;
import com.kotcrab.vis.ui.widget.VisTable;
import com.kotcrab.vis.ui.widget.VisTextField;
import com.tanchiki.libgdx.util.*;

import java.util.Date;
import java.util.HashMap;
import java.util.Map;

public class MenuStage extends Stage {
    private static MenuStage menuStage = null;

    public static MenuStage getInstance() {
        if (menuStage == null) menuStage = new MenuStage();
        return menuStage;
    }

    private Texture intro = new Texture("texture/ui/intro_logo.png");

    private Table viewRoot;

    private MenuStage() {
        MenuStage.menuStage = this;

        viewRoot = new Table();
        viewRoot.setSize(getWidth(), getHeight());
        viewRoot.setPosition(0, 0);

        addActor(viewRoot);

        Pixmap pix = new Pixmap(100, 100, Pixmap.Format.RGBA8888);
        pix.setColor(Color.BLACK);
        pix.fill();
        Image background = new Image(new Texture(pix));
        background.setSize(Gdx.graphics.getWidth(), Gdx.graphics.getHeight());
        background.setPosition(0, 0);
        addActor(background);
        background.addAction(Actions.color(new Color(0, 0, 0, 0), 1f, Interpolation.fade));
        background.setTouchable(Touchable.disabled);

        Image imgIntro = new Image(intro);
        imgIntro.setSize(getWidth() * 0.25f, (getWidth() * 0.25f * imgIntro.getHeight() / imgIntro.getWidth()));
        imgIntro.setPosition(Gdx.graphics.getWidth() / 2f, Gdx.graphics.getHeight() / 2f, Align.center);
        imgIntro.addAction(Actions.moveTo(imgIntro.getX(), getHeight() - imgIntro.getHeight(), 1f, Interpolation.fade));
        addActor(imgIntro);
        // Menu/settings panel always above the logo: the tall settings
        // panel reaches the top and the logo must not overlap it.
        viewRoot.toFront();

        MenuButtons menuButtons = new MenuButtons(viewRoot);
        menuButtons.show();
    }

    private static class Background extends Table {
        public Background() {
            setSize(Gdx.graphics.getWidth(), Gdx.graphics.getHeight());
            setPosition(0, 0);
            setBackground(new TextureRegionDrawable(new Texture("texture/ui/index.jpg")));
        }
    }

    private static class MenuButtons extends ViewTable {
        private String[] names = {
                "В бой",
                "Настройки",
                "Об игре",
                "Помощь",
                "Выход"
        };

        public MenuButtons(Table root) {
            super(root);
            setBackground(new NinePatchDrawable(new NinePatch(TextureLoader.getInstance().getIcons()[0][14], 4, 4, 4, 4)));

            put(3, new HelpView(root, this));
            put(2, new AboutView(root, this));
            put(1, new SettingsView(root, this));
            init(names, new ViewTable.Listener() {
                @Override
                public void run(int idx) {
                    switch (idx) {
                        case 0:
                            SavePreferences.getInstance().reset();
                            GameStage.getInstance().startLevel(1);
                            Settings.pause = false;
                            break;
                        case 4:
                            System.exit(0);
                            break;
                        default:
                            super.run(idx);
                    }
                }
            });
        }
    }

    public static class SettingsView extends ViewTable {
        // true when opened from pause during a game: panel stays open while
        // the tank can be driven (live test of the speed sliders).
        public static boolean liveMode = false;

        private interface Apply { void run(float v); }

        // Yellow slider, tiny step: knob follows the finger smoothly.
        // No ScrollPane anywhere in settings anymore: touching a slider
        // kept scrolling the list on Maks's phone through v6.8-v7.0, so
        // settings are now a fixed two-column grid, everything visible.
        private VisSlider yellowSlider(float min, float max, float value,
                                       final boolean applyOnDrag, final Apply apply) {
            final VisSlider s = new VisSlider(min, max, 0.001f, false);
            s.setColor(1f, 0.85f, 0.05f, 1f);
            s.setValue(value);
            s.addListener(new ClickListener() {
                @Override public void clicked(InputEvent e, float x, float y) {
                    if (applyOnDrag) apply.run(s.getValue());
                }
                @Override public void touchDragged(InputEvent e, float x, float y, int pointer) {
                    if (applyOnDrag) apply.run(s.getValue());
                }
                @Override public void touchUp(InputEvent e, float x, float y, int pointer, int button) {
                    super.touchUp(e, x, y, pointer, button);
                    apply.run(s.getValue());
                    SavePreferences.getInstance().saveSettings();
                }
            });
            return s;
        }

        private int col = 0;
        private void item(Table grid, String name, Actor control) {
            Table cell = new Table();
            cell.setTouchable(Touchable.childrenOnly);
            Label l = new Label(name, new Label.LabelStyle(FontLoader.f24, Color.WHITE));
            l.setTouchable(Touchable.disabled);
            cell.add(l).center().padBottom(2).row();
            cell.add(control).width(Gdx.graphics.getWidth() * 0.27f).center();
            grid.add(cell).pad(5, 14, 5, 14).center();
            if (++col >= 2) { col = 0; grid.row(); }
        }

        private void closeSettings() {
            SavePreferences.getInstance().saveSettings();
            if (liveMode) {
                liveMode = false;
                hide();
                if (parent != null) parent.restoreInRoot();
                Settings.pauseView = false;
                Settings.pause = false;
            } else if (parent != null) {
                hide();
                parent.show();
            }
        }

        public SettingsView(Table root, ViewTable parent) {
            super(root, parent);
            // Only controls catch touches; gaps pass through to the
            // joystick so live testing never loses the finger.
            setTouchable(Touchable.childrenOnly);
            put(0, parent);
            setBackground(new NinePatchDrawable(new NinePatch(TextureLoader.getInstance().getIcons()[0][14], 4, 4, 4, 4)));

            TextButton closeButton = new TextButton("\u2715 Закрыть", buttonStyle);
            closeButton.addListener(new ClickListener() {
                @Override public void clicked(InputEvent e, float x, float y) { closeSettings(); }
            });
            add(closeButton).pad(4).center().width(Gdx.graphics.getWidth() / 4f).row();

            Table grid = new Table();
            grid.setTouchable(Touchable.childrenOnly);

            item(grid, "Музыка", yellowSlider(0, 1, Settings.volumeMusic, true, new Apply() {
                public void run(float v) {
                    Settings.volumeMusic = v;
                    MusicLoader.getInstance().setVolume(v);
                }
            }));
            item(grid, "Эффекты", yellowSlider(0, 1, Settings.volumeEffect, true, new Apply() {
                public void run(float v) { Settings.volumeEffect = v; }
            }));
            // Zoom/button size relayout: apply on release only.
            item(grid, "Масштаб", yellowSlider(1, 4, Settings.zoom, false, new Apply() {
                public void run(float v) {
                    Settings.zoom = v;
                    GameStage.getInstance().cam.zoom = 1f / Settings.zoom;
                    GameStage.getInstance().cam.update();
                }
            }));
            final TextButton skinButton = new TextButton(
                    Settings.TANK_SKIN_NAMES[Settings.tankSkin], buttonStyle);
            skinButton.addListener(new ClickListener() {
                @Override public void clicked(InputEvent e, float x, float y) {
                    Settings.tankSkin = (Settings.tankSkin + 1) % Settings.TANK_SKIN_NAMES.length;
                    skinButton.setText(Settings.TANK_SKIN_NAMES[Settings.tankSkin]);
                    SavePreferences.getInstance().saveSettings();
                    if (GameStage.getInstance().tankUser != null)
                        GameStage.getInstance().tankUser.applySkin();
                }
            });
            item(grid, "Скин танка", skinButton);
            final TextButton controlButton = new TextButton(
                    Settings.CONTROL_NAMES[Settings.controlType], buttonStyle);
            controlButton.addListener(new ClickListener() {
                @Override public void clicked(InputEvent e, float x, float y) {
                    Settings.controlType = (Settings.controlType + 1) % Settings.CONTROL_NAMES.length;
                    controlButton.setText(Settings.CONTROL_NAMES[Settings.controlType]);
                    SavePreferences.getInstance().saveSettings();
                }
            });
            item(grid, "Управление", controlButton);
            item(grid, "Размер кнопок", yellowSlider(0.7f, 1.4f, Settings.controlScale, false, new Apply() {
                public void run(float v) { Settings.controlScale = v; }
            }));
            item(grid, "Прозрачность кнопок", yellowSlider(0.35f, 1f, Settings.controlOpacity, true, new Apply() {
                public void run(float v) { Settings.controlOpacity = v; }
            }));
            item(grid, "Скорость поворота танка", yellowSlider(0.5f, 2f, Settings.tankTurnSpeed, true, new Apply() {
                public void run(float v) { Settings.tankTurnSpeed = v; }
            }));
            item(grid, "Скорость движения танка", yellowSlider(0.5f, 2f, Settings.tankMoveSpeed, true, new Apply() {
                public void run(float v) { Settings.tankMoveSpeed = v; }
            }));
            item(grid, "Скорость пули", yellowSlider(0.5f, 2f, Settings.bulletSpeed, true, new Apply() {
                public void run(float v) { Settings.bulletSpeed = v; }
            }));
            item(grid, "Размер танка", yellowSlider(0.6f, 1.6f, Settings.tankSize, true, new Apply() {
                public void run(float v) { Settings.tankSize = v; }
            }));
            item(grid, "Качество травы", yellowSlider(0.5f, 2f, Settings.grassQuality, true, new Apply() {
                public void run(float v) { Settings.grassQuality = v; }
            }));

            add(grid).pad(2).center().row();

            TextButton backButton = new TextButton("Назад", buttonStyle);
            backButton.addListener(new ClickListener() {
                @Override public void clicked(InputEvent e, float x, float y) { closeSettings(); }
            });
            add(backButton).pad(4).center().width(Gdx.graphics.getWidth() / 4f).row();
        }
    }

    public static class AboutView extends ViewTable {
        private String[] names = {
                "Назад"
        };

        public AboutView(Table root, ViewTable parent) {
            super(root, parent);
            setBackground(new NinePatchDrawable(new NinePatch(TextureLoader.getInstance().getIcons()[0][14], 4, 4, 4, 4)));
            put(0, parent);
            label("Tankzors Pro (c) 2020");
            label("Version 1.4 Alpha");
            label("");
            label("programmed by: Shovkan Bogdan");
            label("");
            label("My Telegram: @CM_13");
            addSeparator();
            init(names);
        }
    }

    private static class LevelsMenu extends ViewTable {
        private String[] names = {
                "Продолжить",
                "Новая игра",
                "Загрузить игру",
                /*"Сетевой режим",*/
                "Назад"
        };

        public LevelsMenu(Table root, ViewTable parent) {
            super(root, parent);
            setBackground(new NinePatchDrawable(new NinePatch(TextureLoader.getInstance().getIcons()[0][14], 4, 4, 4, 4)));
            put(2, new LoadMenu(root, this));
            //put(3, new NetworkMenu(root, this));
            put(names.length - 1, parent);
            init(names, new ViewTable.Listener() {
                @Override
                public void run(int idx) {
                    switch (idx) {
                        case 0:
                            if (GameStage.next_level > MapsDatabase.getInstance().getSize() - 2) {
                                AboutStage.getInstance().showEndGame();
                            } else {
                                SavePreferences.getInstance().loadContinues();
                                GameStage.getInstance().startLevel(GameStage.next_level + 1);
                                Settings.pause = true;
                                AboutStage.getInstance().show();
                            }
                            break;
                        case 1:
                            SavePreferences.getInstance().reset();
                            GameStage.getInstance().startLevel(GameStage.next_level + 1);
                            Settings.pause = true;
                            AboutStage.getInstance().show();
                            break;
                        default:
                            super.run(idx);
                    }
                }
            });
        }
    }

    public static class HelpView extends ViewTable {
        private String[] names = {
                "Назад"
        };

        public HelpView(Table root, ViewTable parent) {
            super(root, parent);
            setBackground(new NinePatchDrawable(new NinePatch(TextureLoader.getInstance().getIcons()[0][14], 4, 4, 4, 4)));
            put(0, parent);
            String s = "#f    Игра. ~Тут все просто: нужно ездить на танке и выполнять задания, которые даются перед миссиями. Уничтожая вражеские танчики и пушки вы зарабатываете «монеты», которые можно потратить в мастерской (чем мощнее вражеская техника, тем больше монет вы за ее уничтожение получаете, вот). И еще: в конце каждой миссии вы получаете дополнительный процент к заработанной сумме. Этот процент можно увеличить в мастерской в разделе исследований. ~#f    Мастерская. ~Здесь на заработанные монеты можно модернизировать танк, покупая новое оружие. Но для покупки новых типов оружия надо сначала провести исследования, используя «звёзды», собранные во время игры. ~Учтите, чем больший остаток монет у вас будет после модернизации танка, тем больший процент вы получите в конце следующей миссии. Старайтесь экономить в начале игры, тогда в последующих уровнях вы будете гораздо богаче. ~~В мастерскую можно попасть во время игры вернувшись на базу (желтый квадрат). ~~#f    Сохранение игры. ~После каждого пройденного уровня игра автоматически сохраняется. Игру можно загрузить, выбрав пункт 'Продолжить' или 'Загрузить игру'.  ~~~И, наконец, самое главное: старайтесь играть с интересом, сосредоточившись на игре, чтобы вас при этом ничего не отвлекало. Крайне желательно перед началом игры быть в умиротворенном расположении духа. Или наоборот. Впрочем, это все не обязательно - противник постарается вас развлечь в любом случае!";
            ViewTable table = new ViewTable(null, null);
            table.area(FontLoader.format(s));
            ScrollPane scroll = new ScrollPane(table);
            scroll.setScrollingDisabled(true, false);
            add(scroll).pad(2).center().size(Gdx.graphics.getWidth() / 2f, Gdx.graphics.getHeight() / 2f).row();
            addSeparator();
            init(names);
        }
    }

    private static class LoadMenu extends ViewTable {
        private String[] names = {
                "Назад"
        };
        private ViewTable table;

        public LoadMenu(Table root, ViewTable parent) {
            super(root, parent);
            setBackground(new NinePatchDrawable(new NinePatch(TextureLoader.getInstance().getIcons()[0][14], 4, 4, 4, 4)));
            put(0, parent);
            table = new ViewTable(null, null);

            ScrollPane scroll = new ScrollPane(table);
            scroll.setScrollingDisabled(true, false);
            add(scroll).pad(2).center().width(Gdx.graphics.getWidth() / 3f).maxHeight(Gdx.graphics.getHeight() / 2f).row();
            addSeparator();
            init(names);
        }

        private void createList() {
            table.clear();
            table.button(new Date().toLocaleString(), new ClickListener() {
                @Override
                public void clicked(InputEvent event, float x, float y) {
                    SavePreferences.getInstance().load(0);
                    GameStage.getInstance().startLevel(GameStage.next_level + 1);
                    Settings.pause = true;
                    AboutStage.getInstance().show();
                }
            });
        }

        @Override
        public void show() {
            super.show();
            createList();
        }
    }

    private static class NetworkMenu extends ViewTable {
        private String[] names = {
                "Создать сервер",
                "Подключится к серверу",
                "Назад"
        };

        public NetworkMenu(Table root, ViewTable parent) {
            super(root, parent);
            setBackground(new NinePatchDrawable(new NinePatch(TextureLoader.getInstance().getIcons()[0][14], 4, 4, 4, 4)));
            put(1, new ConnectMenu(root, this));
            put(0, new CreateServerMenu(root, this));
            put(names.length - 1, parent);
            init(names);
        }

        private class ConnectMenu extends ViewTable {
            private final String[] names = {
                    "Назад"
            };

            ConnectMenu(Table root, ViewTable parent) {
                super(root, parent);
                setBackground(new NinePatchDrawable(new NinePatch(TextureLoader.getInstance().getIcons()[0][14], 4, 4, 4, 4)));
                Label.LabelStyle labelStyle = new Label.LabelStyle(FontLoader.f24, Color.WHITE);
                TextField.TextFieldStyle textFieldStyle = new TextField.TextFieldStyle(FontLoader.f24, Color.WHITE, null, null, new NinePatchDrawable(new NinePatch(TextureLoader.getInstance().getIcons()[0][14], 4, 4, 4, 4)));
                add(new Label("IP", labelStyle));
                add(new TextField("127.0.0.1", textFieldStyle)).fill().row();
                add(new Label("Port", labelStyle));
                add(new TextField("5123", textFieldStyle)).fill().row();
                put(names.length - 1, parent);
                button("Connect", new ClickListener() {
                    @Override
                    public void clicked(InputEvent event, float x, float y) {

                    }
                });
                addSeparator().fill();
                init(names);
                pack();
            }
        }

        private class CreateServerMenu extends ViewTable {
            CreateServerMenu(Table root, ViewTable parent) {
                super(root, parent);

            }
        }
    }

    public static class ViewTable extends VisTable {
        public static final String SEPARATOR = "SEP";
        public ViewTable parent = null;
        public Table viewRoot = null;
        public Map<Integer, ViewTable> mapping = new HashMap<>();
        public ViewTable lastView = this;
        public TextButton.TextButtonStyle buttonStyle = new TextButton.TextButtonStyle(
                null,
                new TextureRegionDrawable(new Texture("texture/ui/billet.png")),
                null,
                FontLoader.f30);
        public Label.LabelStyle labelStyle = new Label.LabelStyle(FontLoader.f30, Color.WHITE);
        public TextArea.TextFieldStyle areaStyle = new TextArea.TextFieldStyle(FontLoader.f30, Color.WHITE, null, null, null);

        public ViewTable(Table viewRoot) {
            this(viewRoot, null);
        }

        public ViewTable(Table viewRoot, ViewTable parent) {
            this.viewRoot = viewRoot;
            this.parent = parent;
        }

        public void init(final String[] names) {
            init(names, new Listener());
        }

        public void init(final String[] names, final Listener click) {
            for (int i = 0; i < names.length; i++) {
                final int idx = i;
                String name = names[i];
                switch (name) {
                    case SEPARATOR:
                        addSeparator();
                        break;
                    default:
                        button(name, new ClickListener() {
                            @Override
                            public void clicked(InputEvent e, float x, float y) {
                                click.run(idx);
                            }
                        });
                }
            }
        }

        public void button(String name, ClickListener l) {
            TextButton button = new TextButton(name, buttonStyle);
            button.addListener(l);
            add(button).pad(2).center().fillX().row();
        }

        public void area(String name) {
            VisTextField.VisTextFieldStyle style = new ScrollableTextArea.VisTextFieldStyle(FontLoader.f30, Color.WHITE, null, null, null);
            ScrollableTextArea label = new ScrollableTextArea(name, style);
            float areaWidth = Gdx.graphics.getWidth() / 2f;
            GlyphLayout layout = new GlyphLayout(FontLoader.f30, name, Color.WHITE, areaWidth, 5, true);

            label.setTouchable(Touchable.disabled);
            add(label).center().size(layout.width, layout.height + FontLoader.f30.getCapHeight()).row();
        }

        public void label(String name) {
            Label label = new Label(name, labelStyle);
            add(label).pad(2).center().row();
        }

        public void show() {
            lastView = this;
            setVisible(true);
            getColor().a = 1f;
            if (getParent() == null) {
                viewRoot.clearChildren();
                viewRoot.center().add(this).row();
            }
            viewRoot.clearActions();
            viewRoot.setX((viewRoot.getWidth() - getWidth()) / -2f - getWidth());
            viewRoot.setY(0);
            viewRoot.addAction(Actions.moveTo(0, 0, 0.3f, Interpolation.fade));
        }

        /** Put this view back into the root without animation (for the
         *  pause menu after live settings close over the running game). */
        public void restoreInRoot() {
            lastView = this;
            setVisible(true);
            getColor().a = 1f;
            viewRoot.clearActions();
            viewRoot.setPosition(0, 0);
            if (getParent() == null) {
                viewRoot.clearChildren();
                viewRoot.center().add(this).row();
            }
        }

        public void hide() {
            remove();
        }

        public void put(int idx, ViewTable view) {
            mapping.put(idx, view);
        }

        public ViewTable get(int idx) {
            return mapping.get(idx);
        }

        public class Listener {
            public void run(int idx) {
                ViewTable view = mapping.get(idx);

                if (view != null) {
                    lastView.hide();
                    view.show();
                }
            }
        }
    }
}
