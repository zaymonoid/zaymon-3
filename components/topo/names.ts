// Names for the peaks of the topo world.
//
// Every name is a pure function of the peak's tile and the seed, so a peak
// keeps its name however the view moves. A name is built from words of one
// "tongue": the world is split into jittered Voronoi regions of tiles, each
// with one tongue, so neighbouring peaks sound related and borders appear every
// few screens. Sanskrit joins its words with sandhi (nīla + adri = Nīlādri);
// the others compound or juxtapose words in their own order.
//
// Lakes are named the same way, from the point findLakes identifies them
// by, in the tongue of the peak tile that point lies in.
//
// Peaks closer together than LINK tiles form a group (the connected component),
// named for its size: Trikūṭa ("three summits"), De Tre Søstre... Rarely, a
// Sanskrit group is a mythic set whose members take its names, like the five
// Pāṇḍava brothers, tallest first, or the guardians of the four directions,
// by compass bearing.

import {
  cap,
  LEGENDS,
  OTHER_KEYS,
  OTHERS,
  SK_COUNT,
  SK_DUO,
  SK_LAKE,
  SK_LAKE_MOD,
  SK_MOD,
  SK_NOUN,
  SK_SETS,
  type Shape,
  type Tongue,
  type TongueName,
  type Word,
} from "./lexicon";
import { hash3, tilePeak, type TopoSettings } from "./terrain";

export type { TongueName } from "./lexicon";

const pick = <T>(a: readonly T[], u: number) => a[Math.floor(u * a.length)];

// --- Sandhi ----------------------------------------------------------------------

const A = "aā";
const I = "iī";
const U = "uū";
const VOWEL = "aāiīuūeoṛ";

/** Join two Sanskrit words with vowel sandhi. */
export function sandhi(a: string, b: string) {
  const l = a.slice(-1);
  const f = b[0];
  const r = b.slice(1);
  const s = a.slice(0, -1);
  if (A.includes(l)) {
    if (A.includes(f)) return s + "ā" + r;
    if (I.includes(f)) return s + "e" + r;
    if (U.includes(f)) return s + "o" + r;
    if (f === "e") return s + "ai" + r;
    if (f === "ṛ") return s + "ar" + r;
  }
  if (I.includes(l) && VOWEL.includes(f))
    return I.includes(f) ? s + "ī" + r : s + "y" + b;
  if (U.includes(l) && VOWEL.includes(f))
    return U.includes(f) ? s + "ū" + r : s + "v" + b;
  return a + b;
}

/** Share of Sanskrit groups that are mythic sets rather than plain counts */
const MYTHIC_SHARE = 0.25;

// --- Peaks and groups -------------------------------------------------------------

export type NamedPeak = {
  i: number; // tile
  j: number;
  key: string;
  x: number; // centre, in tiles of peak space
  y: number;
  height: number; // 0.6..1, relative
  name: string;
  gloss: string;
  tongue: TongueName;
};

export type PeakGroup = {
  /** Stable identity: the key of its anchor peak, the same from any member */
  key: string;
  name: string;
  gloss: string;
  tongue: TongueName;
  members: NamedPeak[];
  /** Member names from a mythic set, by peak key */
  roles: Map<string, string>;
};

export type Namer = {
  /** The peak in tile (i, j), named, or null if the tile has none */
  peak: (i: number, j: number) => NamedPeak | null;
  /** The group a peak belongs to, or null if it stands alone */
  group: (p: NamedPeak) => PeakGroup | null;
  /** The name of the lake identified by world corner (x, y) */
  lake: (x: number, y: number) => NamedLake;
};

export type NamedLake = { name: string; gloss: string; tongue: TongueName };

