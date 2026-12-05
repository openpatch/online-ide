import assetCatalog from './catalogs/assets.json';

/**
 * The names of the built-in costumes and sounds, from the release catalog, for
 * the editor: completing them and checking them while the program is written.
 * The runtime registries (ScratchCostumes, ScratchSounds) need their atlases
 * loaded first; these names do not.
 *
 * A costume is named by its bare name ("bunny1_stand") or, to tell apart two
 * sheets that have the same name, by sheet and name ("jumper/spring"); a sound
 * by its file name without ".ogg" ("handleCoins"). Lookups ignore case, as the
 * library's do.
 */
export type BuiltinAsset = { name: string, group: string };

export class ScratchBuiltinAssets {

    private static imageList: BuiltinAsset[] | undefined;
    private static soundList: BuiltinAsset[] | undefined;
    private static imageKeys: Set<string>;
    private static soundKeys: Set<string>;

    static images(): BuiltinAsset[] {
        if (!this.imageList) {
            const seen = new Set<string>();
            this.imageList = [];
            this.imageKeys = new Set();
            for (const image of assetCatalog.images) {
                this.imageKeys.add(image.name.toLowerCase());
                this.imageKeys.add((image.sheet + "/" + image.name).toLowerCase());
                // the first sheet wins a bare name, as in ScratchCostumes
                if (seen.has(image.name.toLowerCase())) continue;
                seen.add(image.name.toLowerCase());
                this.imageList.push({ name: image.name, group: image.sheet });
            }
        }
        return this.imageList;
    }

    static sounds(): BuiltinAsset[] {
        if (!this.soundList) {
            this.soundList = assetCatalog.sounds.map(sound => {
                const parts = sound.path.split("/");
                return { name: parts[parts.length - 1].replace(/\.ogg$/i, ""), group: parts[parts.length - 2] ?? "" };
            });
            this.soundKeys = new Set(this.soundList.map(sound => sound.name.toLowerCase()));
        }
        return this.soundList;
    }

    static hasImage(name: string): boolean {
        this.images();
        return this.imageKeys.has(name.toLowerCase());
    }

    static hasSound(name: string): boolean {
        this.sounds();
        return this.soundKeys.has(name.replace(/\.ogg$/i, "").toLowerCase());
    }

    /** The names closest to a mistyped one, best first. */
    static suggest(name: string, kind: "image" | "sound", count: number = 3): string[] {
        const candidates = (kind == "image" ? this.images() : this.sounds()).map(asset => asset.name);
        return closest(name, candidates, count);
    }
}

/**
 * The candidates closest to `word` by edit distance, ignoring case, best first;
 * only those near enough that a typo is a likely explanation.
 */
export function closest(word: string, candidates: string[], count: number): string[] {
    const lower = word.toLowerCase();
    const limit = Math.max(2, Math.floor(lower.length / 3));
    return candidates
        .map(candidate => ({ candidate, distance: editDistance(lower, candidate.toLowerCase(), limit) }))
        .filter(entry => entry.distance <= limit)
        .sort((a, b) => a.distance - b.distance || a.candidate.localeCompare(b.candidate))
        .slice(0, count)
        .map(entry => entry.candidate);
}

/** Levenshtein distance, giving up (returning limit + 1) once it exceeds `limit`. */
function editDistance(a: string, b: string, limit: number): number {
    if (Math.abs(a.length - b.length) > limit) return limit + 1;
    let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
        const current = [i];
        let best = i;
        for (let j = 1; j <= b.length; j++) {
            current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + (a[i - 1] == b[j - 1] ? 0 : 1));
            best = Math.min(best, current[j]);
        }
        if (best > limit) return limit + 1;
        previous = current;
    }
    return previous[b.length];
}
