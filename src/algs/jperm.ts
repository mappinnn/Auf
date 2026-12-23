/**
 * Cases and algorithms by J Perm (Dylan Wang), the first one per case being his recommendation.
 *
 * F2L: "Best F2L Algorithms", section 1, linked from https://jperm.net/3x3/cfop/f2l (2021-08-08).
 * Left out are the algorithms he highlights because they only work while another slot is still empty.
 * OLL and PLL: https://jperm.net/algs/2look/oll, /algs/2look/pll, /algs/oll and /algs/pll.
 */
export interface CaseSource {
  name: string;
  algs: string[];
}

export interface GroupSource {
  name: string;
  cases: CaseSource[];
}

const numbered = (first: number, cases: string[][]): CaseSource[] =>
  cases.map((algs, i) => ({ name: String(first + i), algs }));

/** Numbered in the order of the sheet, row by row. */
export const F2L: GroupSource[] = [
  {
    name: 'Both on top, white facing up',
    cases: numbered(1, [
      ["U2 (R U R') U (R U' R')", "y F R U2 R' F'"],
      ["y U2 (L' U' L) U' (L' U L)", "F' L' U2 L F"],
      ["U (R U2 R') U (R U' R')"],
      ["y U' (L' U2 L) U' (L' U L)"],
      [
        "U (R U' R') U' (R U' R' U R U' R')",
        "U (F R' F' R) U (R U R')",
        "y U L' U' (L2 F' L' F) (L' U L)",
        "y F' (U' L' U L) F (L' U L)",
      ],
      [
        "y U' (L' U L) U (L' U L U' L' U L)",
        "y U' (F' L F L') U' (L' U' L)",
        "U' R U (R2' F R F') (R U' R')",
        "F (U R U' R') F' (R U' R')",
      ],
      ["(R U2 R') U' (R U R')"],
      ["y (L' U2 L) U (L' U' L)"],
    ]),
  },
  {
    name: 'Both on top, colours on top differ',
    cases: numbered(9, [
      ["(R U R')"],
      ["y (L' U' L)"],
      ["U' (R U R') U (R U R')", "U2 (R U' R') U' (R U R')"],
      ["y U (L' U' L) U' (L' U' L)", "y U2 (L' U L) U (L' U' L)"],
      [
        "R' U2 R2 U R2' U R",
        "(R U' R') U (R U' R') U2 (R U' R')",
        "y U L' U2 L U' y' R U R'",
      ],
      [
        "y L U2 L2' U' L2 U' L'",
        "y (L' U L) U' (L' U L) U2 (L' U L)",
        "U' (R U2 R') U y (L' U' L)",
      ],
      ["U' (R U' R') U (R U R')"],
      ["y U (L' U L) U' (L' U' L)"],
    ]),
  },
  {
    name: 'Both on top, colours on top match',
    cases: numbered(17, [
      ["y U' (L' U L)"],
      ["U (R U' R')"],
      ["y U (L' U2 L) U2 (L' U L)", "r' U2 R2 U R2' U r"],
      ["U' (R U2 R') U2 (R U' R')", "y l U2 L2' U' L2 U' l'"],
      ["U' (R U R') U2 (R U' R')", "y U l' U L U' L' U' l"],
      ["y U (L' U' L) U2 (L' U L)", "U' r U' R' U R U r'"],
      [
        "M U (L F' L') U' M'",
        "y (L' U L) y' U2 (R U R')",
        "y' (R2' F R F' R) U2 (R' U R)",
        "y2 (f' L f) U2 (L U L')",
      ],
      [
        "y M U' (R' F R) U M'",
        "(R U' R') y U2 (L' U' L)",
        "y2 (L2 F' L' F L') U2 (L U' L')",
        "y' (f R' f') U2 R' U' R",
      ],
    ]),
  },
  {
    name: 'Edge in the slot',
    cases: numbered(25, [
      ["U (R U R') U2 (R U R')", "U' (R U2 R') U (R U R')", "y U (L' U L) U2 (L' U L)"],
      ["y U' (L' U' L) U2 (L' U' L)", "y U (L' U2 L) U' (L' U' L)", "U' R U' R' U2 R U' R'"],
      [
        "U (F' U' F) U' (R U R')",
        "y U2 (L' U' L) (F' L F L')",
        "y U' M' (U' L' U l) (L' U L)",
        "y' U2 (R' U' R) y U (R U' R')",
        "y' U2 R' U' M U' R U M'",
        "y2 U (f' L' f) U' (L U L')",
      ],
      [
        "y U' (F U F') U (L' U' L)",
        "U2 (R U R') (F R' F' R)",
        "U M' (U R U' r') (R U' R')",
        "y2 U2 (L U L') y' U' (L' U L)",
        "y2 U2 L U M U L' U' M'",
        "y' U' (f R f') U (R' U' R)",
      ],
      ["(U R U' R')3"],
      [
        "U' (R' F R F') (R U' R')",
        "(R U' R') (F' U2 F)",
        "y' R' U R' F R F' R",
        "y' U' (R' U2 R) (f R f')",
      ],
    ]),
  },
  {
    name: 'Corner in the slot',
    cases: numbered(31, [
      ["(R U R') U' (R U R')", "y M' (U' L' U L) (U' L' U l)", "y (L F' L' F)2"],
      ["y (L' U' L) U (L' U' L)", "M' (U R U' R') (U R U' r')", "(R' F R F')2"],
      ["(R U' R') U (R U' R')"],
      ["y (L' U L) U' (L' U L)"],
      [
        "U' (R' F R F') (R U R')",
        "(R' F' R) (U R U' R') F",
        "U' F' (R U R' U') (R' F R)",
        "y U' (L' U L) (F' L F L')",
        "y2 U' M U L U' M' U L'",
        "y' U' R' U M U' R U M'",
      ],
      [
        "y U (L F' L' F) (L' U' L)",
        "y (L F L') (U' L' U L) F'",
        "y U F (L' U' L U) (L F' L')",
        "U (R U' R') (F R' F' R)",
        "y' U M U' R' U M' U' R",
        "y2 U L U' M U L' U' M'",
      ],
    ]),
  },
  {
    name: 'Both in the slot',
    cases: numbered(37, [
      // The sheet has y' in front of the L algorithms of 37 and 38. Only y solves these cases.
      ["(R U' R') U (R U2 R' U R U' R')", "y (L' U L) U (L' U' L U2' L' U L)"],
      ["y (L' U L) U' (L' U2' L U' L' U L)", "(R U' R') U' (R U R' U2 R U' R')"],
      [
        "(R U' R') (F' L' U2 L F)",
        "y (F R U2' R' F') (L' U' L)",
        "y2 L2 F U F' U' L' U L'",
        "y' R' U R' U' F' U F R2",
      ],
      [
        "y (L' U L) (F R U2' R' F')",
        "(F' L' U2 L F) (R U R')",
        "y' R2' F' U' F U R U' R",
        "y2 L U' L U F U' F' L2'",
      ],
      [
        "R2' U2' F R2 F' U2' R' U R'",
        "y L2 U2 F' L2' F U2 L U' L",
        "y' (f R' f') U (R' U2' R) U (R' U2' R)",
        "y2 (f' L f) U' (L U2 L') U' (L U2 L')",
      ],
    ]),
  },
];

