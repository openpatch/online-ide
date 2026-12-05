import { expect, test, vi } from 'vitest';

vi.mock('monaco-editor', () => ({ languages: { CompletionItemKind: { Folder: 23, File: 20, Color: 19, Event: 10 } } }));

const { checkScratchAssets } = await import('../compiler/java/runtime/graphics/scratch/ScratchAssetCheck');
const { ScratchBuiltinAssets } = await import('../compiler/java/runtime/graphics/scratch/ScratchBuiltinAssets');
const { builtinCompletions, builtinKindOf, enclosingCall } = await import('../compiler/java/monacoproviders/AssetPathCompletion');

const range = { startLineNumber: 1, startColumn: 10, endLineNumber: 1, endColumn: 20 };
const arg = (value: any) => ({ value, range });

const FILES = ['assets/held.png', 'assets/Wald.png', 'assets/musik.mp3', 'assets/sprung.wav'];
const UNKNOWN = null;

function check(method: string, values: any[], known: string[] | null = FILES, parameterCount = values.length) {
    const files = known ?? undefined;
    const module = { scratchAssetCalls: [{ method, parameterCount, args: values.map(arg) }], errors: [] as any[], quickfixes: [] as any[] };
    checkScratchAssets(module, files);
    return module;
}
const messages = (module: { errors: any[] }) => module.errors.map(error => error.message);

test('built-in names, ignoring case, with or without the sheet', () => {
    expect(ScratchBuiltinAssets.hasImage('bunny1_stand')).toBe(true);
    expect(ScratchBuiltinAssets.hasImage('BUNNY1_STAND')).toBe(true);
    expect(ScratchBuiltinAssets.hasSound('handleCoins')).toBe(true);
    expect(ScratchBuiltinAssets.hasSound('handleCoins.ogg')).toBe(true);
    expect(ScratchBuiltinAssets.suggest('bunny1_stnad', 'image')[0]).toBe('bunny1_stand');
});

test('what is there raises nothing', () => {
    expect(messages(check('addCostume', ['bunny1_stand']))).toEqual([]);
    expect(messages(check('addCostume', ['held', 'assets/held.png']))).toEqual([]);
    expect(messages(check('addSound', ['handleCoins']))).toEqual([]);
    expect(messages(check('addAnimation', ['walk', 'bunny1_walk%d', 2]))).toEqual([]);
    // a computed name is known only at run time
    expect(messages(check('addCostume', ['held', undefined]))).toEqual([]);
});

test('a mistyped built-in name gets "did you mean" and a quick fix', () => {
    const module = check('addCostume', ['bunny1_stnad']);
    expect(module.errors).toHaveLength(1);
    expect(module.errors[0].level).toBe('warning');
    expect(module.errors[0].message).toContain('bunny1_stand');
    expect(module.quickfixes[0].replaceBy).toBe('"bunny1_stand"');
});

test('a file that is not there', () => {
    expect(messages(check('addCostume', ['held', 'assets/hled.png']))[0]).toContain('assets/held.png');
    // upper and lower case matter on the desktop
    const wrongCase = check('addBackdrop', ['wald', 'assets/wald.png']);
    expect(wrongCase.errors[0].message).toContain('assets/Wald.png');
    expect(wrongCase.quickfixes[0].replaceBy).toBe('"assets/Wald.png"');
    // a built-in costume with an ending is looked for as a file
    expect(check('addCostume', ['bunny1_stand.png']).quickfixes[0].replaceBy).toBe('"bunny1_stand"');
    // the path without its ending
    expect(check('addCostume', ['held', 'assets/held']).quickfixes[0].replaceBy).toBe('"assets/held.png"');
});

test('paths are not checked where the files next to the page are not known', () => {
    expect(messages(check('addCostume', ['held', 'assets/irgendwas.png'], UNKNOWN))).toEqual([]);
    expect(messages(check('addCostume', ['bunny1_stnad'], UNKNOWN))).toHaveLength(1);
});

test('formats the desktop cannot read, and the wrong kind of file', () => {
    expect(messages(check('addSound', ['musik', 'assets/musik.mp3']))[0]).toMatch(/MP3/);
    expect(messages(check('addSound', ['held', 'assets/held.png']))).toHaveLength(1);
    expect(messages(check('addCostume', ['sprung', 'assets/sprung.wav']))).toHaveLength(1);
});

test('every frame of an animation pattern has to be there', () => {
    const module = check('addAnimation', ['walk', 'bunny1_walk%d', 3]);
    expect(module.errors[0].message).toContain('bunny1_walk3');
    expect(messages(check('addAnimation', ['walk', 'bunny1_walk%d', 1, 2], UNKNOWN, 4))).toEqual([]);
    // the sprite sheet form names one file
    expect(messages(check('addAnimation', ['walk', 'assets/fehlt.png', 16, 16], UNKNOWN, 5))).toEqual([]);
});

test('old warnings go when the file is there now', () => {
    const module = check('addCostume', ['held', 'assets/neu.png']);
    expect(module.errors).toHaveLength(1);
    checkScratchAssets(module, ['assets/neu.png']);
    expect(module.errors).toEqual([]);
    expect(module.quickfixes).toEqual([]);
});

test.each([
    ['addCostume(', 'addCostume', 0],
    ['this.addCostume("held", ', 'addCostume', 1],
    ['addCostume("a, (b)", ', 'addCostume', 1],
    ['x = foo(1, addSound(', 'addSound', 0],
    ['addCostume("held", "a.png"); addSound(', 'addSound', 0],
])('the call around the cursor: %s', (code, method, argument) => {
    expect(enclosingCall(code)).toEqual({ method, argument });
});

test('which arguments name built-in costumes and sounds', () => {
    expect(builtinKindOf({ method: 'addCostume', argument: 1 })).toBe('image');
    expect(builtinKindOf({ method: 'addSound', argument: 0 })).toBe('sound');
    expect(builtinKindOf({ method: 'addAnimation', argument: 0 })).toBeUndefined();
    expect(builtinKindOf({ method: 'println', argument: 0 })).toBeUndefined();
    expect(builtinKindOf(enclosingCall('foo(); x = 1; '))).toBeUndefined();
});

test('built-in names are offered until a folder is typed', () => {
    const position = { lineNumber: 1, column: 15 } as any;
    const items = builtinCompletions('image', 'bun', position);
    expect(items.some(item => item.label == 'bunny1_stand')).toBe(true);
    expect(items[0].range).toMatchObject({ startColumn: 12, endColumn: 15 });
    expect(builtinCompletions('sound', 'assets/', position)).toEqual([]);
});
