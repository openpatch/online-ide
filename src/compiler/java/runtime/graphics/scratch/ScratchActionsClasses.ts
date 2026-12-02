import { CallbackFunction } from "../../../../common/interpreter/StepFunction";
import { Thread } from "../../../../common/interpreter/Thread";
import { ThreadState } from "../../../../common/interpreter/ThreadState";
import { LibraryDeclarations } from "../../../module/libraries/DeclareType";
import { NonPrimitiveType } from "../../../types/NonPrimitiveType";
import { EnumClass } from "../../system/javalang/EnumClass";
import { InterfaceClass } from "../../system/javalang/InterfaceClass";
import { ObjectClass, StringClass } from "../../system/javalang/ObjectClassStringClass";
import {
    GAMEPAD_AXES, actionPressed, actionValue, bindAxes, bindButtons, bindKeys, bindMouse, bindingName,
    cancelRebind, chosenLines, isRebinding, isUsingGamepad, rebind, resetBindings, unbind, useChosenLines,
} from "./ScratchActionsState";
import type { GamepadButtonEnum } from "./ScratchGamepadClasses";
import type { KeyCodeEnum } from "./KeyCodeEnum";
import type { MouseCodeEnum } from "./MouseCodeEnum";
import { SRC } from "./ScratchLibraryComments";
import { readScratchSave, writeScratchSave } from "./ScratchSaveDataStore";
import { resetActions } from "./ScratchActionsState";
import type { Interpreter } from "../../../../common/interpreter/Interpreter";

const watchedInterpreters = new WeakSet<Interpreter>();

/**
 * The bindings are statics of the library that would outlive a run here: every
 * run starts with the menu actions only, as a new desktop program does.
 */
export function resetActionsOnEveryRun(interpreter: Interpreter) {
    if (!interpreter?.eventManager || watchedInterpreters.has(interpreter)) return;
    watchedInterpreters.add(interpreter);
    interpreter.eventManager.on("resetRuntime", () => resetActions());
}

/**
 * The actions extension, mirroring org.openpatch.scratch.actions (and its
 * GamepadAxis in org.openpatch.scratch.gamepad). The state lives in
 * ScratchActionsState; the runtime manager works it out once per batch of
 * ticks, right after the controllers are polled, and calls the ActionListeners.
 */

/** One direction of a stick, or a trigger: pushed from 0 to 1. */
export class GamepadAxisEnum extends EnumClass {
    static __javaDeclarations: LibraryDeclarations = [
        { type: "declaration", package: "org.openpatch.scratch.gamepad", signature: "enum GamepadAxis", comment: SRC.gamepadAxisClassComment },
    ];

    static type: NonPrimitiveType;

    static values = GAMEPAD_AXES.map((name, ordinal) => new GamepadAxisEnum(name, ordinal));
}

/** What a stage or sprite is told when an action starts or ends, before run(). */
export class ActionListenerInterface extends InterfaceClass {
    static __javaDeclarations: LibraryDeclarations = [
        { type: "declaration", package: "org.openpatch.scratch.actions", signature: "interface ActionListener", comment: SRC.actionListenerClassComment },
        { type: "method", signature: "default void whenActionPressed(String action)", java: ActionListenerInterface.prototype._mj$whenActionPressed$void$String, comment: SRC.actionWhenPressedComment },
        { type: "method", signature: "default void whenActionReleased(String action)", java: ActionListenerInterface.prototype._mj$whenActionReleased$void$String, comment: SRC.actionWhenReleasedComment },
    ];

    _mj$whenActionPressed$void$String(_t: Thread, callback: CallbackFunction, _action: StringClass) { callback?.(); }
    _mj$whenActionReleased$void$String(_t: Thread, callback: CallbackFunction, _action: StringClass) { callback?.(); }
}

