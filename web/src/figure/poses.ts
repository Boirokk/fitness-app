/**
 * Original stick-figure demonstrations. Each exercise pose is a start and an end position; the
 * figure component draws either one or animates between them.
 *
 * Space: 200 wide, y is height above the floor, the figure faces right. Angles are in degrees
 * (0 right, 90 up). A limb is either two angles [upper, lower] or a target [x, y, bend] that the
 * hand or foot must reach, solved with two-bone IK. Matching types on both ends allow animation.
 */
export type Limb = [number, number] | [number, number, number];
export interface Pos {
  h: [number, number]; // hip
  t: number; // torso angle, hip to shoulder
  a: Limb; a2?: Limb;
  l: Limb; l2?: Limb;
  c?: number; // spine curve
  s?: number; // shoulder lift
  n?: number; // head angle
}
export type Prop =
  | { k: 'box'; x: number; w: number; h: number }
  | { k: 'line'; p: [number, number, number, number]; w?: number };
export interface Pose {
  a: Pos; b: Pos;
  front?: boolean;
  props?: Prop[];
  load?: 'hand' | 'hip' | 'sho' | 'ank' | 'foot';
  /** Where a band or cable is fixed. */
  from?: [number, number] | 'foot' | 'hands' | 'knees' | 'ankle2' | 'none';
  hold?: boolean;
}

const N = { h: [100, 59.5] as [number, number], t: 90, l: [100, 3, 1] as Limb };
const F = { h: [100, 59.5] as [number, number], t: 90, l: [107, 3, 1] as Limb };
const down: Limb = [-90, -90];
const box = (x: number, w: number, h: number): Prop => ({ k: 'box', x, w, h });
const line = (x1: number, y1: number, x2: number, y2: number, w = 4): Prop => ({ k: 'line', p: [x1, y1, x2, y2], w });
const wall = (x: number) => line(x, 0, x, 130, 5);
const hold = (p: Pos, o: Partial<Pose> = {}): Pose => ({ a: p, b: p, hold: true, ...o });
const SEAT = [box(64, 38, 32), line(68, 34, 64, 84)];
const BENCH = [box(56, 74, 27)];

const bent = { h: [84, 54] as [number, number], t: 28, l: [97, 3, 1] as Limb };
const lying = { h: [106, 6] as [number, number], t: 180, l: [137, 3, 1] as Limb };
const onBench = { h: [112, 33] as [number, number], t: 180, l: [134, 3, 1] as Limb };
const seated = { h: [84, 37] as [number, number], t: 93, l: [112, 3, 1] as Limb };
const quad = { h: [80, 32] as [number, number], t: 9, a: [119, 2, -1] as Limb, l: [-90, -180] as Limb };
const kneel = { h: [88, 32] as [number, number], t: 90, l: [118, 3, 1] as Limb, l2: [-90, -180] as Limb };

