import { expect, test, vi } from 'vitest';

vi.mock('monaco-editor', () => ({ languages: { CompletionItemKind: { Folder: 23, File: 20 } } }));

const { assetPathCompletions, stringLiteralBeforeCursor } = await import('../compiler/java/monacoproviders/AssetPathCompletion');

const position = (column: number) => ({ lineNumber: 3, column }) as any;

test.each([
    ['addCostume("held", "assets/ac', 'assets/ac'],
    ['addCostume("held", "', ''],
    ['addCostume("held", ', undefined],
    ['String s = "a\\"b', 'a\\"b'],
    ["char c = '\"'; x(\"as", 'as'],
    ['// "assets/', undefined],
    ['x("a"); // "assets/', undefined],
])('the string the cursor is in: %s', (line, expected) => {
    expect(stringLiteralBeforeCursor(line)).toBe(expected);
});

const paths = ['assets/actor/boy/sprite.png', 'assets/actor/boy/face.png', 'assets/actor/girl.png', 'assets/lizenz.txt', 'held.png'];

test('completes one folder at a time, folders first', () => {
    const list = assetPathCompletions(paths, 'assets/', position(20))!;
    expect(list.suggestions.map(s => s.label)).toEqual(['actor/', 'lizenz.txt']);
    const actor = list.suggestions[0];
    expect(actor.sortText! < list.suggestions[1].sortText!).toBe(true);
    // choosing a folder opens the list for what is inside it
    expect(actor.command?.id).toBe('editor.action.triggerSuggest');
    // only the part after the last slash is replaced
    expect(actor.range).toMatchObject({ startColumn: 20, endColumn: 20 });
});

test('replaces what has been typed of the current folder or file name', () => {
    const list = assetPathCompletions(paths, 'assets/actor/gi', position(30))!;
    expect(list.suggestions.map(s => s.label)).toEqual(['boy/', 'girl.png']);
    expect(list.suggestions[0].range).toMatchObject({ startColumn: 28, endColumn: 30 });
});

test('offers the top level in an empty string, and nothing for an unknown folder', () => {
    expect(assetPathCompletions(paths, '', position(5))!.suggestions.map(s => s.label).sort()).toEqual(['assets/', 'held.png']);
    expect(assetPathCompletions(paths, 'bilder/', position(5))).toBeUndefined();
});
