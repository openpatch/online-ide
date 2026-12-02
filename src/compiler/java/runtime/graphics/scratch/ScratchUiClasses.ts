import * as PIXI from "pixi.js";
import type { CallbackParameter } from "../../../../common/interpreter/CallbackParameter";
import { Thread } from "../../../../common/interpreter/Thread";
import { ThreadState } from "../../../../common/interpreter/ThreadState";
import { LibraryDeclarations } from "../../../module/libraries/DeclareType";
import { NonPrimitiveType } from "../../../types/NonPrimitiveType";
import { IllegalArgumentExceptionClass } from "../../system/javalang/IllegalArgumentException";
import { StringClass } from "../../system/javalang/ObjectClassStringClass";
import { actionPressed } from "./ScratchActionsState";
import { ScratchColorClass } from "./ScratchColorClass";
import { ScratchDrawingClass, ScratchDrawingSpriteClass } from "./ScratchDrawingClasses";
import { SCRATCH_FONT_FAMILY } from "./ScratchFont";
import { SRC } from "./ScratchLibraryComments";
import { LayerEnum } from "./LayerEnum";
import { setUiFocusHook, UiMouseEvent } from "./ScratchUiHook";

/**
 * The ui extension, mirroring org.openpatch.scratch.ui: Button, Toggle, Slider
 * and Choice are DrawingSprites on the UI layer, drawn here (panel and label)
 * rather than by an interpreted draw hook. The focus logic (ScratchUiFocus
 * below) runs once per batch, right after the actions, as the desktop's
 * UiExtension runs in beforeTick. Learner code — whenPressed, whenChanged —
 * runs on interpreter threads of its own, as event handlers do.
 */

type Rgba = { r: number, g: number, b: number, a: number };

function rgba(c: ScratchColorClass): Rgba {
    return { r: c.r, g: c.g, b: c.b, a: c.a ?? 255 };
}

function mix(a: Rgba, b: Rgba, t: number): Rgba {
    return { r: a.r + (b.r - a.r) * t, g: a.g + (b.g - a.g) * t, b: a.b + (b.b - a.b) * t, a: a.a };
}

function hex(c: Rgba): number {
    return (Math.round(c.r) & 0xff) << 16 | (Math.round(c.g) & 0xff) << 8 | (Math.round(c.b) & 0xff);
}

/** A filled rectangle with rounded corners centred on (x, y), in the drawing's y-down space. */
function rounded(content: PIXI.Container, x: number, y: number, width: number, height: number, radius: number, c: Rgba) {
    const r = Math.max(0, Math.min(radius, Math.min(width, height) / 2));
    content.addChild(new PIXI.Graphics().roundRect(x - width / 2, -y - height / 2, width, height, r)
        .fill({ color: hex(c), alpha: c.a / 255 }));
}

/** What every widget has: a rounded panel with a label, and the focus. */
export class ScratchWidgetClass extends ScratchDrawingSpriteClass {
    static __javaDeclarations: LibraryDeclarations = [
        { type: "declaration", package: "org.openpatch.scratch.ui", signature: "abstract class Widget extends DrawingSprite", comment: SRC.widgetClassComment },
        { type: "method", signature: "void setLabel(string text)", native: ScratchWidgetClass.prototype._setLabel, comment: SRC.widgetSetLabelComment },
        { type: "method", signature: "string getLabel()", native: ScratchWidgetClass.prototype._getLabel, comment: SRC.widgetGetLabelComment },
        { type: "method", signature: "void setBackgroundColor(Color color)", native: ScratchWidgetClass.prototype._setBackgroundColor, comment: SRC.widgetSetBackgroundColorComment },
        { type: "method", signature: "void setFocusColor(Color color)", native: ScratchWidgetClass.prototype._setFocusColor, comment: SRC.widgetSetFocusColorComment },
        { type: "method", signature: "void setTextColor(Color color)", native: ScratchWidgetClass.prototype._setTextColorWidget, comment: SRC.widgetSetTextColorComment },
        { type: "method", signature: "void focus()", native: ScratchWidgetClass.prototype._focus, comment: SRC.widgetFocusComment },
        { type: "method", signature: "boolean isFocused()", native: ScratchWidgetClass.prototype._isFocused, comment: SRC.widgetIsFocusedComment },
        { type: "method", signature: "void setEnabled(boolean enabled)", native: ScratchWidgetClass.prototype._setEnabled, comment: SRC.widgetSetEnabledComment },
        { type: "method", signature: "boolean isEnabled()", native: ScratchWidgetClass.prototype._isEnabled, comment: SRC.widgetIsEnabledComment },
    ];
    static type: NonPrimitiveType;

