/** Local ASCII DXF interchange, scaled plan drawings, and precise drafting commands. All engine values are metres. */
const UNIT_SCALE = { m: 1, mm: .001, cm: .01, ft: .3048, in: .0254 };
const DXF_UNITS = { 0: 'm', 1: 'in', 2: 'ft', 4: 'mm', 5: 'cm', 6: 'm' };
const INSUNITS = { m: 6, mm: 4, cm: 5, ft: 2, in: 1 };
const finite = value => Number.isFinite(Number(value));
const number = (value, fallback = 0) => finite(value) ? Number(value) : fallback;
const xml = value => String(value ?? '').replace(/[<>&"']/g, char => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[char]));
const cleanText = value => String(value ?? '').replace(/[\r\n\x00]/g, ' ').slice(0, 180);
const round = value => Math.round(value * 1e6) / 1e6;
const group = (entity, code, fallback) => entity.groups.find(item => item.code === code)?.value ?? fallback;
const numeric = (entity, code, fallback = 0) => number(group(entity, code, fallback), fallback);
const distance = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);

function pairsFromText(text) {
  if (typeof text !== 'string' || text.length > 25 * 1024 * 1024) throw new Error('Choose an ASCII DXF file smaller than 25 MB.');
  if (/^AutoCAD Binary DXF/.test(text)) throw new Error('This is a binary DXF. Export an ASCII DXF from your CAD application.');
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  const pairs = [];
  for (let index = 0; index + 1 < lines.length; index += 2) {
    const code = Number(lines[index].trim());
    if (Number.isInteger(code) && code >= 0 && code <= 1071) pairs.push({ code, value: lines[index + 1].trim() });
  }
  if (!pairs.some(pair => pair.code === 0 && pair.value === 'SECTION')) throw new Error('This file is not a supported ASCII DXF drawing.');
  return pairs;
}

function readSections(pairs) {
  const sections = new Map();
  for (let i = 0; i < pairs.length; i++) {
    if (pairs[i].code !== 0 || pairs[i].value !== 'SECTION') continue;
    const name = pairs[++i]?.value;
    const values = [];
    while (++i < pairs.length && !(pairs[i].code === 0 && pairs[i].value === 'ENDSEC')) values.push(pairs[i]);
    sections.set(name, values);
  }
  return sections;
}

function entitiesFromPairs(pairs = []) {
  const entities = [];
  let entity;
  for (const pair of pairs) {
    if (pair.code === 0) { entity = { type: pair.value, groups: [] }; entities.push(entity); }
    else entity?.groups.push(pair);
  }
  return entities;
}

function bulgePoints(a, b, bulge = 0, tolerance = .025) {
  if (!bulge || distance(a, b) < 1e-8) return [a, b];
  const chord = distance(a, b), theta = 4 * Math.atan(bulge);
  const factor = (1 - bulge * bulge) / (4 * bulge);
  const center = { x: (a.x + b.x) / 2 - (b.y - a.y) * factor, y: (a.y + b.y) / 2 + (b.x - a.x) * factor };
  const radius = distance(center, a), start = Math.atan2(a.y - center.y, a.x - center.x);
  const segments = Math.max(2, Math.min(96, Math.ceil(Math.abs(theta) * radius / Math.max(tolerance, .005))));
  return Array.from({ length: segments + 1 }, (_, index) => ({ x: center.x + Math.cos(start + theta * index / segments) * radius, y: center.y + Math.sin(start + theta * index / segments) * radius }));
}

function polylineVertices(entity) {
  const vertices = [];
  let vertex;
  for (const entry of entity.groups) {
    if (entry.code === 10) { vertex = { x: number(entry.value), y: 0, bulge: 0 }; vertices.push(vertex); }
    else if (entry.code === 20 && vertex) vertex.y = number(entry.value);
    else if (entry.code === 42 && vertex) vertex.bulge = number(entry.value);
  }
  return vertices;
}

function transformPoint(point, transform) {
  const x = point.x * transform.sx, y = point.y * transform.sy, angle = transform.angle;
  return { x: transform.x + x * Math.cos(angle) - y * Math.sin(angle), y: transform.y + x * Math.sin(angle) + y * Math.cos(angle) };
}

/** LINE, polyline, bulged polyline, ARC, CIRCLE and nested block references are supported. */
export function parseDxf(text, options = {}) {
  const sections = readSections(pairsFromText(text));
  const header = sections.get('HEADER') || [];
  const unitIndex = header.findIndex(item => item.code === 9 && item.value === '$INSUNITS');
  const unitCode = unitIndex >= 0 ? number(header.slice(unitIndex + 1).find(item => item.code === 70)?.value) : 0;
  const units = options.units && options.units !== 'auto' ? options.units : DXF_UNITS[unitCode] || 'm';
  if (!UNIT_SCALE[units]) throw new Error('Choose drawing units: metres, millimetres, centimetres, feet, or inches.');
  const scale = UNIT_SCALE[units];
  const warnings = [];
  if ((unitIndex < 0 || unitCode === 0) && (!options.units || options.units === 'auto')) warnings.push('The drawing has no unit declaration. Metres are assumed; choose the correct import units if the size looks wrong.');
  const blockEntities = entitiesFromPairs(sections.get('BLOCKS'));
  const blocks = new Map();
  for (let i = 0; i < blockEntities.length; i++) {
    const entity = blockEntities[i];
    if (entity.type !== 'BLOCK') continue;
    const name = group(entity, 2, ''), content = [];
    while (++i < blockEntities.length && blockEntities[i].type !== 'ENDBLK') content.push(blockEntities[i]);
    blocks.set(name, { entities: content, base: { x: numeric(entity, 10), y: numeric(entity, 20) } });
  }
  const segments = [], unsupported = new Set();
  const identity = { x: 0, y: 0, sx: 1, sy: 1, angle: 0 };
  function addPath(points, layer, transform = identity, closed = false) {
    const all = closed && points.length > 2 ? [...points, points[0]] : points;
    for (let index = 1; index < all.length; index++) {
      const a = transformPoint(all[index - 1], transform), b = transformPoint(all[index], transform);
      if (distance(a, b) * scale < .02) continue;
      segments.push({ x1: a.x * scale, z1: -a.y * scale, x2: b.x * scale, z2: -b.y * scale, layer });
      if (segments.length > 18000) throw new Error('This drawing has too much linework. Export the wall layers as a separate DXF.');
    }
  }
  function walk(entities, transform = identity, inheritedLayer = '0', depth = 0) {
    if (depth > 6) { warnings.push('A deeply nested block was skipped. Explode nested blocks in your CAD application if it is needed.'); return; }
    for (let index = 0; index < entities.length; index++) {
      const entity = entities[index], ownLayer = group(entity, 8, '0'), layer = ownLayer === '0' ? inheritedLayer : ownLayer;
      if (entity.type === 'LINE') addPath([{ x: numeric(entity, 10), y: numeric(entity, 20) }, { x: numeric(entity, 11), y: numeric(entity, 21) }], layer, transform);
      else if (entity.type === 'LWPOLYLINE' || entity.type === 'POLYLINE') {
        let vertices;
        if (entity.type === 'LWPOLYLINE') vertices = polylineVertices(entity);
        else {
          vertices = [];
          while (entities[index + 1]?.type === 'VERTEX') { const vertex = entities[++index]; vertices.push({ x: numeric(vertex, 10), y: numeric(vertex, 20), bulge: numeric(vertex, 42) }); }
          if (entities[index + 1]?.type === 'SEQEND') index += 1;
        }
        const closed = Boolean(numeric(entity, 70) & 1), total = closed ? vertices.length : vertices.length - 1;
        for (let j = 0; j < total; j++) addPath(bulgePoints(vertices[j], vertices[(j + 1) % vertices.length], vertices[j].bulge, .03 / scale), layer, transform);
      } else if (entity.type === 'ARC' || entity.type === 'CIRCLE') {
        const cx = numeric(entity, 10), cy = numeric(entity, 20), radius = numeric(entity, 40);
        if (radius <= 0) continue;
        const start = entity.type === 'CIRCLE' ? 0 : numeric(entity, 50) * Math.PI / 180;
        let end = entity.type === 'CIRCLE' ? Math.PI * 2 : numeric(entity, 51) * Math.PI / 180;
        while (end <= start) end += Math.PI * 2;
        const count = Math.max(6, Math.min(120, Math.ceil((end - start) * radius * scale / .12)));
        addPath(Array.from({ length: count + 1 }, (_, i) => ({ x: cx + Math.cos(start + (end - start) * i / count) * radius, y: cy + Math.sin(start + (end - start) * i / count) * radius })), layer, transform);
      } else if (entity.type === 'INSERT') {
        const block = blocks.get(group(entity, 2, ''));
        if (!block) { warnings.push('An unresolved block reference was skipped.'); continue; }
        const angle = numeric(entity, 50) * Math.PI / 180;
        const sx = numeric(entity, 41, 1), sy = numeric(entity, 42, 1);
        const insertion = transformPoint({ x: numeric(entity, 10), y: numeric(entity, 20) }, transform);
        const rotatedBase = transformPoint(block.base, { x: 0, y: 0, sx: transform.sx * sx, sy: transform.sy * sy, angle: transform.angle + angle });
        walk(block.entities, { x: insertion.x - rotatedBase.x, y: insertion.y - rotatedBase.y, sx: transform.sx * sx, sy: transform.sy * sy, angle: transform.angle + angle }, layer, depth + 1);
      } else if (!['SEQEND', 'VERTEX', 'ENDSEC', 'ENDBLK'].includes(entity.type)) unsupported.add(entity.type);
    }
  }
  walk(entitiesFromPairs(sections.get('ENTITIES')));
  const layers = [...new Set(segments.map(item => item.layer))].sort();
  let selectedLayers = typeof options.layers === 'string' ? options.layers.split(',').map(value => value.trim()).filter(Boolean) : options.layers;
  if (!selectedLayers?.length) {
    if (layers.includes('A-WALL-CENTER')) selectedLayers = ['A-WALL-CENTER'];
    else {
      const wallLayers = layers.filter(layer => /wall|partition|masonry|murs?/i.test(layer) && !/hatch|dimension|annotation|face/i.test(layer));
      selectedLayers = wallLayers.length ? wallLayers : layers.filter(layer => !/dim|text|annotation|defpoints|furniture|window|door|hatch|grid/i.test(layer));
    }
  }
  const selected = segments.filter(item => selectedLayers.includes(item.layer));
  const deduplicated = [], seen = new Set();
  for (const item of selected) {
    const a = `${Math.round(item.x1 * 1000)},${Math.round(item.z1 * 1000)}`, b = `${Math.round(item.x2 * 1000)},${Math.round(item.z2 * 1000)}`;
    const key = [a, b].sort().join('|');
    if (!seen.has(key)) { seen.add(key); deduplicated.push(item); }
  }
  if (!deduplicated.length) throw new Error('No supported wall linework was found. Choose a wall layer, or export LINE or LWPOLYLINE geometry as ASCII DXF.');
  const bounds = deduplicated.reduce((box, line) => ({ minX: Math.min(box.minX, line.x1, line.x2), maxX: Math.max(box.maxX, line.x1, line.x2), minZ: Math.min(box.minZ, line.z1, line.z2), maxZ: Math.max(box.maxZ, line.z1, line.z2) }), { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity });
  if (unsupported.size) warnings.push(`Non-wall entities skipped: ${[...unsupported].join(', ')}. Dimensions, text, hatches, and 3D solids are not reconstructed.`);
  return { walls: deduplicated, layers, selectedLayers, units, unitScale: scale, bounds: { ...bounds, width: bounds.maxX - bounds.minX, depth: bounds.maxZ - bounds.minZ }, warnings: [...new Set(warnings)], entityCount: segments.length };
}

function batch(scene, label, operation) {
  scene.beginTransaction?.(label);
  try { return operation(); } finally { scene.endTransaction?.(); }
}

export async function importDxf(file, scene, options = {}) {
  if (!file || typeof file.text !== 'function') throw new Error('Choose an ASCII DXF floor plan.');
  if (file.size > 25 * 1024 * 1024) throw new Error('DXF drawings can be up to 25 MB. Export just the required wall layers.');
  if (typeof scene.addWall !== 'function') throw new Error('The architectural workspace is still loading.');
  const drawing = parseDxf(await file.text(), options);
  if (Math.max(drawing.bounds.width, drawing.bounds.depth) > 58) throw new Error('This plan exceeds the 58 m workspace. Check the DXF import units or export a smaller area.');
  const cx = (drawing.bounds.minX + drawing.bounds.maxX) / 2, cz = (drawing.bounds.minZ + drawing.bounds.maxZ) / 2;
  const pieces = drawing.walls.flatMap(wall => {
    const length = Math.hypot(wall.x2 - wall.x1, wall.z2 - wall.z1), count = Math.ceil(length / 24);
    return Array.from({ length: count }, (_, i) => ({ x1: wall.x1 + (wall.x2 - wall.x1) * i / count - cx, z1: wall.z1 + (wall.z2 - wall.z1) * i / count - cz, x2: wall.x1 + (wall.x2 - wall.x1) * (i + 1) / count - cx, z2: wall.z1 + (wall.z2 - wall.z1) * (i + 1) / count - cz, height: options.height || scene.getRoomDimensions?.().height || 3, thickness: options.thickness || .15, name: `${wall.layer} wall` }));
  });
  for (const wall of pieces) {
    if (wall.height < .3 || wall.height > 8 || wall.thickness < .04 || wall.thickness > .8) throw new Error('DXF wall height must be 0.3–8 m and thickness 0.04–0.8 m.');
    if ([wall.x1, wall.z1, wall.x2, wall.z2].some(value => !Number.isFinite(value) || Math.abs(value) > 30)) throw new Error('A wall coordinate is outside the ±30 m workspace. Check your drawing units.');
  }
  const existing = options.replace ? 0 : scene.getObjects?.().length || 0;
  if (pieces.length > 200 || pieces.length + existing > 245) throw new Error(`This import contains ${pieces.length} wall segments. Choose a wall layer or simplify the drawing to stay below the 250-object workspace limit.`);
  const created = batch(scene, 'Import DXF walls', () => {
    if (options.replace) scene.setTemplate('empty');
    const room = scene.getRoomDimensions?.() || {};
    scene.setRoomDimensions?.({ width: Math.min(30, Math.max(options.replace ? 2.5 : room.width || 2.5, drawing.bounds.width + 1)), depth: Math.min(30, Math.max(options.replace ? 2.5 : room.depth || 2.5, drawing.bounds.depth + 1)), height: options.height || room.height || 3 });
    return pieces.map(wall => scene.addWall(wall));
  });
  scene.setView('top'); scene.fitView?.();
  return { count: created.length, units: drawing.units, layers: drawing.selectedLayers, warnings: drawing.warnings, origin: { x: cx, z: cz }, bounds: drawing.bounds, message: `${created.length} precise wall segments imported from ${drawing.units.toUpperCase()} drawing units.` };
}

export function getPlanGeometry(scene) {
  const rawWalls = typeof scene.getWalls === 'function' ? scene.getWalls() : (scene.getObjects?.() || []).filter(object => object.type === 'wall');
  const walls = rawWalls.map(wall => {
    const length = number(wall.length ?? wall.params?.length ?? wall.width, 1), angle = number(wall.rotation) * Math.PI / 180;
    const x = number(wall.x), z = number(wall.z);
    const explicit = [wall.x1, wall.z1, wall.x2, wall.z2].every(finite);
    return { ...wall, x1: explicit ? Number(wall.x1) : x - Math.cos(angle) * length / 2, z1: explicit ? Number(wall.z1) : z + Math.sin(angle) * length / 2, x2: explicit ? Number(wall.x2) : x + Math.cos(angle) * length / 2, z2: explicit ? Number(wall.z2) : z - Math.sin(angle) * length / 2, length, thickness: number(wall.thickness ?? wall.params?.thickness, .15), height: number(wall.height ?? wall.params?.height, 3) };
  });
  const openings = scene.getOpenings?.() || [];
  const furniture = (scene.getObjects?.() || []).filter(object => !['wall', 'door', 'window'].includes(object.type) && object.visible !== false);
  const room = scene.getRoomDimensions?.() || { width: 8.4, depth: 6.5, height: 3.3 };
  return { walls, openings, furniture, room };
}

function pointOnWall(wall, offset, lateral = 0) {
  const length = Math.hypot(wall.x2 - wall.x1, wall.z2 - wall.z1) || 1, dx = (wall.x2 - wall.x1) / length, dz = (wall.z2 - wall.z1) / length;
  return { x: wall.x1 + dx * offset - dz * lateral, z: wall.z1 + dz * offset + dx * lateral };
}

function wallPolygon(wall, start = 0, end) {
  const length = Math.hypot(wall.x2 - wall.x1, wall.z2 - wall.z1);
  return [pointOnWall(wall, start, -wall.thickness / 2), pointOnWall(wall, end ?? length, -wall.thickness / 2), pointOnWall(wall, end ?? length, wall.thickness / 2), pointOnWall(wall, start, wall.thickness / 2)];
}

/** Produces a conventional metre-based ASCII DXF with independent center, face, opening, furniture, and annotation layers. */
export function createDxf(scene, { units = 'm', name = 'Studio Mint' } = {}) {
  const data = getPlanGeometry(scene), scale = 1 / (UNIT_SCALE[units] || 1);
  const output = [];
  const pair = (code, value) => output.push(String(code), String(typeof value === 'number' ? round(value) : cleanText(value)));
  pair(0, 'SECTION'); pair(2, 'HEADER'); pair(9, '$ACADVER'); pair(1, 'AC1027'); pair(9, '$INSUNITS'); pair(70, INSUNITS[units] || 6); pair(9, '$MEASUREMENT'); pair(70, 1); pair(0, 'ENDSEC');
  pair(0, 'SECTION'); pair(2, 'TABLES'); pair(0, 'TABLE'); pair(2, 'LAYER'); pair(70, 6);
  [['A-WALL-CENTER', 8], ['A-WALL-FACE', 7], ['A-DOOR', 3], ['A-WINDOW', 4], ['A-FURNITURE', 9], ['A-NOTES', 8]].forEach(([layer, color]) => { pair(0, 'LAYER'); pair(2, layer); pair(70, 0); pair(62, color); pair(6, 'CONTINUOUS'); });
  pair(0, 'ENDTAB'); pair(0, 'ENDSEC'); pair(0, 'SECTION'); pair(2, 'ENTITIES');
  function line(a, b, layer) { pair(0, 'LINE'); pair(8, layer); pair(10, a.x * scale); pair(20, -a.z * scale); pair(30, 0); pair(11, b.x * scale); pair(21, -b.z * scale); pair(31, 0); }
  function polyline(points, layer) { pair(0, 'LWPOLYLINE'); pair(8, layer); pair(90, points.length); pair(70, 1); points.forEach(point => { pair(10, point.x * scale); pair(20, -point.z * scale); }); }
  for (const wall of data.walls) {
    line({ x: wall.x1, z: wall.z1 }, { x: wall.x2, z: wall.z2 }, 'A-WALL-CENTER');
    const length = Math.hypot(wall.x2 - wall.x1, wall.z2 - wall.z1);
    const openings = data.openings.filter(opening => opening.wallId === wall.id).map(opening => ({ ...opening, offset: number(opening.offset ?? opening.params?.offset), width: number(opening.width ?? opening.params?.width, .9) })).sort((a, b) => a.offset - b.offset);
    let cursor = 0;
    for (const opening of openings) {
      const start = Math.max(cursor, opening.offset), end = Math.min(length, start + opening.width);
      if (start > cursor) polyline(wallPolygon(wall, cursor, start), 'A-WALL-FACE');
      const a = pointOnWall(wall, start), b = pointOnWall(wall, end);
      if (opening.type === 'window') { line(pointOnWall(wall, start, -.025), pointOnWall(wall, end, -.025), 'A-WINDOW'); line(pointOnWall(wall, start, .025), pointOnWall(wall, end, .025), 'A-WINDOW'); }
      else { const leaf = pointOnWall(wall, start, opening.width); line(a, leaf, 'A-DOOR'); line(a, b, 'A-DOOR'); }
      cursor = end;
    }
    if (cursor < length) polyline(wallPolygon(wall, cursor, length), 'A-WALL-FACE');
  }
  for (const object of data.furniture) {
    const width = number(object.width, 1), depth = number(object.depth, 1), angle = -number(object.rotation) * Math.PI / 180;
    const points = [[-width / 2, -depth / 2], [width / 2, -depth / 2], [width / 2, depth / 2], [-width / 2, depth / 2]].map(([x, z]) => ({ x: number(object.x) + x * Math.cos(angle) - z * Math.sin(angle), z: number(object.z) + x * Math.sin(angle) + z * Math.cos(angle) }));
    polyline(points, 'A-FURNITURE');
  }
  pair(0, 'TEXT'); pair(8, 'A-NOTES'); pair(10, -data.room.width / 2 * scale); pair(20, -(data.room.depth / 2 + .6) * scale); pair(30, 0); pair(40, .14 * scale); pair(1, `${name} | Studio Mint | Units: ${units}`);
  pair(0, 'ENDSEC'); pair(0, 'EOF');
  return output.join('\r\n') + '\r\n';
}

export function createSvgPlan(scene, { name = 'Studio Mint', scale = 50, includeFurniture = true } = {}) {
  const data = getPlanGeometry(scene), margin = .9, titleHeight = 1.1;
  const minX = Math.min(-data.room.width / 2, ...data.walls.flatMap(wall => [wall.x1, wall.x2])) - margin;
  const maxX = Math.max(data.room.width / 2, ...data.walls.flatMap(wall => [wall.x1, wall.x2])) + margin;
  const minZ = Math.min(-data.room.depth / 2, ...data.walls.flatMap(wall => [wall.z1, wall.z2])) - margin;
  const maxZ = Math.max(data.room.depth / 2, ...data.walls.flatMap(wall => [wall.z1, wall.z2])) + margin + titleHeight;
  const width = maxX - minX, height = maxZ - minZ, p = point => `${round(point.x * 100)},${round(point.z * 100)}`;
  const content = [`<svg xmlns="http://www.w3.org/2000/svg" width="${round(width * 1000 / scale)}mm" height="${round(height * 1000 / scale)}mm" viewBox="${minX * 100} ${minZ * 100} ${width * 100} ${height * 100}"><title>${xml(name)} — scaled architectural floor plan</title><desc>Studio Mint architectural study. Print at 100% for 1:${scale} scale. Dimensions in metres. Verify on site before construction.</desc><rect x="${minX * 100}" y="${minZ * 100}" width="${width * 100}" height="${height * 100}" fill="white"/><style>text{font-family:Arial,sans-serif;fill:#243a30}.note{font-size:10px;fill:#71806a}.dim{font-size:12px}.wall{fill:#35483e;stroke:#263b30;stroke-width:.8;stroke-linejoin:miter}.furn{fill:#e9ece5;stroke:#a6b09d;stroke-width:1}.opening{fill:white}.glass{fill:none;stroke:#5c8e91;stroke-width:1.2}.door{fill:none;stroke:#83917a;stroke-width:1.3}.dimension{fill:none;stroke:#7c8974;stroke-width:.8}</style>`];
  if (includeFurniture) data.furniture.forEach(object => {
    const w = number(object.width, 1) * 100, d = number(object.depth, 1) * 100;
    content.push(`<g transform="translate(${number(object.x) * 100} ${number(object.z) * 100}) rotate(${-number(object.rotation)})"><rect class="furn" x="${-w / 2}" y="${-d / 2}" width="${w}" height="${d}" rx="3"/><text class="note" text-anchor="middle" y="3">${xml(object.name || object.type)}</text></g>`);
  });
  data.walls.forEach(wall => {
    content.push(`<polygon class="wall" points="${wallPolygon(wall).map(p).join(' ')}"/>`);
    const length = Math.hypot(wall.x2 - wall.x1, wall.z2 - wall.z1), mid = pointOnWall(wall, length / 2, -.29);
    const a = pointOnWall(wall, 0, -.23), b = pointOnWall(wall, length, -.23);
    content.push(`<path class="dimension" d="M${p(a)} L${p(b)}"/><text class="dim" x="${mid.x * 100}" y="${mid.z * 100 - 3}" text-anchor="middle">${length.toFixed(3)} m</text>`);
    data.openings.filter(opening => opening.wallId === wall.id).forEach(opening => {
      const offset = number(opening.offset ?? opening.params?.offset), ow = number(opening.width ?? opening.params?.width, .9);
      const gapWall = { ...wall, thickness: wall.thickness + .025 };
      content.push(`<polygon class="opening" points="${wallPolygon(gapWall, offset, offset + ow).map(p).join(' ')}"/>`);
      if (opening.type === 'window') {
        const a = pointOnWall(wall, offset, -.025), b = pointOnWall(wall, offset + ow, -.025), c = pointOnWall(wall, offset, .025), d = pointOnWall(wall, offset + ow, .025);
        content.push(`<path class="glass" d="M${p(a)} L${p(b)} M${p(c)} L${p(d)}"/>`);
      } else {
        const hinge = pointOnWall(wall, offset), closed = pointOnWall(wall, offset + ow), opened = pointOnWall(wall, offset, ow);
        content.push(`<path class="door" d="M${p(hinge)} L${p(opened)} M${p(closed)} A${ow * 100},${ow * 100} 0 0 1 ${p(opened)}"/>`);
      }
    });
  });
  const baseline = (maxZ - titleHeight + .25) * 100;
  content.push(`<line x1="${(minX + .1) * 100}" y1="${baseline - 20}" x2="${(maxX - .1) * 100}" y2="${baseline - 20}" stroke="#d4dccd"/><text x="${(minX + .1) * 100}" y="${baseline + 3}" font-size="20">${xml(name)}</text><text class="note" x="${(minX + .1) * 100}" y="${baseline + 25}">STUDIO MINT · FLOOR PLAN · 1:${scale} AT 100% PRINT SIZE · METRES</text><text class="note" text-anchor="end" x="${(maxX - .1) * 100}" y="${baseline + 3}">${data.room.width.toFixed(2)} × ${data.room.depth.toFixed(2)} m · ${(data.room.width * data.room.depth).toFixed(2)} m²</text><text class="note" text-anchor="end" x="${(maxX - .1) * 100}" y="${baseline + 25}">Concept study — verify all dimensions on site.</text></svg>`);
  return content.join('');
}

function download(content, name, extension, mime) {
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const link = document.createElement('a'); link.href = url; link.download = `${String(name || 'studio-mint').replace(/[^a-z0-9_-]+/gi, '-').toLowerCase()}-floor-plan.${extension}`; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000); return { filename: link.download };
}
export const downloadDxf = (scene, name, options = {}) => download(createDxf(scene, { ...options, name }), name, 'dxf', 'application/dxf');
export const downloadSvgPlan = (scene, name, options = {}) => download(createSvgPlan(scene, { ...options, name }), name, 'svg', 'image/svg+xml');

