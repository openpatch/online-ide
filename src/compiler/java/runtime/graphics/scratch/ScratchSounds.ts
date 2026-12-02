import { Howl, Howler } from "howler";
import { resolveAssetUrl } from "./ScratchAssetUrls";
import { ScratchWorkspaceAssets } from "./ScratchWorkspaceAssets";

/**
 * The OGG files copied by src/development/scratchAssetsGenerator.js, imported as
 * URLs — the same treatment the costume atlases get, so Vite hashes them, emits
 * them and rewrites every URL relative to this module. That is what makes the
 * embedded build work from a subdirectory (a Hyperbook serves it below
 * /__hyperbook_assets/), where a path from the site root would 404.
 *
 * Only the URLs are eager, not the audio: the files are fetched when a sound is
 * first played. `assetsInlineLimit` in vite.config-common.ts keeps them out of
 * the bundle — two thirds are small enough that they would otherwise be inlined
 * as 1.3 MB of base64.
 */
const SOUND_URLS = import.meta.glob<string>("/assets/sounds/scratch/*.ogg", {
    query: "?url",
    import: "default",
    eager: true,
});

/**
 * 7.0's two volume groups (Window.setSoundVolume / setMusicVolume), 0..1: every
 * sound a sprite or stage plays is heard at its own volume times the sound
 * group's, the music (ScratchMusic) at the music group's.
 */
let soundGroupVolume = 1;
let musicGroupVolume = 1;
/** Sounds playing now, so a new group volume reaches them at once. */
const livingSounds = new Set<ScratchSound>();

export function getSoundGroupVolume(): number { return soundGroupVolume; }
export function setSoundGroupVolume(volume: number) {
    soundGroupVolume = Math.max(0, Math.min(1, volume));
    for (const sound of livingSounds) sound.applyVolume();
}
export function getMusicGroupVolume(): number { return musicGroupVolume; }
/** Only the value: ScratchMusic applies it to the track. */
export function storeMusicGroupVolume(volume: number) {
    musicGroupVolume = Math.max(0, Math.min(1, volume));
}

/**
 * One playable sound instance, mirroring org.openpatch.scratch.internal.Sound.
 * Every sprite owns its own instances, so ten sprites playing the same sound are
 * heard ten times at once — but a single instance only plays once at a time.
 */
export class ScratchSound {
    /** One Howler group per file; playback IDs belong to individual sprites. */
    private static howls: Map<string, any> = new Map();
    private howl?: any;
    private soundId?: number;
    private volume: number = 1;
    private finishPlayback?: () => void;

    constructor(public name: string, private url: string, private format?: string) { }

    copy(): ScratchSound {
        const sound = new ScratchSound(this.name, this.url, this.format);
        sound.volume = this.volume;
        return sound;
    }

    private getHowl(): any {
        const key = JSON.stringify([this.url, this.format]);
        let howl = ScratchSound.howls.get(key);
        if (!howl) {
            howl = new Howl({
                src: [this.url], preload: true, html5: false,
                ...(this.format ? { format: [this.format] } : {}),
            });
            ScratchSound.howls.set(key, howl);
        }
        return howl;
    }

    play() {
        if (this.isPlaying()) return;
        // Chrome starts the Web Audio context suspended and Howler's auto-unlock does
        // not always fire for canvas interaction. playSound() is virtually always
        // reached from a key/mouse handler, so resuming here is a valid user gesture.
        const ctx = (Howler as any)?.ctx;
        if (ctx && ctx.state === "suspended") ctx.resume();
        const howl = this.getHowl();
        // Passing the default sprite explicitly avoids Howler resuming another
        // sprite's sole queued play while the shared file is still loading.
        const id = howl.play("__default");
        if (typeof id !== "number") return;
        this.howl = howl;
        this.soundId = id;
        // A queued play counts as playing, just like desktop Sound. Otherwise a
        // run() loop can queue hundreds of plays while the file is still loading.
        const finish = () => {
            howl.off("end", finish, id);
            howl.off("stop", finish, id);
            howl.off("playerror", finish, id);
            howl.off("loaderror", finish);
            if (this.soundId === id) {
                this.soundId = undefined;
                this.finishPlayback = undefined;
                livingSounds.delete(this);
            }
        };
        this.finishPlayback = finish;
        howl.once("end", finish, id);
        howl.once("stop", finish, id);
        howl.once("playerror", finish, id);
        howl.once("loaderror", finish);
        livingSounds.add(this);
        this.applyVolume();
    }

    /** Its own volume times the sound group's, on the playback it has. */
    applyVolume() {
        if (this.howl && this.soundId !== undefined) this.howl.volume(this.volume * soundGroupVolume, this.soundId);
    }

    stop() {
        if (this.howl && this.soundId !== undefined) this.howl.stop(this.soundId);
        this.finishPlayback?.();
    }

    isPlaying(): boolean {
        return this.soundId !== undefined;
    }

    getVolume(): number { return this.volume * 100; }

    setVolume(percent: number) {
        this.volume = Math.max(0, Math.min(1, percent / 100));
        this.applyVolume();
    }
}

