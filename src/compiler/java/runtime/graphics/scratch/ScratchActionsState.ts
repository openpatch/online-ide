/**
 * The browser counterpart of the desktop library's ActionState
 * (extensions/actions): every action's bindings and state, worked out once per
 * batch of ticks right after the controllers are polled, and the edges turned
 * into ActionListener calls. Like ScratchGamepadState it carries no
 * __javaDeclarations (those are in ScratchActionsClasses.ts) and works on
 * names and ordinals only, so no import cycle can arise.
 *
 * Keys and mouse buttons are named as KeyCode and MouseCode constants
 * ("SPACE", "LEFT"), controller buttons and axes as their ordinals in
 * GamepadButton and GamepadAxis.
 */

/** An action starts at half-way and ends below RELEASE, so a stick near half-way does not flicker. */
export const ACTION_PRESS = 0.5;
export const ACTION_RELEASE = 0.4;

/** GamepadAxis, in its desktop order. */
export const GAMEPAD_AXES = [
    "LEFT_STICK_UP", "LEFT_STICK_DOWN", "LEFT_STICK_LEFT", "LEFT_STICK_RIGHT",
    "RIGHT_STICK_UP", "RIGHT_STICK_DOWN", "RIGHT_STICK_LEFT", "RIGHT_STICK_RIGHT",
    "LEFT_TRIGGER", "RIGHT_TRIGGER",
];

/** GamepadButton, in its desktop order (ScratchGamepadClasses). */
export const GAMEPAD_BUTTONS = [
    "A", "B", "X", "Y", "LEFT_BUMPER", "RIGHT_BUMPER", "BACK", "START",
    "LEFT_STICK", "RIGHT_STICK", "DPAD_UP", "DPAD_RIGHT", "DPAD_DOWN", "DPAD_LEFT",
];

export type Binding = { keys: string[], mouse: string[], buttons: number[], axes: number[] };

/** What one batch reads: keys and mouse buttons by name, controllers as any-player values. */
export type ActionInputs = {
    keys: string[];
    keyDown: (key: string) => boolean;
    mouseDown: (button: string) => boolean;
    /** Down on any connected controller, by GamepadButton ordinal. */
    buttons: boolean[];
    /** How far each GamepadAxis is pushed on any controller, 0..1. */
    axes: number[];
};

export type ActionChange = { action: string, pressed: boolean };

type Input = { kind: "key" | "mouse" | "button" | "axis", name: string | number };

const NONE: Binding = { keys: [], mouse: [], buttons: [], axes: [] };

let fromCode = new Map<string, Binding>();
let chosen = new Map<string, Binding>();
const values = new Map<string, number>();
const pressed = new Set<string>();
const warned = new Set<string>();
let before = new Set<string>(); // inputs down last batch, as "key:SPACE", "button:0", …
let usingGamepad = false;
let rebinding: string | undefined;
let armed = false;
let waitForRelease: string | undefined;

function plus<T>(list: T[], more: T[]): T[] {
    return [...list, ...more.filter(m => !list.includes(m))];
}

function code(action: string): Binding {
    if (!action) throw new Error('An action needs a name, e.g. "jump".');
    return fromCode.get(action) ?? NONE;
}

function defaults() {
    const d = (action: string, keys: string[], buttons: string[], axes: string[]) => fromCode.set(action, {
        keys, mouse: [], buttons: buttons.map(b => GAMEPAD_BUTTONS.indexOf(b)), axes: axes.map(a => GAMEPAD_AXES.indexOf(a)),
    });
    d("ui_up", ["UP", "W"], ["DPAD_UP"], ["LEFT_STICK_UP"]);
    d("ui_down", ["DOWN", "S"], ["DPAD_DOWN"], ["LEFT_STICK_DOWN"]);
    d("ui_left", ["LEFT", "A"], ["DPAD_LEFT"], ["LEFT_STICK_LEFT"]);
    d("ui_right", ["RIGHT", "D"], ["DPAD_RIGHT"], ["LEFT_STICK_RIGHT"]);
    d("ui_accept", ["ENTER", "SPACE"], ["A"], []);
    d("ui_back", ["ESCAPE", "BACKSPACE"], ["B"], []);
}
defaults();

