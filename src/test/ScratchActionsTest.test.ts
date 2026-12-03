import { beforeEach, expect, test } from 'vitest';
// the interpreter and compiler first, as the other scratch tests do: importing
// the runtime classes on their own runs into an import cycle
import '../compiler/common/interpreter/Interpreter';
import { JavaCompiler } from '../compiler/java/JavaCompiler';
import { JavaLibraryManager } from '../compiler/java/runtime/JavaLibraryManager';
import { CompilerFile } from '../compiler/common/module/CompilerFile';
import * as PIXI from 'pixi.js';
import {
    ActionInputs, actionPressed, actionValue, bindAxes, bindButtons, bindKeys, bindingName, chosenLines,
    isRebinding, isUsingGamepad, rebind, resetActions, resetBindings, updateActions, useChosenLines,
} from '../compiler/java/runtime/graphics/scratch/ScratchActionsState';
import { useGamepadSource } from '../compiler/java/runtime/graphics/scratch/ScratchGamepadState';
import { ScratchRuntimeManager } from '../compiler/java/runtime/graphics/scratch/ScratchRuntimeManager';
import { ThreadState } from '../compiler/common/interpreter/ThreadState';

/**
 * The browser port of the actions extension (org.openpatch.scratch.actions),
 * checked against the desktop's ActionsTest: the same bindings, edges,
 * hysteresis, rebinding and names.
 */

const A = 0, B = 1, LEFT_STICK_LEFT = 2;

let down = new Set<string>();
let buttons: boolean[] = [];
let axes: number[] = [];

function inputs(): ActionInputs {
    return {
        keys: ['SPACE', 'W', 'K', 'J', 'ESCAPE', 'ENTER', 'LEFT', 'RIGHT', 'DOWN'],
        keyDown: key => down.has(key),
        mouseDown: () => false,
        buttons, axes,
    };
}

/** One batch, and which actions started or ended in it. */
function batch(): string[] {
    return updateActions(inputs()).map(c => (c.pressed ? 'pressed ' : 'released ') + c.action);
}

function key(name: string, isDown: boolean) {
    if (isDown) down.add(name); else down.delete(name);
    return batch();
}

beforeEach(() => {
    resetActions();
    down = new Set();
    buttons = new Array(14).fill(false);
    axes = new Array(10).fill(0);
    bindKeys('jump', ['SPACE', 'W']);
    bindButtons('jump', [A]);
    bindKeys('left', ['LEFT']);
    bindAxes('left', [LEFT_STICK_LEFT]);
    bindKeys('right', ['RIGHT']);
});

test('a program with the actions extension compiles, with and without import', async () => {
    for (const withImport of [true, false]) {
        const compiler = new JavaCompiler();
        const libraries = new JavaLibraryManager();
        libraries.addLibraries('scratch');
        libraries.addLibrariesToCompiler(compiler);
        const file = new CompilerFile('Main.java');
        file.setText(`
${withImport ? 'import org.openpatch.scratch.actions.*;\nimport org.openpatch.scratch.gamepad.*;' : ''}
class Player extends Sprite implements ActionListener {
  public void run() {
    this.changeX(5 * Actions.getAxis("left", "right"));
    if (Actions.isPressed("jump") && !Actions.isRebinding()) {
      this.say(Actions.getBindingName("jump") + Actions.getValue("jump") + Actions.isUsingGamepad());
    }
  }
  public void whenActionPressed(String action) {
    if (action.equals("rebind")) { Actions.rebind("jump"); }
  }
  public void whenActionReleased(String action) {
    if (action.equals("rebind")) { boolean saved = Actions.saveBindings("org.example.game"); }
  }
}
void main() {
  Actions.bind("jump", KeyCode.SPACE, KeyCode.W);
  Actions.bind("jump", GamepadButton.A);
  Actions.bind("left", GamepadAxis.LEFT_STICK_LEFT, GamepadAxis.LEFT_TRIGGER);
  Actions.bind("shoot", MouseCode.LEFT);
  Actions.bind("rebind", KeyCode.R);
  boolean loaded = Actions.loadBindings("org.example.game");
  Actions.cancelRebind(); Actions.resetBindings(); Actions.unbind("shoot");
  Window w = new Window(320,200); Stage s = new Stage(); w.setStage(s);
  s.add(new Player());
}`);
        compiler.setFiles([file]);
        const executable = await compiler.compileIfDirty();
        expect(executable?.getAllErrors().filter(error => error.level === 'error'), withImport ? 'with import' : 'without import').toEqual([]);
    }
});

test('keys and buttons press their action once, and the menu actions exist', () => {
    // the menu actions come first, as on the desktop
    expect(key('SPACE', true)).toEqual(['pressed ui_accept', 'pressed jump']);
    buttons[A] = true;
    expect(batch()).toEqual([]);           // two inputs on one action press it once
    expect(key('SPACE', false)).toEqual([]);   // A holds both jump and ui_accept
    expect(actionPressed('jump')).toBe(true);
    buttons[A] = false;
    expect(batch()).toEqual(['released ui_accept', 'released jump']);
    buttons[B] = true;
    batch();
    expect(actionPressed('ui_back')).toBe(true);
});

