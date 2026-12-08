import { defaultSize } from '../lib/placement.js';

// The public study: a 7.2 × 5.6 m living room arranged for conversation, light and circulation.
export const HERO_ROOM = { width: 7.2, depth: 5.6, height: 3, thickness: .18 };
export const HERO_SURFACES = { floor: 'oak', walls: 'limewash', accent: 'mist', accentWall: 'north' };
export const HERO_OPENINGS = [
  { id: 'window', kind: 'window', wall: 'west', offset: .2, width: 2.8, height: 2.15, sill: .58 },
  { id: 'door', kind: 'door', wall: 'east', offset: 1.6, width: .95, height: 2.2 },
];

const piece = (type, x, z, rotation = 0, extra = {}) => ({ id: `${type}-${x}-${z}`, type, x, z, rotation, size: defaultSize(type), ...extra });

// Landing order matters: anchors first, then the pieces that relate to them.
export const HERO_ITEMS = [
  piece('rug', .3, -1.02),
  piece('sofa', .3, -2.245, 0, { fabric: 'linen' }),
  piece('table', .3, -.955),
  piece('chair', -.55, .42, 158),
  piece('chair', 1.15, .42, 202),
  piece('stool', 1.985, -2.05),
  piece('lamp', -1.5, -2.45),
  piece('shelf', 2.88, -2.574),
  piece('cabinet', 3.335, -1.05, -90),
  piece('bench', -3.355, -.2, 90, { fabric: 'sage' }),
  piece('plant', -3.02, -2.28),
  piece('plant', -3.05, 2.25, 180),
];

export const PRACTICALS = [[.3, 2.05, -.955], [-1.5, 1.5, -2.45]];

// Camera story keyed to scroll progress: aerial → landing → eye level → evening → detail.
export const CAMERA_KEYS = [
  { p: 0, pos: [10.8, 8.9, 11.8], target: [0, .55, -.45], fov: 34 },
  { p: .18, pos: [8.1, 6.6, 9.1], target: [.1, .6, -.5], fov: 35 },
  { p: .4, pos: [4.9, 4.4, 7.6], target: [.25, .75, -.85], fov: 38 },
  { p: .56, pos: [2.5, 1.7, 4.8], target: [.25, 1, -1.35], fov: 44 },
  { p: .74, pos: [-2.3, 1.55, 2.45], target: [.6, 1, -1.6], fov: 48 },
  { p: .9, pos: [.3, 1.45, 2.35], target: [.3, .72, -1.2], fov: 46 },
  { p: 1, pos: [.3, 1.22, 1.8], target: [.3, .56, -1.1], fov: 44 },
];
export const CAPTURE_VIEW = { pos: [4.6, 2.55, 5.4], target: [.1, .85, -1.1], fov: 42 };