export function bindKeys(action: string, keys: string[]) { const b = code(action); fromCode.set(action, { ...b, keys: plus(b.keys, keys) }); }
export function bindMouse(action: string, mouse: string[]) { const b = code(action); fromCode.set(action, { ...b, mouse: plus(b.mouse, mouse) }); }
export function bindButtons(action: string, buttons: number[]) { const b = code(action); fromCode.set(action, { ...b, buttons: plus(b.buttons, buttons) }); }
export function bindAxes(action: string, axes: number[]) { const b = code(action); fromCode.set(action, { ...b, axes: plus(b.axes, axes) }); }

export function unbind(action: string) {
    fromCode.delete(action); chosen.delete(action); values.delete(action); pressed.delete(action);
}

/** What the action is bound to now: the player's choice, else the code's. */
export function bindingOf(action: string): Binding | undefined {
    const code = fromCode.get(action);
    return code && (chosen.get(action) ?? code);
}

function knows(action: string): boolean {
    if (fromCode.has(action)) return true;
    if (!warned.has(String(action))) {
        warned.add(String(action));
        console.warn(`Scratch: there is no action called "${action}". Bind it first, e.g. Actions.bind("${action}", KeyCode.SPACE).`);
    }
    return false;
}

export function actionValue(action: string): number { return knows(action) ? values.get(action) ?? 0 : 0; }
export function actionPressed(action: string): boolean { return knows(action) && pressed.has(action); }
export function isUsingGamepad(): boolean { return usingGamepad; }
export function rebind(action: string) { if (knows(action)) { rebinding = action; armed = false; } }
export function isRebinding(): boolean { return rebinding !== undefined; }
export function cancelRebind() { rebinding = undefined; }
export function resetBindings() { chosen.clear(); }

/** The player's choices in the desktop's save format: {@code jump=K:SPACE,B:A}. */
export function chosenLines(): string[] {
    return [...chosen].map(([action, b]) => action + "=" + [
        ...b.keys.map(k => "K:" + k), ...b.mouse.map(m => "M:" + m),
        ...b.buttons.map(o => "B:" + GAMEPAD_BUTTONS[o]), ...b.axes.map(o => "A:" + GAMEPAD_AXES[o]),
    ].join(","));
}

export function useChosenLines(lines: string[]) {
    chosen.clear();
    for (const line of lines) {
        const eq = line.indexOf("=");
        if (eq <= 0) continue;
        const b: Binding = { keys: [], mouse: [], buttons: [], axes: [] };
        for (const part of line.substring(eq + 1).split(",")) {
            const [kind, name] = part.split(":");
            if (kind === "K" && name) b.keys.push(name);
            else if (kind === "M" && name) b.mouse.push(name);
            else if (kind === "B" && GAMEPAD_BUTTONS.includes(name)) b.buttons.push(GAMEPAD_BUTTONS.indexOf(name));
            else if (kind === "A" && GAMEPAD_AXES.includes(name)) b.axes.push(GAMEPAD_AXES.indexOf(name));
        }
        chosen.set(line.substring(0, eq), b);
    }
}

/** A fresh run: the menu actions only, nothing chosen, nothing held. */
export function resetActions() {
    fromCode = new Map();
    chosen = new Map();
    values.clear(); pressed.clear(); warned.clear();
    before = new Set();
    usingGamepad = false; rebinding = undefined; waitForRelease = undefined;
    defaults();
}

function id(input: Input): string { return input.kind + ":" + input.name; }

/**
 * One batch: reads the inputs, takes a rebinding's input, works out every
 * action and returns which started or ended (the desktop's ActionState.update).
 */