export const TWO_LOOK_OLL: GroupSource[] = [
  {
    name: 'Edges',
    cases: [
      { name: 'Line', algs: ["F R U R' U' F'", "R U R' U' M' U R U' r'"] },
      { name: 'L-shape', algs: ["f R U R' U' f'", "y2 F U R U' R' F'", "y2 r U R' U' r' R (U R U' R')"] },
      { name: 'Dot', algs: ["F R U R' U' F' f R U R' U' f'"] },
    ],
  },
  {
    name: 'Corners',
    cases: [
      { name: 'H', algs: ["R U R' U R U' R' U R U2 R'", "y F R U R' U' R U R' U' R U R' U' F'"] },
      { name: 'Pi', algs: ["R U2 (R2 U' R2 U' R2) U2 R"] },
      { name: 'U', algs: ["R2 D R' U2 R D' R' U2 R'"] },
      { name: 'T', algs: ["r U R' U' r' F R F'"] },
      { name: 'L', algs: ["F R' F' r U R U' r'"] },
      { name: 'Antisune', algs: ["R U2 R' U' R U' R'", "y' R' U' R U' R' U2 R", "y L' U' L U' L' U2 L"] },
      { name: 'Sune', algs: ["R U R' U R U2 R'", "y' R' U2 (R U R' U) R"] },
    ],
  },
];

