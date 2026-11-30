// Names for the peaks of the topo world.
//
// Every name is a pure function of the peak's tile and the seed, so a peak
// keeps its name however the view moves. A name is built from words of one
// "tongue": the world is split into jittered Voronoi regions of tiles, each
// with one tongue, so neighbouring peaks sound related and borders appear every
// few screens. Sanskrit joins its words with sandhi (nīla + adri = Nīlādri);
// the others compound or juxtapose words in their own order.
//
// Lakes are named the same way, from the point a LakeTracker identifies them
// by, in the tongue of the peak tile that point lies in.
//
// Peaks closer together than LINK tiles form a group (the connected component),
// named for its size: Trikūṭa ("three summits"), De Tre Søstre... Rarely, a
// Sanskrit group is a mythic set whose members take its names, like the five
// Pāṇḍava brothers, tallest first, or the guardians of the four directions,
// by compass bearing.

import { hash3, type TopoSettings } from "./terrain";

type Word = [form: string, gloss: string];

const pick = <T>(a: readonly T[], u: number) => a[Math.floor(u * a.length)];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// --- Sanskrit -------------------------------------------------------------------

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

const SK_MOD: Word[] = [
  ["śveta", "white"],
  ["nīla", "blue"],
  ["hima", "snow"],
  ["candra", "moon"],
  ["sūrya", "sun"],
  ["agni", "fire"],
  ["megha", "cloud"],
  ["vāyu", "wind"],
  ["ratna", "jewel"],
  ["svarṇa", "golden"],
  ["indra", "Indra's"],
  ["deva", "gods'"],
  ["tārā", "star"],
  ["kāla", "dark"],
  ["aruṇa", "dawn-red"],
  ["nāga", "serpent"],
  ["garuḍa", "eagle"],
  ["siṃha", "lion"],
  ["padma", "lotus"],
  ["vajra", "thunderbolt"],
  ["ākāśa", "sky"],
  ["ananta", "endless"],
  ["rudra", "storm"],
  ["ṛṣi", "sage's"],
];
const SK_NOUN: Record<Shape, Word[]> = {
  plain: [
    ["giri", "mountain"],
    ["śikhara", "crest"],
    ["adri", "rock"],
    ["śaila", "crag"],
    ["ālaya", "abode"],
    ["parvata", "mountain"],
  ],
  narrow: [
    ["śṛṅga", "horn"],
    ["sūci", "needle"],
  ],
  broad: [
    ["kūṭa", "summit"],
    ["acala", "immovable one"],
    ["parvata", "mountain"],
  ],
};

const SK_LAKE: Word[] = [
  ["sarovara", "lake"],
  ["saras", "lake"],
  ["hrada", "mere"],
  ["kuṇḍa", "pool"],
  ["puṣkara", "lotus pool"],
  ["tīrtha", "sacred ford"],
];
// Lakes are where the sacred lives: nectar, the mind, nymphs, serpent kings.
// Glosses starting "of" follow their noun: "lake of the mind".
const SK_LAKE_MOD: Word[] = [
  ["mānasa", "of the mind"],
  ["amṛta", "of nectar"],
  ["ānanda", "of bliss"],
  ["mokṣa", "of liberation"],
  ["svapna", "of dreams"],
  ["dhyāna", "of meditation"],
  ["śānti", "of peace"],
  ["brahma", "of Brahmā"],
  ["apsarā", "of the nymphs"],
  ["nāgarāja", "of the serpent king"],
  ["soma", "of soma"],
];

type MythicSet = {
  name: string;
  gloss: string;
  members: string[];
  /** Who gets which member name: tallest first (default), lowest first, or by bearing E, S, W, N */
  order?: "asc" | "compass";
};

