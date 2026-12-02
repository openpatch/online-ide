import * as PIXI from 'pixi.js';
import { beforeEach, expect, test } from 'vitest';
// the interpreter and compiler first, as the other scratch tests do
import '../compiler/common/interpreter/Interpreter';
import { JavaCompiler } from '../compiler/java/JavaCompiler';
import { JavaLibraryManager } from '../compiler/java/runtime/JavaLibraryManager';
import { CompilerFile } from '../compiler/common/module/CompilerFile';
import { bindKeys, resetActions, updateActions } from '../compiler/java/runtime/graphics/scratch/ScratchActionsState';
import {
    REPEAT_AFTER, REPEAT_EVERY, ScratchButtonClass, ScratchChoiceClass, ScratchSliderClass, ScratchWidgetClass,
    focusOf, updateUiFocus,
} from '../compiler/java/runtime/graphics/scratch/ScratchUiClasses';
import {
    activeScratchStage, beginScratchStages, closeScratchPauseMenu, pauseScratchStageWith, registerScratchStage,
    scratchStagePausedUnder, setActiveScratchStage,
} from '../compiler/java/runtime/graphics/scratch/ScratchStages';

/**
 * The browser port of the ui extension (org.openpatch.scratch.ui) and of
 * Stage.pauseWith, checked against the desktop's UiTest and PauseMenuTest.
 */

test('a program with widgets and a pause menu compiles, with and without import', async () => {
    const logged: string[] = [];
    const log = console.log;
    console.log = (...args: any[]) => { logged.push(args.join(' ')); };
    try {
        for (const withImport of [true, false]) {
            const compiler = new JavaCompiler();
            const libraries = new JavaLibraryManager();
            libraries.addLibraries('scratch');
            libraries.addLibrariesToCompiler(compiler);
            const file = new CompilerFile('Main.java');
            file.setText(`
${withImport ? 'import org.openpatch.scratch.ui.*;' : ''}
class Menu extends Stage {
  Menu() {
    Button resume = new Button("Resume") {
      public void whenPressed() { Window.getInstance().getStage().close(); }
    };
    Slider music = new Slider("Music", 0, 100, 50) {
      public void whenChanged(double value) { Window.getInstance().setMusicVolume(value); }
    };
    Toggle full = new Toggle("Fullscreen", false) {
      public void whenChanged(boolean on) { }
    };
    Choice level = new Choice("Level", "Easy", "Hard") {
      public void whenChanged(String option) { }
    };
    music.setStep(10); full.setOn(true); level.setSelected("Hard");
    resume.setLabel(level.getSelected() + level.getIndex() + music.getValue() + full.isOn());
    resume.setBackgroundColor(new Color(10, 10, 10, 200)); resume.setEnabled(resume.isEnabled());
    this.add(resume); this.add(music); this.add(full); this.add(level);
    resume.focus();
    boolean f = resume.isFocused();
    Stage paused = this.getPausedStage();
  }
}
void main() {
  Window w = new Window(320, 200); Stage s = new Stage(); w.setStage(s);
  s.pauseWith(new Menu());
}`);
            compiler.setFiles([file]);
            const executable = await compiler.compileIfDirty();
            const errors = executable?.getAllErrors().filter(error => error.level === 'error') ?? [];
            expect(errors.map(e => e.message + ' @' + e.range?.startLineNumber), withImport ? 'with import' : 'without import').toEqual([]);
        }
    } finally {
        console.log = log;
    }
    expect(logged.filter(line => line.includes('should have identifier')), 'declared method names').toEqual([]);
});

// ---- focus, on widgets that only need their position and size ----

type Fake = ScratchWidgetClass & { pressed: number, changes: any[] };

function widget<T extends ScratchWidgetClass>(proto: T, stage: any, x: number, y: number, extra: object = {}): Fake {
    const w: any = Object.create(proto);
    Object.assign(w, {
        label: 'w', enabled: true, stage, pressed: 0, changes: [],
        _getX: () => x, _getY: () => y, _getSpriteWidth: () => 200, _getSpriteHeight: () => 40,
        _isVisibleScratch: () => true,
        _mj$whenPressed$void$: () => { w.pressed++; },
        _mj$whenChanged$void$double: (_t: any, _cb: any, v: number) => w.changes.push(v),
        _mj$whenChanged$void$String: (_t: any, _cb: any, v: any) => w.changes.push(v.value),
        ...extra,
    });
    stage.sprites.push(w);
    return w;
}

let stage: any;
let top: Fake, middle: Fake, bottom: Fake;
const down = new Set<string>();
const run = (_name: string, call: (t: any) => void) => call({});

/** One batch: the actions, then the focus. */
function batch(mice: any[] = []) {
    updateActions({ keys: ['UP', 'DOWN', 'LEFT', 'RIGHT', 'ENTER'], keyDown: k => down.has(k), mouseDown: () => false, buttons: [], axes: [] });
    updateUiFocus(stage, mice, run);
}

