// Pure room geometry shared by the 3D shell, placement engine and plan views. Units are metres.
export const WALLS = ['north', 'east', 'south', 'west'];

/** Local frame for a wall: local +x runs along `along`, inner face at local z = 0. */
export function wallFrame(wall, width, depth, thickness = .16) {
  switch (wall) {
    case 'north': return { position: [0, 0, -depth / 2], rotation: 0, length: width + thickness * 2, inner: width, along: [1, 0], inward: [0, 1] };
    case 'south': return { position: [0, 0, depth / 2], rotation: Math.PI, length: width + thickness * 2, inner: width, along: [-1, 0], inward: [0, -1] };
    case 'west': return { position: [-width / 2, 0, 0], rotation: Math.PI / 2, length: depth, inner: depth, along: [0, -1], inward: [1, 0] };
    default: return { position: [width / 2, 0, 0], rotation: -Math.PI / 2, length: depth, inner: depth, along: [0, 1], inward: [-1, 0] };
  }
}

export function clampOpening(opening, room) {
  const frame = wallFrame(opening.wall, room.width, room.depth, room.thickness);
  const width = Math.min(Math.max(opening.width, .4), frame.inner - .2);
  const height = Math.min(Math.max(opening.height, .4), room.height - .15);
  const sill = opening.kind === 'door' ? 0 : Math.min(Math.max(opening.sill ?? .9, 0), room.height - height - .1);
  const limit = Math.max(0, (frame.inner - width) / 2 - .05);
  return { ...opening, width, height, sill, offset: Math.min(Math.max(opening.offset, -limit), limit) };
}

/** World-space centre (x, z) of an opening on the inner wall face. */
export function openingCenter(opening, room) {
  const frame = wallFrame(opening.wall, room.width, room.depth, room.thickness);
  return [frame.position[0] + frame.along[0] * opening.offset, frame.position[2] + frame.along[1] * opening.offset];
}

export const area = room => Math.round(room.width * room.depth * 100) / 100;
