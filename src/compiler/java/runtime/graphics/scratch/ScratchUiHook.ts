/**
 * Where the runtime manager finds the ui extension's focus update without
 * importing the widget classes (which extend Sprite: a static import from the
 * manager would close an import cycle). ScratchUiClasses fills it in when the
 * Scratch module loads.
 */
export type UiMouseEvent = { kind: "move" | "press" | "release", x: number, y: number };

export let uiFocusHook: ((stage: object, mice: UiMouseEvent[], interpreter: any) => void) | undefined;

export function setUiFocusHook(hook: typeof uiFocusHook) {
    uiFocusHook = hook;
}