    label = "";
    enabled = true;
    background: Rgba = { r: 32, g: 36, b: 52, a: 230 };
    focusColor: Rgba = { r: 255, g: 196, b: 64, a: 255 };
    textColor: Rgba = { r: 255, g: 255, b: 255, a: 255 };

    /** Called from each widget's constructor once DrawingSprite's has run. */
    initWidget(text: string, width: number, height: number) {
        this.label = text ?? "";
        this._setLayer(LayerEnum.values.find(l => l.name === "UI")!);
        this._setWidth(width);
        this._setHeight(height);
    }

    _setLabel(text: string) { this.label = text ?? ""; }
    _getLabel(): string { return this.label; }
    _setBackgroundColor(c: ScratchColorClass) { if (c) this.background = rgba(c); }
    _setFocusColor(c: ScratchColorClass) { if (c) this.focusColor = rgba(c); }
    _setTextColorWidget(c: ScratchColorClass) { if (c) this.textColor = rgba(c); }
    _focus() { focusOf(this.stage).focused = this; }
    _isFocused(): boolean { return !!this.stage && focusOf(this.stage).focused === this; }
    _setEnabled(enabled: boolean) { this.enabled = enabled; }
    _isEnabled(): boolean { return this.enabled; }

    // what subclasses do; `t` runs learner code
    accept(_run: LearnerRunner) { }
    step(_direction: number, _run: LearnerRunner): boolean { return false; }
    pressAt(_x: number, run: LearnerRunner) { this.accept(run); }
    dragTo(_x: number, _run: LearnerRunner) { }
    labelText(): string { return this.label; }
    labelOffset(): number { return 0; }
    labelLeft(): boolean { return false; }
    drawContent(_content: PIXI.Container, _w: number, _h: number, _accent: Rgba) { }

    contains(x: number, y: number): boolean {
        return Math.abs(x - this._getX()) <= this._getSpriteWidth() / 2
            && Math.abs(y - this._getY()) <= this._getSpriteHeight() / 2;
    }

    _mj$draw$void$Drawing(_t: Thread, callback: CallbackParameter, drawing: ScratchDrawingClass): void {
        const content = drawing.content;
        const w = this._getSpriteWidth(), h = this._getSpriteHeight();
        const focus = this.stage ? focusOf(this.stage) : undefined;
        const focused = focus?.focused === this;
        if (focused && focus!.visible) {
            rounded(content, 0, 0, w + 8, h + 8, Math.min(12, (h + 8) / 2), this.focusColor);
        }
        let panel = focused ? mix(this.background, this.focusColor, 0.3) : this.background;
        if (!this.enabled) panel = { ...panel, a: panel.a * 0.5 };
        rounded(content, 0, 0, w, h, Math.min(8, h / 2), panel);
        this.drawContent(content, w, h, this.focusColor);
        const text = new PIXI.Text({
            text: this.labelText(),
            style: { fontFamily: SCRATCH_FONT_FAMILY, fontSize: 14, fill: hex(this.textColor) },
        });
        text.alpha = this.enabled ? this.textColor.a / 255 : 0.5;
        text.anchor.set(this.labelLeft() ? 0 : 0.5, 0.5);
        text.position.set(this.labelOffset(), 0);
        content.addChild(text);
        callback?.();
    }
}

/** Runs a learner method on an interpreter thread of its own. */
export type LearnerRunner = (name: string, call: (t: Thread) => void) => void;

export class ScratchButtonClass extends ScratchWidgetClass {
    static __javaDeclarations: LibraryDeclarations = [
        { type: "declaration", package: "org.openpatch.scratch.ui", signature: "class Button extends Widget", comment: SRC.buttonClassComment },
        { type: "method", signature: "Button(string text)", java: ScratchButtonClass.prototype._cj$_constructor_$Button$string, comment: SRC.buttonConstructorComment },
        { type: "method", signature: "void whenPressed()", java: ScratchButtonClass.prototype._mj$whenPressed$void$, comment: SRC.buttonWhenPressedComment },
    ];
    static type: NonPrimitiveType;

    _cj$_constructor_$Button$string(t: Thread, callback: CallbackParameter, text: string) {
        this._cj$_constructor_$DrawingSprite$(t, () => { this.initWidget(text, 200, 40); callback?.(); });
    }
    _mj$whenPressed$void$(_t: Thread, callback: CallbackParameter) { callback?.(); }
    accept(run: LearnerRunner) { run("scratch whenPressed", t => this._mj$whenPressed$void$(t, undefined)); }
}