const SK_SETS: Record<number, MythicSet[]> = {
  2: [
    {
      name: "Naranārāyaṇa",
      gloss: "the twin sages",
      members: ["Nara", "Nārāyaṇa"],
    },
    {
      name: "Aśvinau",
      gloss: "the Aśvin twins",
      members: ["Nāsatya", "Dasra"],
    },
    {
      name: "Mitrāvaruṇa",
      gloss: "Mitra and Varuṇa",
      members: ["Mitra", "Varuṇa"],
    },
    {
      name: "Dyāvāpṛthivī",
      gloss: "heaven and earth",
      members: ["Dyaus", "Pṛthivī"],
    },
  ],
  3: [
    {
      name: "Trimūrti",
      gloss: "the three forms",
      members: ["Śiva", "Viṣṇu", "Brahmā"],
    },
    {
      name: "Triveṇī",
      gloss: "the three braided rivers",
      members: ["Gaṅgā", "Yamunā", "Sarasvatī"],
    },
    {
      name: "Tridevī",
      gloss: "the three goddesses",
      members: ["Pārvatī", "Lakṣmī", "Sarasvatī"],
    },
    {
      name: "Trilokī",
      gloss: "the three worlds",
      members: ["Bhūḥ", "Bhuvaḥ", "Svaḥ"],
      order: "asc",
    },
    {
      name: "Triguṇa",
      gloss: "the three qualities",
      members: ["Sattva", "Rajas", "Tamas"],
    },
  ],
  4: [
    {
      name: "Caturdikpāla",
      gloss: "guardians of the four quarters",
      members: ["Indra", "Yama", "Varuṇa", "Kubera"],
      order: "compass",
    },
    {
      name: "Caturveda",
      gloss: "the four Vedas",
      members: ["Ṛg", "Yajur", "Sāma", "Atharva"],
    },
  ],
  5: [
    {
      name: "Pañcapāṇḍava",
      gloss: "the five Pāṇḍava brothers",
      members: ["Bhīma", "Arjuna", "Yudhiṣṭhira", "Nakula", "Sahadeva"],
    },
  ],
  6: [
    {
      name: "Ṣaḍṛtu",
      gloss: "the six seasons",
      members: ["Vasanta", "Grīṣma", "Varṣā", "Śarad", "Hemanta", "Śiśira"],
    },
  ],
  7: [
    {
      name: "Saptarṣi",
      gloss: "the seven sages",
      members: [
        "Vasiṣṭha",
        "Marīci",
        "Atri",
        "Aṅgiras",
        "Pulastya",
        "Pulaha",
        "Kratu",
      ],
    },
  ],
  8: [
    {
      name: "Aṣṭavasu",
      gloss: "the eight Vasus",
      members: [
        "Agni",
        "Pṛthvī",
        "Vāyu",
        "Antarikṣa",
        "Āditya",
        "Dyaus",
        "Candra",
        "Nakṣatra",
      ],
    },
  ],
  9: [
    {
      name: "Navagraha",
      gloss: "the nine planets",
      members: [
        "Sūrya",
        "Candra",
        "Maṅgala",
        "Budha",
        "Bṛhaspati",
        "Śukra",
        "Śani",
        "Rāhu",
        "Ketu",
      ],
    },
  ],
};

// Plain group names, by size
const SK_COUNT: Word[] = [
  ["", ""],
  ["", ""],
  ["Yamala", "the twins"],
  ["Trikūṭa", "three summits"],
  ["Caturśṛṅga", "four horns"],
  ["Pañcacūlī", "five crests"],
  ["Ṣaṭkūṭa", "six summits"],
  ["Saptaśṛṅga", "seven horns"],
  ["Aṣṭakūṭa", "eight summits"],
  ["Navaśikhara", "nine crests"],
];
// A pair where one peak towers over the other
const SK_DUO: Word[] = [
  ["Pitāputra", "father and son"],
  ["Mātāputrī", "mother and daughter"],
  ["Guruśiṣya", "teacher and student"],
];
/** Share of Sanskrit groups that are mythic sets rather than plain counts */
const MYTHIC_SHARE = 0.25;

// --- The other tongues ----------------------------------------------------------------

type Tongue = {
  mods: Word[];
  nouns: Word[];
  /** Words for a lake, used in place of `nouns` */
  lakes: Word[];
  /** Spiritual modifiers, only for lakes */
  lakeMods: Word[];
  /** Joins an "of" modifier to its noun (Kami-no-ike) */
  ofJoin?: string;
  /** Modifiers up to this long compound with the lake word (Namtso, Latso) */
  joinShort?: number;
  /** "great", as a prefix or (if `after`) a suffix */
  great: Word;
  after?: boolean;
  /** compound into one word (Kumoyama) rather than two (Yuraq Rasu) */
  join?: boolean;
  /** noun before its modifier (Sgùrr Dearg) */
  nounFirst?: boolean;
  /** group name for n peaks; u picks between variants */
  group: (n: number, u: number) => Word;
};

const siblings = (u: number, sisters: string, brothers: string) =>
  u < 0.5 ? ([sisters, "sisters"] as const) : ([brothers, "brothers"] as const);
const NUM_EN = [
  "",
  "",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
];