export const TWO_LOOK_PLL: GroupSource[] = [
  {
    name: 'Corners',
    cases: [
      { name: 'Headlights', algs: ["R U R' U' R' F R2 U' R' U' R U R' F'"] },
      { name: 'Diagonal', algs: ["F R U' R' U' R U R' F' R U R' U' R' F R F'"] },
    ],
  },
  {
    name: 'Edges',
    cases: [
      { name: 'H', algs: ["M2 U M2 U2 M2 U M2", "M2 U' M2 U2 M2 U' M2"] },
      { name: 'Z', algs: ["M' U (M2 U M2 U) M' U2 M2", "M' U' (M2 U' M2 U') M' U2 M2"] },
      { name: 'Ua', algs: ["R U' (R U R U) R U' R' U' R2", "M2 U M U2 M' U M2"] },
      {
        name: 'Ub',
        algs: ["R2 U (R U R' U') R' U' R' U R'", "L' U L' U' L' U' L' U L U L2", "M2 U' M U2 M' U' M2"],
      },
    ],
  },
];

export const FULL_OLL: GroupSource[] = [
  {
    name: 'Dot',
    cases: [
      { name: '1', algs: ["R U2 R' R' F R F' U2 R' F R F'"] },
      {
        name: '2',
        algs: [
          "r U r' U2 r U2 R' U2 R U' r'",
          "y' F R U R' U' F' f R U R' U' f'",
          "y' F R U R' U' S R U R' U' f'",
        ],
      },
      {
        name: '3',
        algs: [
          "r' R2 U R' U r U2 r' U M'",
          "y F U R U' R' F' U F R U R' U' F'",
          "y' f R U R' U' f' U' F R U R' U' F'",
        ],
      },
      {
        name: '4',
        algs: [
          "M U' r U2 r' U' R U' R' M'",
          "y F U R U' R' F' U' F R U R' U' F'",
          "y' f R U R' U' f' U F R U R' U' F'",
        ],
      },
      { name: '17', algs: ["F R' F' R2 r' U R U' R' U' M'", "y2 R U R' U R' F R F' U2 R' F R F'"] },
      { name: '18', algs: ["r U R' U R U2 r' r' U' R U' R' U2 r", "y R U2 R' R' F R F' U2 M' (U R U' r')"] },
      { name: '19', algs: ["r' R U R U R' U' M' R' F R F'"] },
      { name: '20', algs: ["r U R' U' M2 U R U' R' U' M'", "r' R U (R U R' U') M2 U R U' r'"] },
    ],
  },
  {
    name: 'Square shape',
    cases: [
      { name: '5', algs: ["l' U2 L U L' U l", "y2 r' U2 R U R' U r"] },
      { name: '6', algs: ["r U2 R' U' R U' r'"] },
    ],
  },
  {
    name: 'Small lightning bolt',
    cases: [
      { name: '7', algs: ["r U R' U R U2 r'"] },
      { name: '8', algs: ["l' U' L U' L' U2 l", "R U2 R' U2 R' F R F'", "y2 r' U' R U' R' U2 r"] },
      { name: '11', algs: ["r U R' U R' F R F' R U2 r'", "y2 r' R2 U R' U R U2 R' U M'"] },
      { name: '12', algs: ["M' R' U' R U' R' U2 R U' R r'"] },
    ],
  },
  {
    name: 'Fish shape',
    cases: [
      { name: '9', algs: ["R U R' U' R' F R2 U R' U' F'"] },
      { name: '10', algs: ["R U R' U R' F R F' R U2 R'", "y2 r U R' U R U' R' U' r' R (U R U' R')"] },
      { name: '35', algs: ["R U2 R' R' F R F' R U2 R'"] },
      { name: '37', algs: ["F R' F' R U R U' R'", "F R U' R' U' R U R' F'"] },
    ],
  },
  {
    name: 'Knight move shape',
    cases: [
      { name: '13', algs: ["F U R U' R2 F' R U R U' R'", "r U' r' U' r U r' y' R' U R"] },
      { name: '14', algs: ["R' F R U R' F' R F U' F'"] },
      { name: '15', algs: ["l' U' l L' U' L U l' U l", "y2 r' U' r R' U' R U r' U r"] },
      { name: '16', algs: ["r U r' R U R' U' r U' r'"] },
    ],
  },
  {
    name: 'Cross',
    cases: [
      { name: '21', algs: ["R U2 R' U' R U R' U' R U' R'", "y R U R' U R U' R' U R U2 R'"] },
      { name: '22', algs: ["R U2 (R2 U' R2 U' R2) U2 R"] },
      { name: '23', algs: ["R2 D' R U2 R' D R U2 R", "y2 R2 D R' U2 R D' R' U2 R'"] },
      { name: '24', algs: ["r U R' U' r' F R F'", "y R U R D R' U' R D' R2"] },
      { name: '25', algs: ["F' r U R' U' r' F R", "y' R' F R B' R' F' R B"] },
      { name: '26', algs: ["(R U2 R') U' R U' R'", "y' R' U' R U' R' U2 R"] },
      { name: '27', algs: ["R U R' U R U2 R'", "y' R' U2 (R U R' U) R"] },
    ],
  },
  {
    name: 'Corners oriented',
    cases: [
      { name: '28', algs: ["r U R' U' r' R U R U' R'"] },
      { name: '57', algs: ["R U R' U' M' U R U' r'"] },
    ],
  },
  {
    name: 'Awkward shape',
    cases: [
      { name: '29', algs: ["R U R' U' R U' R' F' U' F R U R'"] },
      { name: '30', algs: ["F R' F R2 U' R' U' R U R' F2", "F U (R U2 R' U') R U2 R' U' F'"] },
      { name: '41', algs: ["R U R' U R U2 R' F R U R' U' F'"] },
      { name: '42', algs: ["R' U' R U' R' U2 R F R U R' U' F'"] },
    ],
  },
  {
    name: 'P shape',
    cases: [
      { name: '31', algs: ["R' U' F U R U' R' F' R"] },
      { name: '32', algs: ["L U F' U' L' U L F L'", "y2 S R U R' U' R' F R f'"] },
      { name: '43', algs: ["F' U' L' U L F", "R' U' F R' F' R U R"] },
      { name: '44', algs: ["F U R U' R' F'", "y2 f R U R' U' f'"] },
    ],
  },
  {
    name: 'T shape',
    cases: [
      { name: '33', algs: ["R U R' U' R' F R F'"] },
      { name: '45', algs: ["F R U R' U' F'"] },
    ],
  },
  {
    name: 'C shape',
    cases: [
      { name: '34', algs: ["R U R2 U' R' F R U R U' F'", "R U R' U' B' R' F R F' B"] },
      { name: '46', algs: ["R' U' R' F R F' U R"] },
    ],
  },
  {
    name: 'W shape',
    cases: [
      { name: '36', algs: ["L' U' L U' L' U L U L F' L' F", "y2 R' U' R U' R' U R U R B' R' B"] },
      { name: '38', algs: ["R U R' U R U' R' U' R' F R F'"] },
    ],
  },
  {
    name: 'Big lightning bolt',
    cases: [
      { name: '39', algs: ["L F' L' U' L U F U' L'", "y2 R B' R' U' R U B U' R'"] },
      { name: '40', algs: ["R' F R U R' U' F' U R"] },
    ],
  },
  {
    name: 'Small l shape',
    cases: [
      {
        name: '47',
        algs: [
          "R' U' R' F R F' R' F R F' U R",
          "F' L' U' L U L' U' L U F",
          "y' F U R U' R' F' R U R' U R U2 R'",
        ],
      },
      { name: '48', algs: ["F R U R' U' R U R' U' F'"] },
      { name: '49', algs: ["r U' r2 U r2 U r2 U' r"] },
      { name: '50', algs: ["r' U r2 U' r2 U' r2 U r'"] },
      {
        name: '53',
        algs: [
          "l' U2 L U L' U' L U L' U l",
          "y2 r' U2 (R U R' U') R U R' U r",
          "y r' U' R U' R' U R U' R' U2 r",
        ],
      },
      { name: '54', algs: ["(r U2 R' U') R U R' U' R U' r'", "y r U R' U R U' R' U R U2 r'"] },
    ],
  },
  {
    name: 'I shape',
    cases: [
      { name: '51', algs: ["F U R U' R' U R U' R' F'", "y2 f R U R' U' R U R' U' f'"] },
      {
        name: '52',
        algs: [
          "R U R' U R U' B U' B' R'",
          "y2 R' F' U' F U' (R U R' U) R",
          "R U R' U R U' y R U' R' F'",
        ],
      },
      { name: '55', algs: ["R' F R U R U' R2 F' R2 U' R' U R U R'", "y R U2 R2 U' R U' R' U2 F R F'"] },
      {
        name: '56',
        algs: [
          "(r' U' r) U' R' U R U' R' U R r' U r",
          "(r U r') U R U' R' U R U' R' (r U' r')",
          "(r U r') U R U' R' U R U' M' U' r'",
        ],
      },
    ],
  },
];