/** Named actions on keys, mouse and controllers, mirroring org.openpatch.scratch.actions.Actions. */
export class ScratchActionsClass extends ObjectClass {
    static __javaDeclarations: LibraryDeclarations = [
        { type: "declaration", package: "org.openpatch.scratch.actions", signature: "class Actions extends Object", comment: SRC.actionsClassComment },
        { type: "method", signature: "static void bind(string action, KeyCode... keys)", native: ScratchActionsClass._bindKeys, comment: SRC.actionsBindComment },
        { type: "method", signature: "static void bind(string action, MouseCode... buttons)", native: ScratchActionsClass._bindMouse, comment: SRC.actionsBindComment },
        { type: "method", signature: "static void bind(string action, GamepadButton... buttons)", native: ScratchActionsClass._bindButtons, comment: SRC.actionsBindComment },
        { type: "method", signature: "static void bind(string action, GamepadAxis... axes)", native: ScratchActionsClass._bindAxes, comment: SRC.actionsBindComment },
        { type: "method", signature: "static void unbind(string action)", native: ScratchActionsClass._unbind, comment: SRC.actionsUnbindComment },
        { type: "method", signature: "static boolean isPressed(string action)", native: ScratchActionsClass._isPressed, comment: SRC.actionsIsPressedComment },
        { type: "method", signature: "static double getValue(string action)", native: ScratchActionsClass._getValue, comment: SRC.actionsGetValueComment },
        { type: "method", signature: "static double getAxis(string negative, string positive)", native: ScratchActionsClass._getAxis, comment: SRC.actionsGetAxisComment },
        { type: "method", signature: "static boolean isUsingGamepad()", native: ScratchActionsClass._isUsingGamepad, comment: SRC.actionsIsUsingGamepadComment },
        { type: "method", signature: "static string getBindingName(string action)", native: ScratchActionsClass._getBindingName, comment: SRC.actionsGetBindingNameComment },
        { type: "method", signature: "static void rebind(string action)", native: ScratchActionsClass._rebind, comment: SRC.actionsRebindComment },
        { type: "method", signature: "static boolean isRebinding()", native: ScratchActionsClass._isRebinding, comment: SRC.actionsIsRebindingComment },
        { type: "method", signature: "static void cancelRebind()", native: ScratchActionsClass._cancelRebind, comment: SRC.actionsCancelRebindComment },
        { type: "method", signature: "static void resetBindings()", native: ScratchActionsClass._resetBindings, comment: SRC.actionsResetBindingsComment },
        { type: "method", signature: "static boolean saveBindings(string gameId)", java: ScratchActionsClass._mj$saveBindings$boolean$String, comment: SRC.actionsSaveBindingsComment },
        { type: "method", signature: "static boolean loadBindings(string gameId)", java: ScratchActionsClass._mj$loadBindings$boolean$String, comment: SRC.actionsLoadBindingsComment },
    ];

    static type: NonPrimitiveType;

    static _bindKeys(action: string, keys: KeyCodeEnum[]) { bindKeys(action, (keys ?? []).map(k => k.name)); }
    static _bindMouse(action: string, buttons: MouseCodeEnum[]) { bindMouse(action, (buttons ?? []).map(b => b.name)); }
    static _bindButtons(action: string, buttons: GamepadButtonEnum[]) { bindButtons(action, (buttons ?? []).map(b => b.ordinal)); }
    static _bindAxes(action: string, axes: GamepadAxisEnum[]) { bindAxes(action, (axes ?? []).map(a => a.ordinal)); }
    static _unbind(action: string) { unbind(action); }
    static _isPressed(action: string): boolean { return actionPressed(action); }
    static _getValue(action: string): number { return actionValue(action); }
    static _getAxis(negative: string, positive: string): number { return actionValue(positive) - actionValue(negative); }
    static _isUsingGamepad(): boolean { return isUsingGamepad(); }
    static _getBindingName(action: string): string { return bindingName(action); }
    static _rebind(action: string) { rebind(action); }
    static _isRebinding(): boolean { return isRebinding(); }
    static _cancelRebind() { cancelRebind(); }
    static _resetBindings() { resetBindings(); }

    /** The choices into the game's "controls" save, as the desktop keeps them next to its SaveData. */
    // static java methods get no callback: the thread goes on once it runs again,
    // with the answer on its stack
    static _mj$saveBindings$boolean$String(thread: Thread, gameId: string) {
        const json = JSON.stringify({ bindings: chosenLines() });
        wait(thread, () => writeScratchSave(gameId, "controls", json).then(() => true), ok => {
            thread.s.push(ok);
        });
    }

    static _mj$loadBindings$boolean$String(thread: Thread, gameId: string) {
        wait(thread, () => readScratchSave(gameId, "controls"), json => {
            let lines: string[] = [];
            try { lines = json ? JSON.parse(json).bindings ?? [] : []; }
            catch { console.warn("Scratch: could not read the key bindings of " + gameId); }
            if (lines.length > 0) useChosenLines(lines);
            thread.s.push(lines.length > 0);
        });
    }
}

/**
 * Suspends the Java thread until the browser storage answers; a failure prints
 * and answers false, as the desktop does, instead of throwing.
 */
function wait<T>(thread: Thread, operation: () => Promise<T>, done: (value: T | false) => void) {
    const events = thread.scheduler.interpreter.eventManager;
    let stopped = false;
    const stop = () => { stopped = true; };
    events.once("stop", stop);
    thread.state = ThreadState.waiting;
    void Promise.resolve().then(operation).catch(error => {
        console.warn("Scratch: could not save or load the key bindings: " + (error instanceof Error ? error.message : String(error)));
        return false as const;
    }).then(value => {
        if (!stopped && thread.state === ThreadState.waiting) {
            done(value); // the answer first: the thread reads it as soon as it runs
            thread.state = ThreadState.running;
        }
    }).finally(() => events.off(stop));
}