const OTHERS: Record<string, Tongue> = {
  tibetan: {
    mods: [
      ["karpo", "white"],
      ["nagpo", "black"],
      ["serpo", "golden"],
      ["chomo", "goddess"],
      ["lha", "god"],
      ["nyima", "sun"],
      ["dawa", "moon"],
      ["gang", "snow"],
    ],
    nouns: [
      ["ri", "mountain"],
      ["kangri", "snow peak"],
      ["tse", "peak"],
    ],
    lakes: [["tso", "lake"]],
    // la-tso: a soul lake, where a person's or a people's spirit dwells
    lakeMods: [
      ["la", "soul"],
      ["nam", "heavenly"],
      ["yu", "turquoise"],
      ["lhamo", "of the goddess"],
      ["khandro", "of the sky-dancers"],
      ["sangwa", "secret"],
      ["drolma", "of Tārā"],
    ],
    joinShort: 3,
    great: ["chen", "great"],
    after: true,
    group: (n) => {
      if (n === 3) return ["Rigsum Gönpo", "the three protectors"];
      const num = [
        "",
        "",
        "nyi",
        "sum",
        "zhi",
        "nga",
        "druk",
        "dün",
        "gyé",
        "gu",
      ];
      return ["Ri " + cap(num[n]), NUM_EN[n] + " mountains"];
    },
  },
  quechua: {
    mods: [
      ["yuraq", "white"],
      ["yana", "black"],
      ["puka", "red"],
      ["inti", "sun"],
      ["killa", "moon"],
      ["kuntur", "condor"],
      ["waman", "falcon"],
    ],
    nouns: [
      ["urqu", "mountain"],
      ["rasu", "snow peak"],
      ["qaqa", "crag"],
      ["punta", "point"],
    ],
    lakes: [["qucha", "lake"]],
    // Amaru, the serpent of the waters (Mama Qucha herself is a legend)
    lakeMods: [
      ["willka", "sacred"],
      ["amaru", "of the serpent"],
      ["ñusta", "of the princess"],
      ["pacha", "of the world"],
      ["ch'aska", "of the morning star"],
    ],
    great: ["hatun", "great"],
    group: (n) => {
      const num = [
        "",
        "",
        "iskay",
        "kimsa",
        "tawa",
        "pichqa",
        "suqta",
        "qanchis",
        "pusaq",
        "isqun",
      ];
      return [cap(num[n]) + " Ñaña", NUM_EN[n] + " sisters"];
    },
  },
  japanese: {
    mods: [
      ["shiro", "white"],
      ["kuro", "black"],
      ["aka", "red"],
      ["kumo", "cloud"],
      ["tsuki", "moon"],
      ["hoshi", "star"],
      ["kaze", "wind"],
    ],
    nouns: [
      ["yama", "mountain"],
      ["dake", "peak"],
      ["mine", "ridge"],
    ],
    lakes: [
      ["ko", "lake"],
      ["ike", "pond"],
      ["numa", "marsh"],
    ],
    lakeMods: [
      ["kagami", "mirror"],
      ["kami", "of the gods"],
      ["ryū", "of the dragon"],
      ["yume", "of dreams"],
      ["kitsune", "of the fox spirit"],
      ["tennyo", "of the celestial maiden"],
      ["hotaru", "of fireflies"],
    ],
    ofJoin: "-no-",
    great: ["ō", "great"],
    join: true,
    group: (n) => {
      const num = [
        "",
        "",
        "ni",
        "san",
        "yon",
        "go",
        "roku",
        "nana",
        "hachi",
        "kyū",
      ];
      return [cap(num[n]) + "shimai", NUM_EN[n] + " sisters"];
    },
  },
  norse: {
    mods: [
      ["kvit", "white"],
      ["svart", "black"],
      ["rød", "red"],
      ["is", "ice"],
      ["ulv", "wolf"],
      ["ravn", "raven"],
      ["storm", "storm"],
    ],
    nouns: [
      ["tind", "peak"],
      ["fjell", "mountain"],
      ["horn", "horn"],
      ["egg", "ridge"],
    ],
    lakes: [
      ["vatn", "lake"],
      ["tjern", "tarn"],
      ["sjø", "lake"],
    ],
    // The nøkk sings from still water; elves dance on its mists
    lakeMods: [
      ["nøkke", "of the nix"],
      ["alve", "of the elves"],
      ["helge", "holy"],
      ["speil", "mirror"],
      ["draum", "of dreams"],
      ["norne", "of the Norns"],
      ["troll", "troll"],
    ],
    great: ["høg", "high"],
    join: true,
    group: (n, u) => {
      if (n === 2) return ["Tvillingene", "the twins"];
      const num = [
        "",
        "",
        "to",
        "tre",
        "fire",
        "fem",
        "seks",
        "syv",
        "åtte",
        "ni",
      ];
      const [no, en] = siblings(u, "Søstre", "Brødre");
      return [`De ${cap(num[n])} ${no}`, `the ${NUM_EN[n]} ${en}`];
    },
  },
  gaelic: {
    mods: [
      ["Dearg", "red"],
      ["Bàn", "white"],
      ["Dubh", "black"],
      ["Liath", "grey"],
      ["nan Iolaire", "of the eagles"],
      ["na Gaoithe", "of the wind"],
    ],
    nouns: [
      ["sgùrr", "peak"],
      ["beinn", "mountain"],
      ["stob", "point"],
      ["càrn", "cairn"],
    ],
    lakes: [
      ["loch", "loch"],
      ["lochan", "lochan"],
    ],
    // The each-uisge, the water-horse, waits in the deepest lochs
    lakeMods: [
      ["na Sìthe", "of the fairies"],
      ["an Eich-uisge", "of the water-horse"],
      ["na Caillich", "of the Cailleach"],
      ["nam Bòcan", "of the ghosts"],
      ["na h-Oidhche", "of the night"],
      ["nan Ròn", "of the seals"],
    ],
    great: ["Mòr", "great"],
    after: true,
    nounFirst: true,
    group: (n, u) => {
      if (n === 2) return ["Na Càraidean", "the twins"];
      const num = [
        "",
        "",
        "dà",
        "trì",
        "ceithir",
        "còig",
        "sia",
        "seachd",
        "ochd",
        "naoi",
      ];
      const [gd, en] = siblings(u, "Peathraichean", "Bràithrean");
      return [`Na ${cap(num[n])} ${gd}`, `the ${NUM_EN[n]} ${en}`];
    },
  },
};
const OTHER_KEYS = Object.keys(OTHERS);