export const POSES: Record<string, Pose> = {
  // Squats, lunges, hinges
  squat: { a: { ...N, a: [-88, -88] }, b: { h: [82, 32], t: 62, a: [5, 5], l: [100, 3, 1] } },
  'squat-goblet': { a: { ...N, a: [112, 88, -1] }, b: { h: [82, 32], t: 66, a: [111, 60, -1], l: [100, 3, 1] } },
  'squat-back': { a: { ...N, t: 87, a: [-120, 68] }, b: { h: [80, 32], t: 58, a: [-145, 48], l: [100, 3, 1] }, load: 'sho' },
  sumo: { front: true, a: { h: [100, 56], t: 90, a: [103, 60, 1], l: [124, 3, 1] }, b: { h: [100, 34], t: 90, a: [103, 38, 1], l: [124, 3, 1] } },
  'wall-sit': hold({ h: [76, 32], t: 90, a: [-55, -10], l: [104, 3, 1] }, { props: [wall(68)] }),
  'split-squat': { a: { h: [103, 56], t: 88, a: down, l: [108, 3, 1], l2: [66, 28, 1] }, b: { h: [90, 37], t: 80, a: down, l: [108, 3, 1], l2: [64, 28, 1] }, props: [box(44, 26, 24)] },
  lunge: { a: { ...N, h: [104, 58], a: down, l: [108, 3, 1], l2: [100, 3, 1] }, b: { h: [90, 33], t: 88, a: down, l: [112, 3, 1], l2: [-112, -188] } },
  'step-up': { a: { h: [94, 58], t: 86, a: down, l: [118, 24, 1], l2: [92, 3, 1] }, b: { h: [118, 78], t: 90, a: down, l: [120, 24, 1], l2: [114, 24, 1] }, props: [box(106, 34, 20)] },
  'side-lunge': { front: true, a: { ...F, a: [-60, 130], l2: [93, 3, -1] }, b: { h: [116, 36], t: 84, a: [-60, 130], l: [130, 3, 1], l2: [70, 3, -1] } },
  hinge: { a: { ...N, a: down }, b: { h: [82, 54], t: 14, a: down, l: [99, 3, 1] } },
  'sl-hinge': { a: { ...N, a: down, l2: [-92, -96] }, b: { h: [92, 57], t: 6, a: down, l: [98, 3, 1], l2: [-178, -178] } },
  deadlift: { a: { h: [80, 38], t: 28, a: [-93, -93], l: [99, 3, 1] }, b: { ...N, a: [-88, -88] } },
  'calf-raise': { a: { ...N, a: down }, b: { h: [104, 66], t: 90, a: down, l: [102, 11, 1] }, load: 'hand' },
  'hip-thrust': { a: { h: [95, 10], t: 151, a: [96, 18, 1], l: [122, 3, 1] }, b: { h: [101, 31], t: 182, a: [100, 40, 1], l: [122, 3, 1] }, props: [box(36, 28, 25)], load: 'hip' },
  bridge: { a: { ...lying, h: [100, 6], a: [94, 3, 0], l: [131, 3, 1] }, b: { h: [96, 26], t: 212, n: 180, a: [94, 3, 0], l: [131, 3, 1] }, load: 'hip' },
  'sl-bridge': { a: { ...lying, h: [100, 6], a: [94, 3, 0], l: [131, 3, 1], l2: [25, 25] }, b: { h: [96, 26], t: 212, n: 180, a: [94, 3, 0], l: [131, 3, 1], l2: [30, 30] } },
  'leg-press': { a: { h: [72, 20], t: 128, a: [-60, -10], l: [104, 44, 1] }, b: { h: [72, 20], t: 128, a: [-60, -10], l: [114, 58, 1] }, props: [line(78, 12, 42, 58, 5), box(60, 30, 10)], load: 'foot' },
  'leg-ext': { a: { ...seated, t: 100, a: [-70, -60], l: [0, -95] }, b: { ...seated, t: 100, a: [-70, -60], l: [0, -4] }, props: SEAT, load: 'ank' },
  'leg-curl': { a: { ...seated, t: 100, a: [-70, -60], l: [0, -4] }, b: { ...seated, t: 100, a: [-70, -60], l: [0, -112] }, props: SEAT, load: 'ank' },
  'side-step': { front: true, a: { h: [100, 52], t: 90, a: [-60, 130], l: [108, 3, 1], l2: [92, 3, -1] }, b: { h: [108, 48], t: 90, a: [-60, 130], l: [132, 3, 1], l2: [92, 3, -1] }, from: 'knees' },
  'leg-kickback': { a: { ...N, t: 82, a: [-90, -80], a2: [134, 86, -1], l2: [-88, -88] }, b: { ...N, t: 76, a: [-90, -80], a2: [134, 86, -1], l2: [-128, -132] }, props: [wall(138)], from: 'ankle2' },

  // Push
  pushup: { a: { h: [95, 26], t: 19, a: [133, 2, -1], l: [42, 8, 0] }, b: { h: [98, 13], t: 5, a: [133, 2, -1], l: [42, 8, 0] } },
  'pushup-incline': { a: { h: [93, 42], t: 37, a: [137, 33, -1], l: [48, 8, 0] }, b: { h: [99, 30], t: 23, a: [137, 33, -1], l: [48, 8, 0] }, props: [box(126, 36, 30)] },
  'pushup-decline': { a: { h: [98, 36], t: 3, a: [138, 2, -1], l: [42, 33, 0] }, b: { h: [97, 22], t: -11, a: [138, 2, -1], l: [42, 33, 0] }, props: [box(22, 32, 26)] },
  'pike-pushup': { a: { h: [92, 56], t: -38, a: [140, 2, 1], l: [78, 3, 1] }, b: { h: [90, 56], t: -55, a: [138, 2, 1], l: [78, 3, 1] } },
  dip: { a: { h: [100, 36], t: 95, a: [84, 34, -1], l: [146, 3, 1] }, b: { h: [100, 16], t: 95, a: [84, 34, -1], l: [146, 3, 1] }, props: [box(52, 34, 30)] },
  'bench-press': { a: { ...onBench, a: [-40, 95] }, b: { ...onBench, a: [90, 90] }, props: BENCH },
  'floor-press': { a: { ...lying, a: [0, 90] }, b: { ...lying, a: [90, 90] } },
  pullover: { a: { ...lying, a: [92, 94] }, b: { ...lying, a: [170, 174] } },
  fly: { a: { ...onBench, a: [15, 40], a2: [165, 140] }, b: { ...onBench, a: [86, 88], a2: [94, 92] }, props: BENCH },
  'incline-press': { a: { h: [106, 28], t: 140, a: [-50, 95], l: [132, 3, 1] }, b: { h: [106, 28], t: 140, a: [90, 90], l: [132, 3, 1] }, props: [box(94, 26, 22), line(100, 20, 62, 54, 5)] },
  'press-forward': { a: { ...N, a: [112, 90, -1], l: [106, 3, 1], l2: [90, 3, 1] }, b: { ...N, a: [137, 96, -1], l: [106, 3, 1], l2: [90, 3, 1] }, from: [30, 94] },
  'press-seated': { a: { ...seated, a: [96, 72, -1] }, b: { ...seated, a: [118, 75, -1] }, props: SEAT },
  'fly-front': { front: true, a: { ...F, a: [4, 25] }, b: { ...F, a: [-55, 140] }, from: 'hands' },
  ohp: { a: { ...N, a: [-60, 80] }, b: { ...N, a: [88, 92] }, from: 'foot' },
  'ohp-seated': { a: { ...seated, a: [-60, 80] }, b: { ...seated, a: [88, 92] }, props: SEAT },
  'lateral-raise': { front: true, a: { ...F, a: [-82, -88] }, b: { ...F, a: [2, -3] } },
  'front-raise': { a: { ...N, a: [-84, -84] }, b: { ...N, a: [2, 2] } },
  shrug: { front: true, a: { ...F, a: [-86, -90] }, b: { ...F, s: 6, a: [-86, -90] } },
  'ext-rotation': { front: true, a: { ...F, a: [-88, 160], a2: [-130, -50] }, b: { ...F, a: [-88, 12], a2: [-130, -50] }, from: [34, 82] },
  'triceps-overhead': { a: { ...N, a: [82, 235] }, b: { ...N, a: [88, 90] } },
  kickback: { a: { ...bent, a: [205, 270] }, b: { ...bent, a: [205, 202] } },
  skullcrusher: { a: { ...onBench, a: [92, 92] }, b: { ...onBench, a: [100, 200] }, props: BENCH },
  pushdown: { a: { ...N, t: 86, a: [-86, 25] }, b: { ...N, t: 86, a: [-88, -78] }, from: [122, 150] },

  // Pull
  'row-one': { a: { ...bent, t: 18, a: down, a2: [132, 40, -1] }, b: { ...bent, t: 18, a: [-195, -85], a2: [132, 40, -1] }, props: [box(122, 32, 37)] },
  'row-bent': { a: { ...bent, a: down }, b: { ...bent, a: [-195, -85] } },
  'row-supported': { a: { h: [72, 34], t: 40, a: down, l: [46, 3, -1] }, b: { h: [72, 34], t: 40, a: [-195, -85], l: [46, 3, -1] }, props: [line(66, 22, 106, 55, 5), line(88, 38, 88, 0, 4)] },
  'row-seated': { a: { h: [74, 11], t: 84, a: [112, 42, -1], l: [128, 14, 1] }, b: { h: [74, 11], t: 94, a: [86, 36, -1], l: [128, 14, 1] }, from: [158, 34] },
  pullup: { a: { h: [100, 58], t: 90, a: [101, 134, -1], l: [-80, -145] }, b: { h: [97, 82], t: 88, a: [101, 134, 1], l: [-80, -145] }, props: [line(74, 136, 128, 136, 5)] },
  'knee-raise': { a: { h: [100, 60], t: 90, a: [100, 136, 0], l: [-88, -96] }, b: { h: [100, 60], t: 92, a: [100, 136, 0], l: [15, -85] }, props: [line(74, 138, 128, 138, 5)] },
  pulldown: { a: { ...seated, a: [98, 112, -1] }, b: { ...seated, t: 98, a: [98, 84, -1] }, props: [box(64, 38, 32)], from: [100, 150] },
  'pull-apart': { front: true, a: { ...F, a: [-45, 135] }, b: { ...F, a: [0, 0] }, from: 'hands' },
  'face-pull': { a: { ...N, a: [2, 4] }, b: { ...N, t: 93, a: [150, 22] }, from: [160, 104] },
  'rear-fly': { a: { ...bent, a: [-88, -90], a2: [-92, -90] }, b: { ...bent, a: [-8, 4], a2: [-172, -184] } },
  superman: { a: { h: [95, 6], t: 0, a: [2, 2], l: [180, 180] }, b: { h: [95, 7], t: 14, a: [20, 22], l: [170, 166], c: -3, n: 24 }, hold: true },
  'back-ext': { a: { h: [102, 46], t: -48, a: [-160, 60], l: [64, 7, 0] }, b: { h: [102, 46], t: 42, a: [-90, 120], l: [64, 7, 0] }, props: [line(90, 28, 106, 42, 8), line(98, 34, 98, 0, 4)] },

  // Arms
  curl: { a: { ...N, a: [-90, -86] }, b: { ...N, a: [-84, 112] }, from: 'foot' },
  'curl-seated': { a: { h: [82, 37], t: 66, a: [-72, -88], l: [112, 3, 1] }, b: { h: [82, 37], t: 66, a: [-72, 105], l: [112, 3, 1] }, props: [box(60, 36, 32)] },
  'wrist-curl': { a: { h: [82, 37], t: 74, a: [-80, -30], l: [114, 3, 1] }, b: { h: [82, 37], t: 74, a: [-80, 12], l: [114, 3, 1] }, props: [box(60, 36, 32)] },
  carry: { a: { ...N, a: down, l: [-72, -94], l2: [-108, -122] }, b: { ...N, a: down, l: [-108, -122], l2: [-72, -94] } },

  // Core
  plank: hold({ h: [95, 17], t: 8, a: [-90, 0], l: [42, 8, 0] }),
  'side-plank': { a: { h: [94, 7], t: 18, a: [-90, 0], a2: [90, 90], l: [42, 5, 0] }, b: { h: [94, 18], t: 8, a: [-90, 0], a2: [90, 90], l: [42, 5, 0] }, hold: true },
  'dead-bug': { a: { ...lying, a: [90, 90], a2: [90, 90], l: [90, 0], l2: [90, 0] }, b: { ...lying, a: [174, 178], a2: [90, 90], l: [12, 4], l2: [90, 0] } },
  'bird-dog': { a: { ...quad, a2: [-90, -90], l2: [-90, -180] }, b: { ...quad, a2: [12, 12], l2: [-184, -182] } },
  crunch: { a: { ...lying, a: [130, 205] }, b: { ...lying, t: 154, c: 5, a: [104, 178] } },
  'leg-raise': { a: { ...lying, a: [0, 0], l: [2, 2] }, b: { ...lying, a: [0, 0], l: [84, 87] } },
  hollow: { a: { ...lying, a: [180, 180], l: [2, 2] }, b: { ...lying, t: 164, a: [158, 158], l: [18, 18] }, hold: true },
  'russian-twist': { a: { h: [88, 8], t: 114, a: [-25, -10], l: [124, 5, 1] }, b: { h: [88, 8], t: 114, a: [-140, -160], l: [124, 5, 1] } },
  'mountain-climber': { a: { h: [95, 27], t: 18, a: [133, 2, -1], l: [-161, -161], l2: [-20, -150] }, b: { h: [95, 27], t: 18, a: [133, 2, -1], l: [-20, -150], l2: [-161, -161] } },
  'cable-crunch': { a: { h: [86, 32], t: 84, a: [102, 84, -1], l: [-90, -180] }, b: { h: [84, 32], t: 18, c: 7, n: -45, a: [134, 36, 1], l: [-90, -180] }, from: [132, 150] },

  // Mobility
  march: { a: { ...N, a: [-130, -50], a2: [-50, 40], l: [2, -90], l2: [-90, -90] }, b: { ...N, a: [-50, 40], a2: [-130, -50], l: [-90, -90], l2: [2, -90] } },
  'arm-circles': { front: true, a: { ...F, a: [28, 28] }, b: { ...F, a: [-25, -25] } },
  'cat-cow': { a: { ...quad, c: -9, n: 42 }, b: { ...quad, c: 11, n: -55 } },
  thread: { a: { ...quad, a2: [-55, 125] }, b: { ...quad, a2: [68, 215] } },
  'leg-swing': { a: { ...N, a: [-90, -85], a2: [134, 88, -1], l2: [-48, -44] }, b: { ...N, a: [-90, -85], a2: [134, 88, -1], l2: [-125, -132] }, props: [wall(138)] },
  'lunge-twist': { a: { h: [90, 30], t: 26, a: [122, 12, 0], a2: [-85, -85], l: [124, 3, 1], l2: [38, 8, 0] }, b: { h: [90, 30], t: 28, a: [122, 12, 0], a2: [88, 90], l: [124, 3, 1], l2: [38, 8, 0] } },
  'half-kneel-rock': { a: { ...kneel, a: [112, 38, -1] }, b: { ...kneel, h: [99, 31], a: [128, 38, -1], l2: [-112, -180] } },
  'pass-through': { from: 'none', a: { ...N, a: [-75, -75] }, b: { ...N, a: [215, 215] } },
  jacks: { front: true, a: { ...F, a: [-84, -88], l: [104, 3, 1] }, b: { ...F, h: [100, 55], a: [62, 78], l: [120, 3, 1] } },

  // Stretching
  'hamstring-stretch': { a: { h: [84, 55], t: 84, a: [104, 60, -1], l: [109, 5, 0], l2: [84, 3, 1] }, b: { h: [82, 54], t: 34, a: [106, 44, -1], l: [109, 5, 0], l2: [84, 3, 1] }, hold: true },
  'hip-flexor': { a: { ...kneel, a: [110, 38, -1] }, b: { ...kneel, h: [102, 29], t: 94, a: [120, 36, -1], l2: [-120, -180] }, hold: true },
  'quad-stretch': { a: { ...N, a: [134, 92, -1], a2: [-95, -88], l2: [-90, -90] }, b: { ...N, a: [134, 92, -1], a2: [-102, -86], l2: [-93, -262] }, props: [wall(138)], hold: true },
  'calf-stretch': { a: { h: [92, 57], t: 86, a: [130, 92, -1], l: [102, 3, 1], l2: [86, 3, 1] }, b: { h: [92, 50], t: 72, a: [130, 94, -1], l: [108, 3, 1], l2: [60, 4, 0] }, props: [wall(134)], hold: true },
  'chest-stretch': hold({ ...F, a: [0, 88] }, { front: true, props: [line(66, 0, 66, 140, 5), line(134, 0, 134, 140, 5), line(66, 140, 134, 140, 5)] }),
  'childs-pose': { a: { ...quad }, b: { h: [76, 20], t: -10, c: 8, a: [148, 3, 0], l: [-32, -182], n: -20 }, hold: true },
  cobra: { a: { h: [90, 6], t: 2, a: [122, 2, -1], l: [180, 180] }, b: { h: [90, 6], t: 46, c: -7, a: [122, 2, -1], l: [180, 180], n: 72 }, hold: true },
  'figure-four': { a: { ...lying, a: [112, 14, 1], l: [55, -65], l2: [62, 175] }, b: { ...lying, a: [100, 30, 1], l: [100, 15], l2: [66, 172] }, hold: true },
  butterfly: hold({ h: [100, 9], t: 90, a: [104, 12, 1], l: [14, 196] }, { front: true }),
  'triceps-stretch': hold({ ...F, a: [82, 235], a2: [112, 116, 1] }, { front: true }),
  'cross-body': hold({ ...F, a: [114, 101, -1], a2: [4, 4] }, { front: true }),
  'supine-twist': { a: { ...lying, a: [150, 178], l: [55, -65] }, b: { ...lying, a: [150, 178], l: [22, -30] }, hold: true },
  'down-dog': { a: { ...quad }, b: { h: [94, 56], t: -42, a: [148, 2, 0], l: [72, 4, 1] }, hold: true },
};