function tap(key: string) {
    down.add(key); batch(); down.delete(key); batch();
}

beforeEach(() => {
    resetActions();
    down.clear();
    stage = { sprites: [] };
    bottom = widget(ScratchButtonClass.prototype, stage, 0, -100);
    top = widget(ScratchButtonClass.prototype, stage, 0, 100);
    middle = widget(ScratchButtonClass.prototype, stage, 0, 0);
});

test('the first press focuses the top widget, then the focus moves and wraps', () => {
    tap('DOWN');
    expect(focusOf(stage).focused).toBe(top);
    tap('DOWN');
    expect(focusOf(stage).focused).toBe(middle);
    tap('DOWN');
    tap('DOWN');
    expect(focusOf(stage).focused).toBe(top);
    tap('UP');
    expect(focusOf(stage).focused).toBe(bottom);
    expect(focusOf(stage).visible).toBe(true);
});

test('a held direction repeats', () => {
    focusOf(stage).focused = middle;
    down.add('DOWN');
    for (let i = 0; i < REPEAT_AFTER + REPEAT_EVERY; i++) batch();
    expect(focusOf(stage).focused).toBe(top);
});

test('enter and the mouse press buttons; pointing focuses and hides the ring', () => {
    focusOf(stage).focused = middle;
    tap('ENTER');
    batch([{ kind: 'move', x: 10, y: -100 }]);
    expect(focusOf(stage).focused).toBe(bottom);
    expect(focusOf(stage).visible).toBe(false);
    batch([{ kind: 'press', x: 10, y: -100 }, { kind: 'release', x: 10, y: -100 }, { kind: 'press', x: 300, y: 0 }]);
    expect([top.pressed, middle.pressed, bottom.pressed]).toEqual([0, 1, 1]);
});

test('sliders and choices change with left, right and dragging', () => {
    const slider = widget(ScratchSliderClass.prototype, stage, 0, -160, { min: 0, max: 100, value: 50, stepSize: 5 });
    focusOf(stage).focused = slider;
    tap('RIGHT'); tap('LEFT'); tap('LEFT');
    expect((slider as any).value).toBe(45);
    // the fake is 200 wide: its bar runs from x 4 to 100 - 16
    batch([{ kind: 'press', x: 100 - 16, y: -160 }, { kind: 'move', x: 4, y: -160 }, { kind: 'release', x: 4, y: -160 }]);
    expect((slider as any).value).toBe(0);
    expect(slider.changes).toEqual([55, 50, 45, 100, 0]);
    expect(slider.labelText()).toBe('w: 0');

    const choice = widget(ScratchChoiceClass.prototype, stage, 0, 200, { options: ['Easy', 'Hard'], index: 0 });
    focusOf(stage).focused = choice;
    tap('RIGHT'); tap('RIGHT');
    expect(choice.changes).toEqual(['Hard', 'Easy']);
    expect(choice.labelText()).toBe('w:  < Easy >');
});

// ---- pause menus ----

class FakeStage {
    scratchLayers = { root: new PIXI.Container() };
    log: string[] = [];
    _activate() { this.log.push('on'); }
    _deactivate() { this.log.push('off'); }
}

function world(): any {
    const children: any[] = [];
    return {
        width: 480, height: 360,
        app: {
            stage: {
                children,
                addChild: (c: any) => { children.push(c); return c; },
                addChildAt: (c: any, i: number) => { children.splice(i, 0, c); return c; },
            },
            ticker: { add: () => { }, remove: () => { } },
        },
    };
}

test('a pause menu runs over the paused stage until it closes; another stage ends both', () => {
    const w = world();
    beginScratchStages(w);
    const level = new FakeStage(), menu = new FakeStage(), title = new FakeStage();
    registerScratchStage(level);
    expect(pauseScratchStageWith(menu, level as any)).toBe('Only the stage on screen can be paused.');
    expect(pauseScratchStageWith(level, menu)).toBeUndefined();
    expect(activeScratchStage()).toBe(menu);
    expect(scratchStagePausedUnder(menu)).toBe(level);
    expect(w.app.stage.children[0]).toBe(level.scratchLayers.root);  // the paused picture stays, below
    expect(level.scratchLayers.root.visible).toBe(true);
    expect(pauseScratchStageWith(menu, new FakeStage())).toBe('A pause menu is open already.');
    expect(pauseScratchStageWith(menu, menu)).toBe('pauseWith needs another stage as the menu.');

    closeScratchPauseMenu(menu);
    expect(activeScratchStage()).toBe(level);
    expect(scratchStagePausedUnder(menu)).toBeUndefined();
    expect(level.log).toEqual(['on', 'off', 'on']);

    pauseScratchStageWith(level, menu);
    setActiveScratchStage(title);
    expect(activeScratchStage()).toBe(title);
    expect(scratchStagePausedUnder(title)).toBeUndefined();
    expect(level.scratchLayers.root.visible).toBe(false);
    closeScratchPauseMenu(menu); // no menu any more
    expect(activeScratchStage()).toBe(title);
});