export const FULL_PLL: GroupSource[] = [
  {
    name: 'Edges only',
    cases: [
      { name: 'H', algs: ["M2 U M2 U2 M2 U M2", "M2 U' M2 U2 M2 U' M2"] },
      {
        name: 'Z',
        algs: [
          "M' U M2 U M2 U M' U2 M2",
          "y M' U' M2 U' M2 U' M' U2 M2",
          "y M2 U M2 U M' U2 M2 U2 M'",
          "M2 U' M2 U' M' U2 M2 U2 M'",
        ],
      },
      { name: 'Ua', algs: ["M2 U M U2 M' U M2", "R U' R U R U R U' R' U' R2", "y2 R2 U' R' U' R U R U R U' R"] },
      {
        name: 'Ub',
        algs: [
          "M2 U' M U2 M' U' M2",
          "R2 U (R U R' U') R' U' R' U R'",
          "y2 R' U R' U' R' U' (R' U R U) R2",
          "y2 R' U R' U' R3 U' (R' U R U) R2",
        ],
      },
    ],
  },
  {
    name: 'Adjacent corner swap',
    cases: [
      {
        name: 'Aa',
        algs: [
          "x L2 D2 L' U' L D2 L' U L'",
          "y' x' L' U L' D2 L U' L' D2 L2",
          "y x R' U R' D2 R U' R' D2 R2",
          "y2 x' R2 D2 R' U' R D2 R' U R'",
        ],
      },
      {
        name: 'Ab',
        algs: [
          "x' L2 D2 L U L' D2 L U' L",
          "y x L U' L D2 L' U L D2 L2",
          "y2 x R2 D2 R U R' D2 R U' R",
          "y' x' R U' R D2 R' U R D2 R2",
        ],
      },
      { name: 'F', algs: ["R' U' F' R U R' U' R' F R2 U' R' U' R U R' U R"] },
      {
        name: 'Ja',
        algs: [
          "x R2 F R F' R U2 r' U r U2",
          "y2 L' U' L F L' U' L U L F' L2 U L",
          "y' R' U L' U2 R U' R' U2 R L",
        ],
      },
      { name: 'Jb', algs: ["R U R' F' R U R' U' R' F R2 U' R'"] },
      {
        name: 'Ra',
        algs: [
          "R U' R' U' R U R D R' U' R D' R' U2 R'",
          "R U R' F' R U2 R' U2 R' F R U R U2 R'",
          "y' L U2 L' U2 L F' L' U' L U L F L2",
        ],
      },
      {
        name: 'Rb',
        algs: [
          "R2 F R U R U' R' F' R U2 R' U2 R",
          "y' R' U2 R U2 R' F R U R' U' R' F' R2",
          "R' U2 R' D' R U' R' D R U R U' R' U' R",
        ],
      },
      { name: 'T', algs: ["R U R' U' R' F R2 U' R' U' (R U R') F'"] },
      { name: 'Ga', algs: ["R2 U R' U R' U' R U' R2 (U' D) R' U R D'", "R2 u R' U R' U' R u' R2 y' R' U R"] },
      { name: 'Gb', algs: ["R' U' R (U D') R2 U R' U R U' R U' R2 D", "y F' U' F R2 u R' U R U' R u' R2"] },
      {
        name: 'Gc',
        algs: [
          "R2 U' R U' R U R' U R2 (U D') R U' R' D",
          "y2 R2 F2 R U2 R U2 R' F R U R' U' R' F R2",
          "R2 u' R U' R U R' u R2 y R U' R'",
        ],
      },
      { name: 'Gd', algs: ["R U R' (U' D) R2 U' R U' R' U R' U R2 D'", "R U R' y' R2 u' R U' R' U R' u R2"] },
    ],
  },
  {
    name: 'Diagonal corner swap',
    cases: [
      {
        name: 'E',
        algs: [
          "x' L' U L D' L' U' L D L' U' L D' L' U L D",
          "x' R U' R' D R U R' D' R U R' D R U' R' D'",
        ],
      },
      {
        name: 'Y',
        algs: [
          "F R U' R' U' R U R' F' R U R' U' R' F R F'",
          "F R' F R2 U' R' U' R U R' F' R U R' U' F'",
        ],
      },
      {
        name: 'V',
        algs: [
          "R' U R' U' y R' F' R2 U' R' U R' F R F",
          "R' U R' U' R D' R' D R' U D' R2 U' R2 D R2",
          "z D' R2 D R2 U R' D' R U' R U R' D R U' z'",
          "R U2 R' D R U' R U' R U R2 D R' U' R D2",
          "x' R' F R F' U R U2 R' U' R U' R' U2 R U R' U'",
        ],
      },
      {
        name: 'Na',
        algs: [
          "R U R' U R U R' F' R U R' U' R' F R2 U' R' U2 R U' R'",
          "z U R' D R2 U' R D' U R' D R2 U' R D'",
        ],
      },
      { name: 'Nb', algs: ["R' (U R U' R') F' U' F R U R' F R' F' R U' R", "z D' R U' R2 D R' U D' R U' R2 D R' U"] },
    ],
  },
];