function selected(scene) {
  const id = scene.getStats?.().selectedId;
  return [...(scene.getObjects?.() || []), ...(scene.getWalls?.() || []), ...(scene.getOpenings?.() || [])].find(object => object.id === id);
}
function validateRange(value, min, max, name) { if (!Number.isFinite(value) || value < min || value > max) throw new Error(`${name} must be between ${min} and ${max} metres.`); return value; }

/** CAD commands use the user's chosen display units, converted to precise engine metres. */
export async function executeCadCommand(input, scene, { units = 'm', height, thickness = .15 } = {}) {
  const tokens = String(input || '').trim().split(/[\s,]+/).filter(Boolean);
  const command = (tokens.shift() || '').toUpperCase(), values = tokens.map(Number), unit = UNIT_SCALE[units] || 1;
  const lengths = values.map(value => value * unit), room = scene.getRoomDimensions?.() || { height: 3 };
  const selectedObject = selected(scene);
  const requireSelection = () => { if (!selectedObject) throw new Error('Select an object or wall first.'); return selectedObject; };
  const coordinates = count => { if (values.length < count || values.slice(0, count).some(value => !Number.isFinite(value))) throw new Error('Enter numeric coordinates, separated by spaces or commas. Type HELP for examples.'); lengths.slice(0, count).forEach(value => validateRange(value, -30, 30, 'Coordinate')); };
  if (!command || command === 'HELP' || command === '?') return { message: 'WALL x1,z1 x2,z2 · RECT x1,z1 x2,z2 · MOVE x,z[,y] · ROTATE degrees · DIM width,depth,height · HEIGHT value · THICKNESS value · DOOR width,height,offset · WINDOW width,height,sill,offset · TOP · 3D · FIT · UNDO · REDO' };
  if (['WALL', 'W', 'LINE', 'L'].includes(command)) {
    coordinates(4); const wallHeight = height || room.height;
    const wall = scene.addWall({ x1: lengths[0], z1: lengths[1], x2: lengths[2], z2: lengths[3], height: wallHeight, thickness });
    return { message: `Wall created: ${Math.hypot(lengths[2] - lengths[0], lengths[3] - lengths[1]).toFixed(3)} m.`, ids: wall ? [wall.id] : [] };
  }
  if (['RECT', 'RECTANGLE', 'REC'].includes(command)) {
    coordinates(4); const [x1, z1, x2, z2] = lengths;
    if (Math.abs(x2 - x1) < .2 || Math.abs(z2 - z1) < .2) throw new Error('A room rectangle needs two sides of at least 0.2 m.');
    const points = [[x1, z1], [x2, z1], [x2, z2], [x1, z2]];
    const walls = batch(scene, 'Draw rectangular room', () => points.map(([x, z], index) => { const next = points[(index + 1) % 4]; return scene.addWall({ x1: x, z1: z, x2: next[0], z2: next[1], height: height || room.height, thickness }); }));
    return { message: `Four exact walls created: ${Math.abs(x2 - x1).toFixed(3)} × ${Math.abs(z2 - z1).toFixed(3)} m.`, ids: walls.map(wall => wall.id) };
  }
  if (['MOVE', 'M'].includes(command)) { requireSelection(); coordinates(2); scene.setTransform({ x: lengths[0], z: lengths[1] }); if (finite(lengths[2])) scene.setObjectElevation?.(selectedObject.id, lengths[2]); return { message: `Position set to ${lengths.slice(0, 2).map(value => value.toFixed(3)).join(', ')} m.` }; }
  if (['ROTATE', 'RO'].includes(command)) { requireSelection(); if (!Number.isFinite(values[0])) throw new Error('ROTATE needs an angle in degrees.'); scene.setTransform({ rotation: values[0] }); return { message: `Rotation set to ${values[0]}°.` }; }
  if (['DIM', 'SIZE'].includes(command)) { requireSelection(); coordinates(3); ['Width', 'Depth', 'Height'].forEach((name, i) => validateRange(lengths[i], .01, 30, name)); scene.setObjectDimensions(selectedObject.id, { width: lengths[0], depth: lengths[1], height: lengths[2] }); return { message: `Object dimensions set to ${lengths.slice(0, 3).map(value => value.toFixed(3)).join(' × ')} m.` }; }
  if (['HEIGHT', 'H'].includes(command)) { requireSelection(); validateRange(lengths[0], .1, 8, 'Height'); if (selectedObject.type === 'wall' || scene.getWalls?.().some(wall => wall.id === selectedObject.id)) scene.updateWall(selectedObject.id, { height: lengths[0] }); else scene.setObjectDimensions(selectedObject.id, { height: lengths[0] }); return { message: `Height set to ${lengths[0].toFixed(3)} m.` }; }
  if (['THICKNESS', 'T'].includes(command)) { requireSelection(); validateRange(lengths[0], .06, .6, 'Wall thickness'); scene.updateWall(selectedObject.id, { thickness: lengths[0] }); return { message: `Wall thickness set to ${(lengths[0] * 1000).toFixed(0)} mm.` }; }
  if (command === 'DOOR' || command === 'WINDOW') {
    const wallId = selectedObject?.wallId || selectedObject?.params?.wallId || (scene.getWalls?.().some(wall => wall.id === selectedObject?.id) ? selectedObject.id : null);
    if (!wallId) throw new Error('Select the host wall before adding a door or window.');
    validateRange(lengths[0], .3, 6, 'Opening width'); validateRange(lengths[1], .3, 6, 'Opening height');
    const opening = scene.addOpening(command.toLowerCase(), { wallId, width: lengths[0], height: lengths[1], sill: command === 'WINDOW' ? lengths[2] ?? .9 : 0, offset: command === 'WINDOW' ? lengths[3] ?? .5 : lengths[2] ?? .5 });
    return { message: `${command === 'WINDOW' ? 'Window' : 'Door'} cut into the selected wall.`, ids: opening ? [opening.id] : [] };
  }
  if (['DELETE', 'ERASE', 'E'].includes(command)) { requireSelection(); scene.deleteSelected(); return { message: 'Selection deleted. Use UNDO to restore it.' }; }
  if (['DUPLICATE', 'COPY', 'CO'].includes(command)) { requireSelection(); const copy = scene.duplicateSelected(); return { message: 'Selection duplicated.', ids: copy ? [copy.id] : [] }; }
  if (command === 'UNDO' || command === 'U') return { message: scene.undo() ? 'Previous design action restored.' : 'No earlier action to undo.' };
  if (command === 'REDO') return { message: scene.redo() ? 'Design action reapplied.' : 'No later action to redo.' };
  if (['TOP', 'PLAN', '2D'].includes(command)) { scene.setView('top'); return { message: 'Orthographic plan view.' }; }
  if (command === '3D' || command === 'INTERIOR') { scene.setView('interior'); return { message: 'Human-height interior view.' }; }
  if (command === 'DOLLHOUSE') { scene.setView('perspective'); return { message: 'Architectural overview.' }; }
  if (command === 'WALK') { scene.setView('walkthrough'); return { message: 'Walkthrough: W/A/S/D or arrows to move; drag to look around.' }; }
  if (command === 'FIT' || command === 'ZOOM') { scene.fitView(); return { message: 'Drawing fitted to view.' }; }
  if (command === 'SELECT') { if (!tokens[0]) throw new Error('SELECT needs an object ID.'); const object = scene.selectObject(tokens[0]); if (!object) throw new Error('That object ID is not in this project.'); return { message: `${object.name || 'Object'} selected.` }; }
  throw new Error(`Unknown command ${command}. Type HELP for drafting examples.`);
}