test('sticks are analog and press at half-way without flickering', () => {
    axes[LEFT_STICK_LEFT] = 0.3; batch();
    expect(actionValue('left')).toBeCloseTo(0.3);
    expect(actionPressed('left')).toBe(false);
    axes[LEFT_STICK_LEFT] = 0.8; batch();
    expect(actionPressed('left')).toBe(true);
    axes[LEFT_STICK_LEFT] = 0.45; batch();
    expect(actionPressed('left')).toBe(true);
    axes[LEFT_STICK_LEFT] = 0.3; batch();
    expect(actionPressed('left')).toBe(false);
});

test('binding names follow the device in use', () => {
    expect(bindingName('jump')).toBe('Space');
    expect(bindingName('left')).toBe('Left arrow');
    buttons[A] = true; batch();
    expect(isUsingGamepad()).toBe(true);
    expect(bindingName('jump')).toBe('A');
    expect(bindingName('left')).toBe('Left stick left');
    expect(bindingName('fly')).toBe('');
});

test('rebinding skips the asking press, takes the next input and stays quiet until it is let go', () => {
    key('ENTER', true);
    rebind('jump');                        // asked for while Enter is held
    expect(key('ENTER', false)).toEqual(['released ui_accept']);
    expect(isRebinding()).toBe(true);
    expect(key('K', true)).toEqual([]);
    expect(isRebinding()).toBe(false);
    expect(actionPressed('jump')).toBe(false);
    key('K', false);
    expect(key('K', true)).toEqual(['pressed jump']);
    key('K', false);
    expect(key('SPACE', true)).not.toContain('pressed jump');   // the keyboard side was replaced
    key('SPACE', false);
    buttons[A] = true;
    expect(batch()).toContain('pressed jump');                  // the controller side was kept
    expect(chosenLines()).toEqual(['jump=K:K,B:A']);
});

test('escape cancels a rebinding and the menus do not hear it', () => {
    rebind('jump');
    batch();
    expect(key('ESCAPE', true)).toEqual([]);
    expect(isRebinding()).toBe(false);
    expect(key('ESCAPE', false)).toEqual([]);
    expect(bindingName('jump')).toBe('Space');
});

test('saved choices apply before or after binding, and reset goes back to the code', () => {
    useChosenLines(['jump=K:J,B:B', 'fly=K:F']);
    expect(bindingName('jump')).toBe('J');
    resetActions();
    useChosenLines(['jump=K:J']);
    bindKeys('jump', ['SPACE']);           // bound after loading
    expect(bindingName('jump')).toBe('J');
    resetBindings();
    expect(bindingName('jump')).toBe('Space');
});

test('the runtime manager tells the ActionListeners after the gamepad poll', () => {
    const store = new Map();
    const threads: any[] = [];
    const pressedKeys = new Set<string>();
    const interpreter: any = {
        keyboardManager: {
            isPressed: (k: string) => pressedKeys.has(k),
            addKeyPressedListener: () => { }, addKeyUpListener: () => { },
            removeKeyPressedListener: () => { }, removeKeyUpListener: () => { },
        },
        scheduler: { createThread: (name: string) => { const t: any = { name, s: [] }; threads.push(t); return t; } },
        retrieveObject: (k: string) => store.get(k),
        storeObject: (k: string, v: any) => store.set(k, v),
    };
    const world: any = {
        width: 600, height: 240, interpreter,
        mouseManager: { internalMouseListeners: [] },
        app: { stage: new PIXI.Container() },
    };
    const manager = new ScratchRuntimeManager(interpreter, world);
    const heard: string[] = [];
    const player: any = {
        _mj$whenActionPressed$void$String: (t: any, cb: any, action: any) => heard.push('pressed ' + action.value),
        _mj$whenActionReleased$void$String: (t: any, cb: any, action: any) => heard.push('released ' + action.value),
    };
    manager.register(player, { gamepad: true });
    useGamepadSource(() => []);

    pressedKeys.add(' ');
    manager.pollAndDispatchGamepads();
    pressedKeys.delete(' ');
    manager.pollAndDispatchGamepads();

    expect(heard).toEqual(['pressed ui_accept', 'pressed jump', 'released ui_accept', 'released jump']);

    // a tap shorter than a batch: down and up before the poll, still pressed once
    heard.length = 0;
    manager.onKeyPressed(' ');
    manager.pollAndDispatchGamepads();
    manager.pollAndDispatchGamepads();
    expect(heard).toEqual(['pressed ui_accept', 'pressed jump', 'released ui_accept', 'released jump']);

    // the browser names keys in mixed case ("Escape"), the KeyCodes in lower case
    heard.length = 0;
    manager.onKeyPressed('Escape');
    manager.pollAndDispatchGamepads();
    manager.pollAndDispatchGamepads();
    expect(heard).toEqual(['pressed ui_back', 'released ui_back']);
    expect(threads.every(t => t.state === ThreadState.running)).toBe(true);
    manager.destroy();
});