export function updateActions(inputs: ActionInputs): ActionChange[] {
    const down: Input[] = [];
    for (const key of inputs.keys) if (inputs.keyDown(key)) down.push({ kind: "key", name: key });
    for (const m of ["LEFT", "RIGHT", "CENTER"]) if (inputs.mouseDown(m)) down.push({ kind: "mouse", name: m });
    inputs.buttons.forEach((d, o) => { if (d) down.push({ kind: "button", name: o }); });
    inputs.axes.forEach((v, o) => { if (v >= ACTION_PRESS) down.push({ kind: "axis", name: o }); });
    const now = new Set(down.map(id));

    const fresh = down.find(input => !before.has(id(input)));
    if (fresh) usingGamepad = fresh.kind === "button" || fresh.kind === "axis";
    before = now;

    if (rebinding !== undefined) {
        if (!armed) armed = true; // the press that asked for the rebinding is not the new input
        else if (fresh) {
            take(rebinding, fresh);
            rebinding = undefined;
            waitForRelease = id(fresh);
        }
    }
    if (waitForRelease !== undefined && !now.has(waitForRelease)) waitForRelease = undefined;
    const quiet = rebinding !== undefined || waitForRelease !== undefined;

    const changes: ActionChange[] = [];
    for (const [action, codeBinding] of fromCode) {
        const b = chosen.get(action) ?? codeBinding;
        const value = quiet ? 0 : valueOf(b, inputs);
        values.set(action, value);
        const was = pressed.has(action);
        const is = was ? value >= ACTION_RELEASE : value >= ACTION_PRESS;
        if (is !== was) {
            if (is) pressed.add(action); else pressed.delete(action);
            changes.push({ action, pressed: is });
        }
    }
    return changes;
}

function take(action: string, input: Input) {
    if (input.kind === "key" && input.name === "ESCAPE") return;
    const b = chosen.get(action) ?? fromCode.get(action) ?? NONE;
    if (input.kind === "key") chosen.set(action, { ...b, keys: [input.name as string], mouse: [] });
    else if (input.kind === "mouse") chosen.set(action, { ...b, keys: [], mouse: [input.name as string] });
    else if (input.kind === "button") chosen.set(action, { ...b, buttons: [input.name as number], axes: [] });
    else chosen.set(action, { ...b, buttons: [], axes: [input.name as number] });
}

function valueOf(b: Binding, inputs: ActionInputs): number {
    if (b.keys.some(k => inputs.keyDown(k)) || b.mouse.some(m => inputs.mouseDown(m))
        || b.buttons.some(o => inputs.buttons[o])) return 1;
    return Math.max(0, ...b.axes.map(o => inputs.axes[o] ?? 0));
}

// ---- names for menus, as the desktop's Names ----

function words(constant: string): string {
    const lower = constant.toLowerCase().replace(/_/g, " ");
    return lower.charAt(0).toUpperCase() + lower.substring(1);
}

function keyName(key: string): string {
    if (key.startsWith("DIGIT_")) return key.substring(6);
    if (key.length === 1) return key;
    return ["UP", "DOWN", "LEFT", "RIGHT"].includes(key) ? words(key) + " arrow" : words(key);
}

function buttonName(o: number): string {
    const name = GAMEPAD_BUTTONS[o];
    const special: Record<string, string> = {
        LEFT_BUMPER: "LB", RIGHT_BUMPER: "RB", LEFT_STICK: "Left stick press", RIGHT_STICK: "Right stick press",
        DPAD_UP: "D-pad up", DPAD_DOWN: "D-pad down", DPAD_LEFT: "D-pad left", DPAD_RIGHT: "D-pad right",
    };
    return special[name] ?? (name.length === 1 ? name : words(name));
}

function axisName(o: number): string {
    const name = GAMEPAD_AXES[o];
    return name === "LEFT_TRIGGER" ? "LT" : name === "RIGHT_TRIGGER" ? "RT" : words(name);
}

export function bindingName(action: string): string {
    const b = bindingOf(action);
    if (!b) return "";
    const keyboard = [...b.keys.map(keyName), ...b.mouse.map(m => words(m) + " mouse button")];
    const gamepad = [...b.buttons.map(buttonName), ...b.axes.map(axisName)];
    const [first, other] = usingGamepad ? [gamepad, keyboard] : [keyboard, gamepad];
    return first[0] ?? other[0] ?? "";
}