// --- Peaks and groups -------------------------------------------------------------

type Shape = "plain" | "narrow" | "broad";

export type NamedPeak = {
  i: number; // tile
  j: number;
  key: string;
  x: number; // centre, in tiles of peak space
  y: number;
  height: number; // 0.6..1, relative
  name: string;
  gloss: string;
  tongue: string;
};

export type PeakGroup = {
  name: string;
  gloss: string;
  tongue: string;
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

export type NamedLake = { name: string; gloss: string; tongue: string };

// Legendary lakes, rarely found: the holy lakes of each tongue's lore
const LEGENDS: Record<string, Word[]> = {
  sanskrit: [
    ["Mānasarovara", "lake of the mind, holiest of lakes"],
    ["Rākṣasatāla", "lake of the demons"],
    ["Bindusarovara", "lake of the drop of Gaṅgā"],
    ["Amṛtasaras", "pool of the nectar of immortality"],
    ["Kṣīrasāgara", "the ocean of milk, where Viṣṇu sleeps"],
    ["Pampāsaras", "lake of Pampā, where Rāma grieved"],
  ],
  tibetan: [
    ["Lhamo Latso", "oracle lake of the goddess"],
    ["Mapham Yumtso", "the unconquerable turquoise lake"],
    ["Yamdrok Tso", "turquoise lake of the high pastures"],
  ],
  quechua: [
    ["Titiqaqa", "rock of the puma, where the sun was born"],
    ["Mama Qucha", "mother of all waters"],
  ],
  japanese: [
    ["Ama-no-manai", "the well of heaven"],
    ["Ryūjin-no-ike", "pond of the dragon king"],
  ],
  norse: [
    ["Urðarbrunnr", "the well of fate, under the world tree"],
    ["Mímisbrunnr", "Mímir's well of wisdom"],
    ["Hvergelmir", "the roaring spring"],
  ],
  gaelic: [
    ["Tìr fo Thuinn", "the land beneath the waves"],
    ["Tobar na h-Òige", "the well of youth"],
  ],
};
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

  const tongueAt = (i: number, j: number) => {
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
    // Same hashes as the peaks in terrain.ts
    if (hash3(i, j, seed) < S.peakChance) {
      const height = 0.6 + 0.4 * hash3(i, j, seed + 3);
      const width = hash3(i, j, seed + 4);
      const h = (k: number) => hash3(i, j, seed + 10 + k);
      const tall = height > 0.92;
      const shape: Shape =
        width < 0.2 ? "narrow" : width > 0.8 ? "broad" : "plain";
      const tongue = tongueAt(i, j);
      const [name, gloss] =
        tongue === "sanskrit"
          ? nameSanskrit(h, tall, shape)
          : nameOther(OTHERS[tongue], h, tall);
      p = {
        i,
        j,
        key,
        x: i + 0.15 + 0.7 * hash3(i, j, seed + 1),
        y: j + 0.15 + 0.7 * hash3(i, j, seed + 2),
        height,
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
    const votes = new Map<string, number>();
    for (const m of members)
      votes.set(m.tongue, (votes.get(m.tongue) ?? 0) + 1);
    let tongue = anchor.tongue;
    votes.forEach((v, t) => {
      if (v > votes.get(tongue)!) tongue = t;
    });
    const base = { tongue, members, roles };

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