/** Share of lakes that are legendary */
const LEGEND_SHARE = 0.035;
/** Share of lakes named with a spiritual modifier rather than a plain one */
const SPIRITUAL_SHARE = 0.45;
/** Share of regions whose tongue is Sanskrit */
const SANSKRIT_SHARE = 0.35;
/** Tongue regions are about this many tiles across */
const REGION = 4;
/** Peaks closer than this, in tiles, are grouped */
const LINK = 0.75;
/** Bigger clusters aren't named as a group (and the search stops there) */
const MAX_GROUP = 9;
/** Caches are dropped past this many entries; everything is recomputable */
const CACHE_LIMIT = 20000;

export function createNamer(S: TopoSettings): Namer {
  const seed = S.seed;

  const tongueAt = (i: number, j: number): TongueName => {
    const ci = Math.floor(i / REGION);
    const cj = Math.floor(j / REGION);
    let best = Infinity;
    let a0 = ci;
    let b0 = cj;
    for (let b = cj - 1; b <= cj + 1; b++)
      for (let a = ci - 1; a <= ci + 1; a++) {
        const x = (a + hash3(a, b, seed + 50)) * REGION;
        const y = (b + hash3(a, b, seed + 51)) * REGION;
        const d = (x - i - 0.5) ** 2 + (y - j - 0.5) ** 2;
        if (d < best) {
          best = d;
          a0 = a;
          b0 = b;
        }
      }
    const u = hash3(a0, b0, seed + 52);
    if (u < SANSKRIT_SHARE) return "sanskrit";
    const k = Math.floor(
      ((u - SANSKRIT_SHARE) / (1 - SANSKRIT_SHARE)) * OTHER_KEYS.length,
    );
    return OTHER_KEYS[Math.min(k, OTHER_KEYS.length - 1)];
  };

  const nameSanskrit = (
    h: (k: number) => number,
    tall: boolean,
    shape: Shape,
  ): Word => {
    const m = pick(SK_MOD, h(0));
    const n = pick(SK_NOUN[shape], h(1));
    let w = sandhi(m[0], n[0]);
    let g = `${m[1]} ${n[1]}`;
    const great = tall && h(2) < 0.6;
    if (great) {
      w = sandhi("mahā", w);
      g = "great " + g;
    }
    if (!great && h(3) < 0.05) return ["Śrī " + cap(w), "holy " + g];
    return [cap(w), g];
  };

  const nameOther = (
    t: Tongue,
    h: (k: number) => number,
    tall: boolean,
    nouns = t.nouns,
    mods = t.mods,
  ): Word => {
    const m = pick(mods, h(0));
    const n = pick(nouns, h(1));
    let w = t.nounFirst
      ? `${cap(n[0])} ${m[0]}`
      : t.join
        ? cap(m[0] + n[0])
        : `${cap(m[0])} ${cap(n[0])}`;
    // "of the wind" follows its noun in English too: "point of the wind"
    const of = m[1].startsWith("of ");
    let g = of ? `${n[1]} ${m[1]}` : `${m[1]} ${n[1]}`;
    if (tall && h(2) < 0.6) {
      if (t.after) w = `${w} ${t.great[0]}`;
      else
        w = t.join
          ? cap(t.great[0] + w.toLowerCase())
          : `${cap(t.great[0])} ${w}`;
      g = `${t.great[1]} ${g}`;
    }
    return [w, g];
  };

  const nameLake = (
    t: Tongue,
    h: (k: number) => number,
    spiritual: boolean,
  ): Word => {
    const m = pick(spiritual ? t.lakeMods : t.mods, h(0));
    const n = pick(t.lakes, h(1));
    const of = m[1].startsWith("of ");
    const g = of ? `${n[1]} ${m[1]}` : `${m[1]} ${n[1]}`;
    if (of && t.ofJoin) return [cap(m[0]) + t.ofJoin + n[0], g];
    if (t.joinShort && Array.from(m[0]).length <= t.joinShort)
      return [cap(m[0] + n[0]), g];
    return [nameOther(t, () => 0, false, [n], [m])[0], g];
  };

  const peaks = new Map<string, NamedPeak | null>();
  const peak = (i: number, j: number) => {
    const key = `${i},${j}`;
    const hit = peaks.get(key);
    if (hit !== undefined) return hit;
    if (peaks.size > CACHE_LIMIT) peaks.clear();
    let p: NamedPeak | null = null;
    const tp = tilePeak(S, i, j);
    if (tp) {
      const h = (k: number) => hash3(i, j, seed + 10 + k);
      const tall = tp.height > 0.92;
      const shape: Shape =
        tp.width < 0.2 ? "narrow" : tp.width > 0.8 ? "broad" : "plain";
      const tongue = tongueAt(i, j);
      const [name, gloss] =
        tongue === "sanskrit"
          ? nameSanskrit(h, tall, shape)
          : nameOther(OTHERS[tongue], h, tall);
      p = {
        i,
        j,
        key,
        x: tp.cx,
        y: tp.cy,
        height: tp.height,
        name,
        gloss,
        tongue,
      };
    }
    peaks.set(key, p);
    return p;
  };

  const nameGroup = (members: NamedPeak[]): PeakGroup => {
    // Members in tile order, so the anchor (and every hash) is the same from any member
    members.sort((a, b) => a.j - b.j || a.i - b.i);
    const anchor = members[0];
    const n = members.length;
    const u = hash3(
      Math.floor(hash3(anchor.i, anchor.j, seed + 70) * 1e9),
      anchor.i ^ anchor.j,
      71,
    );
    const u2 = hash3(anchor.j, anchor.i, seed + 72);
    const byHeight = [...members].sort((a, b) => b.height - a.height);
    const roles = new Map<string, string>();
    // A group straddling a border takes the tongue most of its peaks speak
    // (the anchor's, on a tie)
    const votes = new Map<TongueName, number>();
    for (const m of members)
      votes.set(m.tongue, (votes.get(m.tongue) ?? 0) + 1);
    let tongue = anchor.tongue;
    votes.forEach((v, t) => {
      if (v > votes.get(tongue)!) tongue = t;
    });
    const base = { key: anchor.key, tongue, members, roles };

    if (tongue !== "sanskrit") {
      const [name, gloss] = OTHERS[tongue].group(n, u);
      return { ...base, name, gloss };
    }
    // One peak towering over the rest: a family, not siblings
    const top = byHeight[0];
    if (top.height > 1.25 * byHeight[1].height && top.tongue === "sanskrit") {
      if (n === 2) {
        const [name, gloss] = pick(SK_DUO, u);
        return { ...base, name, gloss };
      }
      const head = top.name.replace(/^Śrī /, "");
      return {
        ...base,
        name: cap(sandhi(head.toLowerCase(), "parivāra")),
        gloss: `${head} and its retinue`,
      };
    }
    const sets = SK_SETS[n];
    if (u2 >= MYTHIC_SHARE || !sets) {
      const [name, gloss] = SK_COUNT[n];
      return { ...base, name, gloss };
    }
    const set = pick(sets, u);
    let order = set.order === "asc" ? [...byHeight].reverse() : byHeight;
    if (set.order === "compass") {
      const cx = members.reduce((t, p) => t + p.x, 0) / n;
      const cy = members.reduce((t, p) => t + p.y, 0) / n;
      // E, S, W, N (y grows downward); each direction takes the best-aligned peak left
      const left = [...members];
      order = [];
      for (let d = 0; d < 4; d++) {
        const ang = (d * Math.PI) / 2;
        let bi = 0;
        let bv = -Infinity;
        left.forEach((p, k) => {
          const v = Math.cos(Math.atan2(p.y - cy, p.x - cx) - ang);
          if (v > bv) {
            bv = v;
            bi = k;
          }
        });
        order.push(left.splice(bi, 1)[0]);
      }
    }
    order.forEach((p, k) => roles.set(p.key, set.members[k]));
    return { ...base, name: set.name, gloss: set.gloss };
  };

  // The connected component of peaks closer than LINK: the same set from any
  // member, so a group is stable however the view moves.
  const groups = new Map<string, PeakGroup | null>();
  const group = (p: NamedPeak) => {
    const hit = groups.get(p.key);
    if (hit !== undefined) return hit;
    if (groups.size > CACHE_LIMIT) groups.clear();
    const seen = new Map([[p.key, p]]);
    const queue = [p];
    let tooBig = false;
    while (queue.length && !tooBig) {
      const a = queue.pop()!;
      for (let j = a.j - 1; j <= a.j + 1; j++)
        for (let i = a.i - 1; i <= a.i + 1; i++) {
          const b = peak(i, j);
          if (!b || seen.has(b.key) || Math.hypot(b.x - a.x, b.y - a.y) >= LINK)
            continue;
          seen.set(b.key, b);
          queue.push(b);
          if (seen.size > MAX_GROUP) tooBig = true;
        }
    }
    const members = Array.from(seen.values());
    const g = !tooBig && members.length > 1 ? nameGroup(members) : null;
    for (const m of members) groups.set(m.key, g);
    return g;
  };

  const lakes = new Map<string, NamedLake>();
  const lake = (x: number, y: number) => {
    const key = `${x},${y}`;
    const hit = lakes.get(key);
    if (hit) return hit;
    if (lakes.size > CACHE_LIMIT) lakes.clear();
    // The tongue of the peak tile the point lies in (peak space is (x, y * 2))
    const T = S.peakTile;
    const tongue = tongueAt(Math.floor(x / T), Math.floor((y * 2) / T));
    const h = (k: number) => hash3(x, y, seed + 90 + k);
    const spiritual = h(2) < SPIRITUAL_SHARE;
    let name: string;
    let gloss: string;
    if (h(3) < LEGEND_SHARE) {
      // Rehashed: neighbouring z values of hash3 are correlated
      const u = hash3(Math.floor(h(4) * 1e9), x ^ y, 97);
      [name, gloss] = pick(LEGENDS[tongue], u);
    } else if (tongue === "sanskrit") {
      const m = pick(spiritual ? SK_LAKE_MOD : SK_MOD, h(0));
      const n = pick(SK_LAKE, h(1));
      name = cap(sandhi(m[0], n[0]));
      gloss = m[1].startsWith("of ") ? `${n[1]} ${m[1]}` : `${m[1]} ${n[1]}`;
    } else {
      [name, gloss] = nameLake(OTHERS[tongue], h, spiritual);
    }
    const named = { name, gloss, tongue };
    lakes.set(key, named);
    return named;
  };

  return { peak, group, lake };
}

/** Every character a label can use, for the glyph atlas. */
export function nameCharacters() {
  const words: string[] = [
    "Śrī mahā parivāra",
    "abcdefghijklmnopqrstuvwxyz",
    "0123456789 -'",
  ];
  for (const w of [
    ...SK_MOD,
    ...Object.values(SK_NOUN).flat(),
    ...SK_COUNT,
    ...SK_DUO,
    ...SK_LAKE,
    ...SK_LAKE_MOD,
    ...Object.values(LEGENDS).flat(),
  ])
    words.push(...w);
  for (const sets of Object.values(SK_SETS))
    for (const s of sets) words.push(s.name, s.gloss, ...s.members);
  for (const t of Object.values(OTHERS)) {
    for (const w of [...t.mods, ...t.nouns, ...t.lakes, ...t.lakeMods, t.great])
      words.push(...w);
    for (let n = 2; n <= MAX_GROUP; n++)
      for (const u of [0, 1]) words.push(...t.group(n, u));
  }
  const chars = new Set<string>();
  for (const w of words)
    for (const ch of w + w.toUpperCase() + w.toLowerCase()) chars.add(ch);
  chars.delete(" ");
  return Array.from(chars);
}