export class ScratchToggleClass extends ScratchWidgetClass {
    static __javaDeclarations: LibraryDeclarations = [
        { type: "declaration", package: "org.openpatch.scratch.ui", signature: "class Toggle extends Widget", comment: SRC.toggleClassComment },
        { type: "method", signature: "Toggle(string text, boolean on)", java: ScratchToggleClass.prototype._cj$_constructor_$Toggle$string$boolean, comment: SRC.toggleConstructorComment },
        { type: "method", signature: "void whenChanged(boolean on)", java: ScratchToggleClass.prototype._mj$whenChanged$void$boolean, comment: SRC.toggleWhenChangedComment },
        { type: "method", signature: "boolean isOn()", native: ScratchToggleClass.prototype._isOn, comment: SRC.toggleIsOnComment },
        { type: "method", signature: "void setOn(boolean on)", native: ScratchToggleClass.prototype._setOn, comment: SRC.toggleSetOnComment },
    ];
    static type: NonPrimitiveType;
    on = false;

    _cj$_constructor_$Toggle$string$boolean(t: Thread, callback: CallbackParameter, text: string, on: boolean) {
        this._cj$_constructor_$DrawingSprite$(t, () => { this.initWidget(text, 300, 40); this.on = on; callback?.(); });
    }
    _mj$whenChanged$void$boolean(_t: Thread, callback: CallbackParameter, _on: boolean) { callback?.(); }
    _isOn(): boolean { return this.on; }
    _setOn(on: boolean) { this.on = on; }
    accept(run: LearnerRunner) {
        this.on = !this.on;
        const on = this.on;
        run("scratch whenChanged", t => this._mj$whenChanged$void$boolean(t, undefined, on));
    }
    drawContent(content: PIXI.Container, w: number, h: number, accent: Rgba) {
        const box = h * 0.55, x = w / 2 - box / 2 - 12;
        rounded(content, x, 0, box, box, 4, { r: 255, g: 255, b: 255, a: 220 });
        if (this.on) rounded(content, x, 0, box * 0.6, box * 0.6, 3, accent);
    }
}

export class ScratchSliderClass extends ScratchWidgetClass {
    static __javaDeclarations: LibraryDeclarations = [
        { type: "declaration", package: "org.openpatch.scratch.ui", signature: "class Slider extends Widget", comment: SRC.sliderClassComment },
        { type: "method", signature: "Slider(string text, double min, double max, double value)", java: ScratchSliderClass.prototype._cj$_constructor_$Slider$string$double$double$double, comment: SRC.sliderConstructorComment },
        { type: "method", signature: "void whenChanged(double value)", java: ScratchSliderClass.prototype._mj$whenChanged$void$double, comment: SRC.sliderWhenChangedComment },
        { type: "method", signature: "double getValue()", native: ScratchSliderClass.prototype._getValue, comment: SRC.sliderGetValueComment },
        { type: "method", signature: "void setValue(double value)", native: ScratchSliderClass.prototype._setValue, comment: SRC.sliderSetValueComment },
        { type: "method", signature: "void setStep(double step)", native: ScratchSliderClass.prototype._setStep, comment: SRC.sliderSetStepComment },
        { type: "method", signature: "double getStep()", native: ScratchSliderClass.prototype._getStep, comment: SRC.sliderGetStepComment },
    ];
    static type: NonPrimitiveType;
    min = 0; max = 100; value = 0; stepSize = 5;

