// The words names are made of: per tongue, modifiers and nouns with their
// English glosses, lake words, group names by size, mythic sets and legends.
// Plain data (and each tongue's group-name rule); how they are combined is in
// names.ts.

/** A word and its English gloss */
export type Word = [form: string, gloss: string];

export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** How a peak is shaped, which picks Sanskrit's noun for it */
export type Shape = "plain" | "narrow" | "broad";

// --- Sanskrit -------------------------------------------------------------------

export const SK_MOD: Word[] = [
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
export const SK_NOUN: Record<Shape, Word[]> = {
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

export const SK_LAKE: Word[] = [
  ["sarovara", "lake"],
  ["saras", "lake"],
  ["hrada", "mere"],
  ["kuṇḍa", "pool"],
  ["puṣkara", "lotus pool"],
  ["tīrtha", "sacred ford"],
];
// Lakes are where the sacred lives: nectar, the mind, nymphs, serpent kings.
// Glosses starting "of" follow their noun: "lake of the mind".
export const SK_LAKE_MOD: Word[] = [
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

export type MythicSet = {
  name: string;
  gloss: string;
  members: string[];
  /** Who gets which member name: tallest first (default), lowest first, or by bearing E, S, W, N */
  order?: "asc" | "compass";
};

export const SK_SETS: Record<number, MythicSet[]> = {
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
export const SK_COUNT: Word[] = [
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
export const SK_DUO: Word[] = [
  ["Pitāputra", "father and son"],
  ["Mātāputrī", "mother and daughter"],
  ["Guruśiṣya", "teacher and student"],
];

// --- The other tongues ----------------------------------------------------------------

export type Tongue = {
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

export const OTHERS = {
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
} satisfies Record<string, Tongue>;
export type OtherTongue = keyof typeof OTHERS;
export const OTHER_KEYS = Object.keys(OTHERS) as OtherTongue[];

/** Every tongue a name can be in. Sanskrit has its own rules; the rest are OTHERS. */
export type TongueName = "sanskrit" | OtherTongue;

// --- Legends --------------------------------------------------------------------

// Legendary lakes, rarely found: the holy lakes of each tongue's lore
export const LEGENDS: Record<TongueName, Word[]> = {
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
