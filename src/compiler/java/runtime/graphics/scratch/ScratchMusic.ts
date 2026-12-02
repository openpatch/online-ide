import { Howl, Howler } from "howler";
import type { Interpreter } from "../../../../common/interpreter/Interpreter";
import { getMusicGroupVolume, ScratchSounds, setSoundGroupVolume, storeMusicGroupVolume } from "./ScratchSounds";
import { ScratchWorkspaceAssets } from "./ScratchWorkspaceAssets";

/**
 * 7.0's Window.playMusic(): one looping track that plays on across stages, in the
 * music volume group. As the desktop streams long Ogg files, the track plays
 * through an HTML5 audio element (Howler's html5 mode), which streams too. The
 * track playing already plays on when asked for again; a new one replaces it,
 * crossfading over the given seconds.
 */
interface Track { howl: any; id: number; }

let current: Track | undefined;
/** The track asked for, until stopMusic(): what isMusicPlaying() reports, also while loading. */
let requested: string | undefined;
const watchedInterpreters = new WeakSet<Interpreter>();

export function playMusic(path: string, seconds: number) {
    if (path === requested) return;
    fadeOut(seconds);
    const own = ScratchWorkspaceAssets.getSound(path);
    const url = own?.url ?? ScratchSounds.resolveUrl(path);
    if (!url) {
        console.warn(`Scratch: could not play the music '${path}'. Known sounds include: ${ScratchSounds.sampleNames()} …`);
        requested = undefined;
        return;
    }
    requested = path;
    // playMusic() mostly runs from a key or mouse handler: a valid gesture to resume audio
    const ctx = (Howler as any)?.ctx;
    if (ctx && ctx.state === "suspended") ctx.resume();
    const howl = new Howl({
        src: [url], html5: true, loop: true,
        ...(own?.format ? { format: [own.format] } : {}),
    });
    const id = howl.play();
    if (typeof id !== "number") return;
    const track: Track = { howl, id };
    current = track;
    const fade = seconds > 0;
    howl.volume(fade ? 0 : getMusicGroupVolume(), id);
    if (fade) howl.fade(0, getMusicGroupVolume(), seconds * 1000, id);
    howl.once("loaderror", () => {
        if (current !== track) return;
        console.warn(`Scratch: could not load the music '${path}'.`);
        current = undefined;
        requested = undefined;
    });
}

export function stopMusic() {
    fadeOut(0);
    requested = undefined;
}

export function isMusicPlaying(): boolean {
    return requested !== undefined;
}

export function setMusicVolume(volume: number) {
    storeMusicGroupVolume(volume);
    if (current) current.howl.volume(getMusicGroupVolume(), current.id);
}

function fadeOut(seconds: number) {
    const track = current;
    current = undefined;
    if (!track) return;
    const { howl, id } = track;
    if (seconds > 0) {
        howl.once("fade", () => { howl.stop(id); howl.unload(); }, id);
        howl.fade(howl.volume(id) as number, 0, seconds * 1000, id);
    } else {
        howl.stop(id);
        howl.unload();
    }
}

/**
 * Music loops, so it must end with the program; and the volumes are statics of
 * the library that would outlive a run here, so every run starts at 100 again.
 */
export function resetMusicOnEveryRun(interpreter: Interpreter) {
    // an interpreter without events (as in some tests) has no runs to tell apart
    if (!interpreter?.eventManager || watchedInterpreters.has(interpreter)) return;
    watchedInterpreters.add(interpreter);
    interpreter.eventManager.on("stop", () => stopMusic());
    interpreter.eventManager.on("resetRuntime", () => {
        stopMusic();
        setMusicVolume(1);
        setSoundGroupVolume(1);
    });
}