    _cj$_constructor_$Slider$string$double$double$double(t: Thread, callback: CallbackParameter, text: string, min: number, max: number, value: number) {
        this._cj$_constructor_$DrawingSprite$(t, () => {
            this.initWidget(text, 300, 40);
            this.min = Math.min(min, max); this.max = Math.max(min, max);
            this.stepSize = (this.max - this.min) / 20;
            this.value = this.clamp(value);
            callback?.();
        });
    }
    _mj$whenChanged$void$double(_t: Thread, callback: CallbackParameter, _value: number) { callback?.(); }
    _getValue(): number { return this.value; }
    _setValue(value: number) { this.value = this.clamp(value); }
    _setStep(step: number) { this.stepSize = Math.max(0, step); }
    _getStep(): number { return this.stepSize; }
    private clamp(v: number) { return Math.max(this.min, Math.min(this.max, v)); }
    private change(to: number, run: LearnerRunner) {
        let snapped = this.stepSize > 0 ? this.min + Math.round((to - this.min) / this.stepSize) * this.stepSize : to;
        snapped = this.clamp(snapped);
        if (snapped !== this.value) {
            this.value = snapped;
            run("scratch whenChanged", t => this._mj$whenChanged$void$double(t, undefined, snapped));
        }
    }
    accept(_run: LearnerRunner) { }
    step(direction: number, run: LearnerRunner): boolean {
        this.change(this.value + direction * (this.stepSize > 0 ? this.stepSize : (this.max - this.min) / 20), run);
        return true;
    }
    private barLeft() { return this._getX() + 4; }
    private barRight() { return this._getX() + this._getSpriteWidth() / 2 - 16; }
    pressAt(x: number, run: LearnerRunner) { if (x >= this.barLeft() - 8) this.dragTo(x, run); }
    dragTo(x: number, run: LearnerRunner) {
        const t = (x - this.barLeft()) / (this.barRight() - this.barLeft());
        this.change(this.min + Math.max(0, Math.min(1, t)) * (this.max - this.min), run);
    }
    labelText(): string {
        const shown = Math.round(this.value * 100) / 100;
        return this.label + ": " + (Number.isInteger(shown) ? String(shown) : String(shown));
    }
    labelOffset(): number { return -this._getSpriteWidth() / 2 + 14; }
    labelLeft(): boolean { return true; }
    drawContent(content: PIXI.Container, w: number, _h: number, accent: Rgba) {
        const left = 4, right = w / 2 - 16, track = 6;
        const t = this.max > this.min ? (this.value - this.min) / (this.max - this.min) : 0;
        const knob = left + t * (right - left);
        rounded(content, (left + right) / 2, 0, right - left, track, track / 2, { r: 255, g: 255, b: 255, a: 90 });
        if (knob > left) rounded(content, (left + knob) / 2, 0, knob - left, track, track / 2, accent);
        rounded(content, knob, 0, 16, 16, 8, { r: 255, g: 255, b: 255, a: 255 });
    }
}

export class ScratchChoiceClass extends ScratchWidgetClass {
    static __javaDeclarations: LibraryDeclarations = [
        { type: "declaration", package: "org.openpatch.scratch.ui", signature: "class Choice extends Widget", comment: SRC.choiceClassComment },
        { type: "method", signature: "Choice(string text, string... options)", java: ScratchChoiceClass.prototype._cj$_constructor_$Choice$string$string_I, comment: SRC.choiceConstructorComment },
        { type: "method", signature: "void whenChanged(String option)", java: ScratchChoiceClass.prototype._mj$whenChanged$void$String, comment: SRC.choiceWhenChangedComment },
        { type: "method", signature: "string getSelected()", native: ScratchChoiceClass.prototype._getSelected, comment: SRC.choiceGetSelectedComment },
        { type: "method", signature: "int getIndex()", native: ScratchChoiceClass.prototype._getIndex, comment: SRC.choiceGetIndexComment },
        { type: "method", signature: "void setSelected(string option)", native: ScratchChoiceClass.prototype._setSelected, comment: SRC.choiceSetSelectedComment },
    ];
    static type: NonPrimitiveType;
    options: string[] = [];
    index = 0;

    _cj$_constructor_$Choice$string$string_I(t: Thread, callback: CallbackParameter, text: string, options: (string | StringClass)[]) {
        const list = (options ?? []).map(o => o instanceof StringClass ? o.value : String(o));
        if (list.length === 0) {
            throw new IllegalArgumentExceptionClass('A Choice needs at least one option, e.g. new Choice("Level", "Easy", "Hard").');
        }
        this._cj$_constructor_$DrawingSprite$(t, () => { this.initWidget(text, 300, 40); this.options = list; callback?.(); });
    }
    _mj$whenChanged$void$String(_t: Thread, callback: CallbackParameter, _option: StringClass) { callback?.(); }
    _getSelected(): string { return this.options[this.index]; }
    _getIndex(): number { return this.index; }
    _setSelected(option: string) { const i = this.options.indexOf(option); if (i >= 0) this.index = i; }
    accept(run: LearnerRunner) { this.step(1, run); }
    step(direction: number, run: LearnerRunner): boolean {
        if (this.options.length > 1) {
            this.index = ((this.index + direction) % this.options.length + this.options.length) % this.options.length;
            const option = new StringClass(this.options[this.index]);
            run("scratch whenChanged", t => this._mj$whenChanged$void$String(t, undefined, option));
        }
        return true;
    }
    labelText(): string { return this.label + ":  < " + this.options[this.index] + " >"; }
}

// ---- the focus, as the desktop's Focus ----