/**
 * Registry of the built-in kenney.nl sounds bundled with the Scratch library.
 * The 266 names come from the imports above, so the registry needs no manifest
 * and no loading step; the OGG files themselves are only fetched when a sound is
 * first played. Lookup is case-insensitive by bare name (`"handleCoins"`), with
 * an optional `.ogg` suffix students might copy from the sound list.
 */
export class ScratchSounds {
    /** lower-cased bare name -> asset URL */
    private static urls: Map<string, string> = new Map();
    /** lower-cased bare name -> exact name as shipped, for error messages */
    private static names: Map<string, string> = new Map();

    static {
        for (const [path, url] of Object.entries(SOUND_URLS)) {
            const name = path.substring(path.lastIndexOf("/") + 1).replace(/\.ogg$/i, "");
            this.urls.set(name.toLowerCase(), url);
            this.names.set(name.toLowerCase(), name);
        }
    }

    static has(name: string): boolean {
        return this.urls.has(name.replace(/\.ogg$/i, "").toLowerCase());
    }

    /**
     * Resolve a built-in sound name or a user path/URL to a playable URL.
     * Built-in names win; anything containing a slash or a file extension other
     * than a known built-in is a path or URL; a relative path is relative to
     * the project folder (see ScratchAssetUrls).
     */
    static resolveUrl(nameOrPath: string): string | undefined {
        const bare = nameOrPath.replace(/\.ogg$/i, "");
        const url = this.urls.get(bare.toLowerCase());
        if (url) return url;
        if (/^(https?:)?\/\//.test(nameOrPath) || nameOrPath.indexOf("/") >= 0 || /\.[a-z0-9]{2,4}$/i.test(nameOrPath)) {
            return resolveAssetUrl(nameOrPath);
        }
        return undefined;
    }

    static create(name: string, nameOrPath: string): ScratchSound | undefined {
        // a sound file of the workspace, by the path the desktop would read
        const own = ScratchWorkspaceAssets.getSound(nameOrPath);
        if (own) return new ScratchSound(name, own.url, own.format);
        const url = this.resolveUrl(nameOrPath);
        return url ? new ScratchSound(name, url) : undefined;
    }

    /** Comma-separated sample of known names, for error messages. */
    static sampleNames(count: number = 5): string {
        return Array.from(this.names.values()).slice(0, count).join(", ");
    }
}

/**
 * Sound bank shared by Stage and Sprite — both expose the identical
 * addSound/playSound/stopSound/stopAllSounds/isSoundPlaying API.
 */
export class ScratchSoundBank {
    private sounds: ScratchSound[] = [];
    private volume: number = 100;
    private playbacks: ScratchSound[] = [];

    copy(): ScratchSoundBank {
        const bank = new ScratchSoundBank();
        bank.sounds = this.sounds.map(sound => sound.copy());
        bank.setVolume(this.volume);
        return bank;
    }

    add(name: string, path: string) {
        if (this.sounds.some(s => s.name === name)) return;
        const sound = ScratchSounds.create(name, path);
        if (!sound) {
            console.warn(`Scratch: unknown sound '${path}'. Known sounds include: ${ScratchSounds.sampleNames()} …`);
            return;
        }
        sound.setVolume(this.volume);
        this.sounds.push(sound);
    }

    private find(name: string): ScratchSound | undefined {
        return this.sounds.find(s => s.name === name);
    }

    play(name: string) {
        const sound = this.find(name);
        if (!sound) {
            const available = this.sounds.length ? this.sounds.map(s => `'${s.name}'`).join(", ") : "none added";
            console.warn(`Scratch: sound '${name}' not found. Available sounds: ${available}`);
            return;
        }
        sound.play();
    }

    playCopy(name: string, volume: number): ScratchSound {
        if (!Number.isFinite(volume)) throw new Error("Sound volume must be a finite percentage.");
        const source = this.find(name);
        if (!source) throw new Error(`No sound named '${name}'. Add it with addSound() before playing it.`);
        this.playbacks = this.playbacks.filter(sound => sound.isPlaying());
        const playback = source.copy();
        playback.setVolume(volume);
        playback.play();
        this.playbacks.push(playback);
        return playback;
    }

    stop(name: string) {
        this.find(name)?.stop();
        for (const sound of this.playbacks) if (sound.name === name) sound.stop();
        this.playbacks = this.playbacks.filter(sound => sound.isPlaying());
    }
    stopAll() {
        for (const sound of [...this.sounds, ...this.playbacks]) sound.stop();
        this.playbacks = [];
    }
    isPlaying(name: string): boolean {
        this.playbacks = this.playbacks.filter(sound => sound.isPlaying());
        return (this.find(name)?.isPlaying() ?? false) || this.playbacks.some(sound => sound.name === name);
    }

    setVolume(percent: number) {
        this.volume = Math.max(0, Math.min(100, percent));
        for (const s of this.sounds) s.setVolume(this.volume);
    }
    getVolume(): number { return this.volume; }
}