export const REPEAT_AFTER = 24;
export const REPEAT_EVERY = 6;
const DIRECTIONS = ["ui_up", "ui_down", "ui_left", "ui_right"];
const VECTORS = [[0, 1], [0, -1], [-1, 0], [1, 0]];


class UiFocus {
    focused?: ScratchWidgetClass;
    visible = false;
    dragging?: ScratchWidgetClass;
    held = [0, 0, 0, 0];
    acceptHeld = false;
}

const focuses = new WeakMap<object, UiFocus>();

export function focusOf(stage: object): UiFocus {
    let focus = focuses.get(stage);
    if (!focus) { focus = new UiFocus(); focuses.set(stage, focus); }
    return focus;
}

function widgetsOf(stage: any): ScratchWidgetClass[] {
    return ((stage?.sprites ?? []) as any[]).filter(s => s instanceof ScratchWidgetClass && s.stage === stage
        && s._isVisibleScratch() && s.enabled);
}

function at(widgets: ScratchWidgetClass[], x: number, y: number): ScratchWidgetClass | undefined {
    let hit: ScratchWidgetClass | undefined;
    for (const w of widgets) if (w.contains(x, y)) hit = w;
    return hit;
}

function first(widgets: ScratchWidgetClass[]): ScratchWidgetClass | undefined {
    let best: ScratchWidgetClass | undefined;
    for (const w of widgets) {
        if (!best || w._getY() > best._getY() + 1 || Math.abs(w._getY() - best._getY()) <= 1 && w._getX() < best._getX()) best = w;
    }
    return best;
}

function nearest(widgets: ScratchWidgetClass[], from: ScratchWidgetClass, dx: number, dy: number): ScratchWidgetClass | undefined {
    let best: ScratchWidgetClass | undefined, bestScore = Infinity;
    let wrap: ScratchWidgetClass | undefined, wrapScore = Infinity;
    for (const w of widgets) {
        if (w === from) continue;
        const ax = w._getX() - from._getX(), ay = w._getY() - from._getY();
        const ahead = ax * dx + ay * dy, side = Math.abs(ax * dy - ay * dx);
        const score = ahead + 2 * side;
        if (ahead > 1 && score < bestScore) { bestScore = score; best = w; }
        else if (ahead < -1 && score < wrapScore) { wrapScore = score; wrap = w; }
    }
    return best ?? wrap;
}

/** One batch on the stage on screen: the mouse, then the ui actions. */
export function updateUiFocus(stage: object, mice: UiMouseEvent[], run: LearnerRunner) {
    const focus = focusOf(stage);
    const usable = widgetsOf(stage);
    if (focus.focused && !usable.includes(focus.focused)) focus.focused = undefined;
    if (focus.dragging && !usable.includes(focus.dragging)) focus.dragging = undefined;

    for (const event of mice) {
        const under = at(usable, event.x, event.y);
        if (event.kind === "move") {
            if (focus.dragging) focus.dragging.dragTo(event.x, run);
            else if (under) { focus.focused = under; focus.visible = false; }
        } else if (event.kind === "press") {
            if (under) {
                focus.focused = under;
                focus.visible = false;
                focus.dragging = under instanceof ScratchSliderClass ? under : undefined;
                under.pressAt(event.x, run);
            }
        } else focus.dragging = undefined;
    }

    DIRECTIONS.forEach((action, d) => {
        if (!actionPressed(action)) { focus.held[d] = 0; return; }
        const ticks = ++focus.held[d];
        const fires = ticks === 1 || ticks > REPEAT_AFTER && (ticks - REPEAT_AFTER) % REPEAT_EVERY === 0;
        if (!fires || usable.length === 0) return;
        focus.visible = true;
        if (!focus.focused) { focus.focused = first(usable); return; }
        const [dx, dy] = VECTORS[d];
        if (dx !== 0 && focus.focused.step(dx, run)) return;
        const next = nearest(usable, focus.focused, dx, dy);
        if (next) focus.focused = next;
    });

    const accept = actionPressed("ui_accept");
    if (accept && !focus.acceptHeld && usable.length > 0) {
        focus.visible = true;
        if (!focus.focused) focus.focused = first(usable);
        else focus.focused.accept(run);
    }
    focus.acceptHeld = accept;
}

/** A learner runner on the interpreter's scheduler: each call gets a thread, as event handlers do. */
export function interpreterRunner(interpreter: any): LearnerRunner {
    return (name, call) => {
        const t = interpreter.scheduler.createThread(name);
        call(t);
        t.state = ThreadState.running;
    };
}

setUiFocusHook((stage, mice, interpreter) => updateUiFocus(stage, mice, interpreterRunner(interpreter)));
