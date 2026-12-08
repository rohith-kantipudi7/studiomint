import * as THREE from 'three';

const bounded = (value, min, max, fallback) => THREE.MathUtils.clamp(Number.isFinite(Number(value)) ? Number(value) : fallback, min, max);
const mm = value => Math.round(value * 1000) / 1000;
const identity = () => `opening-${globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2)}`;

/** Physical wall panels, joinery, openings and collision tests, all measured in metres. */
export function createArchitecture({ scene, getRoomDimensions, wallMaterial, trimMaterial, woodMaterial, getCamera, requestRender }) {
  const root = new THREE.Group(); root.name = 'Architecture and joinery'; scene.add(root);
  const ceilingGroup = new THREE.Group(); ceilingGroup.name = 'Ceiling and cornices'; root.add(ceilingGroup);
  const walls = new Map();
  const openings = new Map();
  const shellOverrides = new Map();
  const ownedMaterials = new Set();
  const trim = trimMaterial || new THREE.MeshStandardMaterial({ color: '#eee9df', roughness: .7 });
  const timber = woodMaterial || new THREE.MeshStandardMaterial({ color: '#9c7959', roughness: .55 });
  const handle = new THREE.MeshStandardMaterial({ color: '#a78d60', metalness: .85, roughness: .24 });
  const glass = new THREE.MeshPhysicalMaterial({ color: '#d3e2dc', transparent: true, opacity: .25, roughness: .055, metalness: .04, transmission: .35, thickness: .014, ior: 1.48, side: THREE.DoubleSide, depthWrite: false });
  const cutLine = new THREE.LineDashedMaterial({ color: '#617c68', dashSize: .08, gapSize: .045, transparent: true, opacity: .8, depthTest: false });
  ownedMaterials.add(handle); ownedMaterials.add(glass); ownedMaterials.add(cutLine);
  if (!trimMaterial) ownedMaterials.add(trim);
  if (!woodMaterial) ownedMaterials.add(timber);
  let cutaway = true;
  let ceiling = false;
  let shellVisible = true;
  let planMode = false;
  let disposed = false;
  let defaultWindowRemoved = false;

  function clearGroup(group) {
    group.children.slice().forEach(child => {
      group.remove(child);
      child.traverse(part => part.geometry?.dispose());
    });
  }
  function panel(parent, size, position, material, extra = {}) {
    if (size.some(value => value <= .0001)) return null;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
    mesh.position.set(...position); mesh.castShadow = true; mesh.receiveShadow = true;
    Object.assign(mesh.userData, extra); parent.add(mesh); return mesh;
  }
  function cylinder(parent, radius, length, position, material, rotation = [0, 0, 0]) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 16), material);
    mesh.position.set(...position); mesh.rotation.set(...rotation); mesh.castShadow = true; parent.add(mesh); return mesh;
  }
  function dimensionsOf(wall) {
    wall.group.updateWorldMatrix(true, true);
    const scale = wall.group.getWorldScale(new THREE.Vector3());
    return { length: wall.params.length * Math.abs(scale.x), height: wall.params.height * Math.abs(scale.y), thickness: wall.params.thickness * Math.abs(scale.z), sx: Math.abs(scale.x), sy: Math.abs(scale.y), sz: Math.abs(scale.z) };
  }
  function wallDescriptor(wall) {
    const dimensions = dimensionsOf(wall);
    const start = wall.group.localToWorld(new THREE.Vector3(-wall.params.length / 2, 0, 0));
    const end = wall.group.localToWorld(new THREE.Vector3(wall.params.length / 2, 0, 0));
    return { id: wall.id, type: 'wall', objectId: wall.shell ? null : wall.id, name: wall.name || wall.group.name, shell: wall.shell, isShell: wall.shell, x1: mm(start.x), z1: mm(start.z), x2: mm(end.x), z2: mm(end.z), x: mm((start.x + end.x) / 2), z: mm((start.z + end.z) / 2), rotation: mm(THREE.MathUtils.radToDeg(wall.group.rotation.y)), scale: 1, length: mm(dimensions.length), width: mm(dimensions.length), height: mm(dimensions.height), depth: mm(dimensions.thickness), dimensions: { width: mm(dimensions.length), depth: mm(dimensions.thickness), height: mm(dimensions.height) }, thickness: mm(dimensions.thickness), elevation: mm(start.y), y: mm(start.y), visible: wall.manualVisible !== false, visibleInView: wall.group.visible, locked: Boolean(wall.locked), color: `#${wall.material.color?.getHexString() || 'e6e4d8'}`, openings: getOpenings(wall.id).length };
  }
  function normalizeOpening(type, config, wall, previous = {}) {
    const dims = dimensionsOf(wall);
    const width = bounded(config.width ?? previous.width, .25, Math.max(.25, dims.length - .16), type === 'door' ? .9 : 1.5);
    const sill = type === 'door' ? 0 : bounded(config.sill ?? previous.sill, 0, Math.max(0, dims.height - .3), .9);
    const height = bounded(config.height ?? previous.height, .25, Math.max(.25, dims.height - sill - .05), type === 'door' ? 2.1 : 1.2);
    const offset = bounded(config.offset ?? previous.offset, .04, dims.length - width - .04, (dims.length - width) / 2);
    return { id: previous.id || config.id || identity(), type, wallId: wall.id, width: mm(width), height: mm(height), offset: mm(offset), sill: mm(sill), hinge: (config.hinge ?? previous.hinge) === 'right' ? 'right' : 'left', angle: bounded(config.angle ?? previous.angle, 0, 165, type === 'door' ? 35 : 0), autoDefault: Boolean(config.autoDefault ?? previous.autoDefault) };
  }
  function openingLocal(opening, wall) {
    const dims = dimensionsOf(wall);
    const normalized = normalizeOpening(opening.type, opening, wall, opening);
    Object.assign(opening, normalized);
    return { ...opening, width: opening.width / dims.sx, height: opening.height / dims.sy, sill: opening.sill / dims.sy, offset: opening.offset / dims.sx, center: -wall.params.length / 2 + (opening.offset + opening.width / 2) / dims.sx };
  }
  function addDoor(wall, opening) {
    const group = new THREE.Group(); group.name = 'Door, frame and ironmongery'; group.userData.openingId = opening.id;
    const { width: w, height: h, center: x, sill: y } = opening;
    const depth = wall.params.thickness, casing = .055;
    const props = { openingId: opening.id, wallId: wall.id };
    for (const side of [-1, 1]) {
      panel(group, [casing, h + .055, depth + .055], [x + side * (w / 2 + casing / 2), y + h / 2, 0], trim, props);
      for (const face of [-1, 1]) panel(group, [.075, h + .115, .018], [x + side * (w / 2 + .044), y + h / 2 + .015, face * (depth / 2 + .036)], trim, props);
    }
    panel(group, [w + .11, casing, depth + .055], [x, y + h + .028, 0], trim, props);
    for (const face of [-1, 1]) panel(group, [w + .16, .075, .018], [x, y + h + .063, face * (depth / 2 + .036)], trim, props);
    const direction = opening.hinge === 'right' ? -1 : 1;
    const pivot = new THREE.Group(); pivot.position.set(x - direction * w / 2, y, 0);
    pivot.rotation.y = THREE.MathUtils.degToRad(-direction * opening.angle);
    pivot.name = 'Hinged door leaf'; pivot.userData.openingId = opening.id; group.add(pivot);
    panel(pivot, [w - .04, h - .025, .045], [direction * w / 2, h / 2, 0], timber, props);
    for (const face of [-1, 1]) {
      for (const [centerY, panelHeight] of [[h * .7, h * .39], [h * .25, h * .28]]) {
        const px = direction * w / 2, pz = face * .027;
        panel(pivot, [w - .21, .015, .013], [px, centerY - panelHeight / 2, pz], timber, props);
        panel(pivot, [w - .21, .015, .013], [px, centerY + panelHeight / 2, pz], timber, props);
        for (const sign of [-1, 1]) panel(pivot, [.015, panelHeight, .013], [px + sign * (w - .21) / 2, centerY, pz], timber, props);
      }
      const hx = direction * (w - .105), hy = Math.min(1.02, h * .48);
      panel(pivot, [.043, .14, .009], [hx, hy, face * .032], handle, props);
      cylinder(pivot, .019, .055, [hx, hy, face * .064], handle, [Math.PI / 2, 0, 0]);
      panel(pivot, [.125, .019, .022], [hx - direction * .044, hy, face * .091], handle, props);
    }
    for (const hingeY of [.22, h / 2, h - .22]) cylinder(pivot, .012, .075, [direction * .018, hingeY, -.024], handle);
    const swing = new THREE.Group(); swing.userData.planOnly = true; swing.userData.helper = true;
    const points = [];
    for (let i = 0; i <= 32; i++) { const a = i / 32 * Math.PI / 2; points.push(new THREE.Vector3(x - direction * w / 2 + direction * Math.cos(a) * w, .11, Math.sin(a) * w)); }
    const arc = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), cutLine); arc.computeLineDistances(); arc.renderOrder = 15; swing.add(arc); group.add(swing);
    wall.group.add(group);
  }
  function addWindow(wall, opening) {
    const group = new THREE.Group(); group.name = 'Window, glazing and casings'; group.userData.openingId = opening.id;
    const { width: w, height: h, center: x, sill: y } = opening;
    const d = wall.params.thickness, frame = .055;
    const props = { openingId: opening.id, wallId: wall.id };
    for (const side of [-1, 1]) panel(group, [frame, h + frame * 2, d + .055], [x + side * (w / 2 + frame / 2), y + h / 2, 0], timber, props);
    for (const edge of [0, 1]) panel(group, [w + frame * 2, frame, d + .055], [x, y + edge * h + (edge ? frame / 2 : -frame / 2), 0], timber, props);
    const pane = panel(group, [w - .025, h - .025, .009], [x, y + h / 2, 0], glass, props); if (pane) pane.castShadow = false;
    const divisions = w > 2.2 ? 2 : w > 1.15 ? 1 : 0;
    for (let i = 1; i <= divisions; i++) panel(group, [.028, h, .057], [x - w / 2 + w * i / (divisions + 1), y + h / 2, .015], timber, props);
    if (h > 1.6) panel(group, [w, .028, .057], [x, y + h * .52, .015], timber, props);
    panel(group, [w + .2, .045, d + .22], [x, y - .036, .07], trim, props);
    panel(group, [.018, .14, .035], [x + w * .35, y + h * .48, d / 2 + .043], handle, props);
    const plan = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(x - w / 2, .115, -.035), new THREE.Vector3(x + w / 2, .115, -.035), new THREE.Vector3(x - w / 2, .115, .035), new THREE.Vector3(x + w / 2, .115, .035)]), cutLine);
    plan.userData.planOnly = true; plan.userData.helper = true; plan.renderOrder = 15; group.add(plan);
    wall.group.add(group);
  }
  function rebuild(wall) {
    if (!wall) return;
    clearGroup(wall.group);
    const localOpenings = getOpenings(wall.id).map(opening => openingLocal(openings.get(opening.id), wall));
    const { length, height, thickness } = wall.params;
    const xCuts = [...new Set([-length / 2, length / 2, ...localOpenings.flatMap(opening => [opening.center - opening.width / 2, opening.center + opening.width / 2])])].sort((a, b) => a - b);
    for (let i = 0; i < xCuts.length - 1; i++) {
      const left = Math.max(-length / 2, xCuts[i]), right = Math.min(length / 2, xCuts[i + 1]);
      if (right - left < .0005) continue;
      const center = (left + right) / 2;
      const holes = localOpenings.filter(opening => center > opening.center - opening.width / 2 - .0001 && center < opening.center + opening.width / 2 + .0001).map(opening => [opening.sill, opening.sill + opening.height]).sort((a, b) => a[0] - b[0]);
      let bottom = 0;
      for (const [holeBottom, holeTop] of [...holes, [height, height]]) {
        if (holeBottom > bottom) panel(wall.group, [right - left, holeBottom - bottom, thickness], [center, (bottom + holeBottom) / 2, 0], wall.material, { wallId: wall.id, wallPanel: true });
        bottom = Math.max(bottom, holeTop);
      }
      if (!holes.some(hole => hole[0] < .04)) {
        for (const side of [-1, 1]) {
          panel(wall.group, [right - left, .105, .018], [center, .0525, side * (thickness / 2 + .012)], trim, { wallId: wall.id });
          panel(wall.group, [right - left, .012, .023], [center, .11, side * (thickness / 2 + .014)], trim, { wallId: wall.id });
        }
      }
    }
    for (const side of [-1, 1]) panel(wall.group, [length, .045, .025], [0, height - .045, side * (thickness / 2 + .015)], trim, { wallId: wall.id });
    localOpenings.forEach(opening => opening.type === 'door' ? addDoor(wall, opening) : addWindow(wall, opening));
    wall.group.traverse(child => { if (child.userData.planOnly) child.visible = planMode; });
    wall.signature = [wall.params.length, wall.params.height, wall.params.thickness, wall.group.scale.x, wall.group.scale.y, wall.group.scale.z, wall.material.uuid].join('|');
    requestRender();
  }
  function addOpening(type, config = {}) {
    if (!['door', 'window'].includes(type)) throw new Error('Choose a door or a window.');
    const wall = walls.get(config.wallId);
    if (!wall) throw new Error('Select a wall before adding an opening.');
    if (dimensionsOf(wall).length < .42) throw new Error('This wall segment is too short for an opening.');
    const opening = normalizeOpening(type, config, wall);
    const conflict = getOpenings(wall.id).find(other => Math.max(other.offset, opening.offset) < Math.min(other.offset + other.width, opening.offset + opening.width) + .06 && Math.max(other.sill, opening.sill) < Math.min(other.sill + other.height, opening.sill + opening.height));
    if (conflict) throw new Error('This opening overlaps another opening. Adjust its offset or width.');
    openings.set(opening.id, opening); rebuild(wall); return { ...opening };
  }
  function updateOpening(id, config = {}) {
    const previous = openings.get(id);
    if (!previous) return null;
    const wall = walls.get(config.wallId || previous.wallId);
    if (!wall) throw new Error('This wall could not be found.');
    const next = normalizeOpening(previous.type, { ...config, autoDefault: false }, wall, previous);
    const conflict = getOpenings(wall.id).find(other => other.id !== id && Math.max(other.offset, next.offset) < Math.min(other.offset + other.width, next.offset + next.width) + .06 && Math.max(other.sill, next.sill) < Math.min(other.sill + other.height, next.sill + next.height));
    if (conflict) throw new Error('Openings cannot overlap. Move this opening along its wall.');
    const oldWall = walls.get(previous.wallId);
    openings.set(id, next); rebuild(oldWall); if (oldWall !== wall) rebuild(wall); return { ...next };
  }
  function removeOpening(id) { const previous = openings.get(id); if (!previous) return false; if (id === 'shell-window') defaultWindowRemoved = true; openings.delete(id); rebuild(walls.get(previous.wallId)); return true; }
  function getOpenings(wallId) { return [...openings.values()].filter(opening => (!wallId || opening.wallId === wallId) && walls.has(opening.wallId)).map(opening => ({ ...opening })); }
  function getWalls() { return [...walls.values()].map(wallDescriptor); }
  function registerCustomWall(id, group, params, material) {
    const previous = walls.get(id);
    const wall = { id, group, params, material: material || previous?.material || wallMaterial, shell: false, name: group.name, visible: group.visible, manualVisible: group.visible };
    const signature = [params.length, params.height, params.thickness, group.scale.x, group.scale.y, group.scale.z, wall.material.uuid].join('|');
    walls.set(id, wall);
    if (previous?.group === group && previous.signature === signature) wall.signature = signature;
    else rebuild(wall);
    return wallDescriptor(wall);
  }
  function syncCustomWalls(records = []) {
    const ids = new Set(records.map(record => record.id));
    [...walls.values()].filter(wall => !wall.shell && !ids.has(wall.id)).forEach(wall => walls.delete(wall.id));
    records.forEach(record => registerCustomWall(record.id, record.group, record.params, record.material));
    updateVisibility();
  }
  function updateWall(id, values = {}) {
    const wall = walls.get(id); if (!wall) return null;
    const dims = dimensionsOf(wall);
    if (values.length !== undefined) wall.params.length = bounded(values.length, .02, 30, dims.length) / dims.sx;
    if (values.height !== undefined) wall.params.height = bounded(values.height, .3, 8, dims.height) / dims.sy;
    if (values.thickness !== undefined) wall.params.thickness = bounded(values.thickness, .04, .8, dims.thickness) / dims.sz;
    if (wall.shell) shellOverrides.set(id, { ...shellOverrides.get(id), ...wall.params });
    rebuild(wall); return wallDescriptor(wall);
  }
  function updateDimensions() {
    const { width: w, depth: d, height: h } = getRoomDimensions();
    const shell = [
      ['shell-back', 'North wall', -w / 2, -d / 2, w / 2, -d / 2],
      ['shell-right', 'East wall', w / 2, -d / 2, w / 2, d / 2],
      ['shell-front', 'South wall', w / 2, d / 2, -w / 2, d / 2],
      ['shell-left', 'West wall', -w / 2, d / 2, -w / 2, -d / 2],
    ];
    shell.forEach(([id, name, x1, z1, x2, z2]) => {
      let wall = walls.get(id);
      if (!wall) { const group = new THREE.Group(); group.name = name; group.userData.shellWallId = id; root.add(group); wall = { id, name, group, material: wallMaterial, shell: true, params: {} }; walls.set(id, wall); }
      wall.params = { length: Math.hypot(x2 - x1, z2 - z1), height: shellOverrides.get(id)?.height || h, thickness: shellOverrides.get(id)?.thickness || .16 };
      wall.name = shellOverrides.get(id)?.name || name; wall.manualVisible = shellOverrides.get(id)?.visible !== false; wall.locked = Boolean(shellOverrides.get(id)?.locked);
      const override = shellOverrides.get(id);
      if (override?.color) {
        if (wall.material === wallMaterial) { wall.material = wallMaterial.clone(); ownedMaterials.add(wall.material); }
        wall.material.color.set(override.color); wall.material.userData.mintRole = 'walls'; wall.material.userData.mintFinish = override.finish || 'plaster';
      }
      wall.group.position.set((x1 + x2) / 2, 0, (z1 + z2) / 2); wall.group.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
    });
    const original = openings.get('shell-window');
    if (!defaultWindowRemoved && (!original || original.autoDefault)) {
      const back = walls.get('shell-back');
      openings.set('shell-window', normalizeOpening('window', { id: 'shell-window', width: 3.18 * w / 8.4, height: 2.42 * h / 3.3, sill: .61 * h / 3.3, offset: w * (4.2 - 2.05 - 1.59) / 8.4, autoDefault: true }, back));
    }
    [...walls.values()].filter(wall => wall.shell).forEach(rebuild);
    clearGroup(ceilingGroup);
    panel(ceilingGroup, [w + .16, .12, d + .16], [0, h + .06, 0], trim);
    for (const x of [-w / 2 + .055, w / 2 - .055]) {
      panel(ceilingGroup, [.11, .07, d], [x, h - .035, 0], trim);
      panel(ceilingGroup, [.16, .025, d], [x, h - .082, 0], trim);
    }
    for (const z of [-d / 2 + .055, d / 2 - .055]) {
      panel(ceilingGroup, [w, .07, .11], [0, h - .035, z], trim);
      panel(ceilingGroup, [w, .025, .16], [0, h - .082, z], trim);
    }
    updateVisibility();
  }
  function updateVisibility() {
    const camera = getCamera();
    [...walls.values()].filter(wall => wall.shell).forEach(wall => {
      let visible = shellVisible && wall.manualVisible !== false;
      if (visible && cutaway && !planMode) {
        if (wall.id === (camera.position.x >= 0 ? 'shell-right' : 'shell-left')) visible = false;
        if (wall.id === (camera.position.z >= 0 ? 'shell-front' : 'shell-back')) visible = false;
      }
      wall.group.visible = visible; wall.visible = visible;
      wall.group.traverse(child => { if (child.userData.planOnly) child.visible = planMode; });
    });
    [...walls.values()].filter(wall => !wall.shell).forEach(wall => wall.group.traverse(child => { if (child.userData.planOnly) child.visible = planMode; }));
    ceilingGroup.visible = shellVisible && ceiling && !cutaway && !planMode;
  }
  function setCutaway(value) { cutaway = Boolean(value); updateVisibility(); requestRender(); }
  function setCeiling(value) { ceiling = Boolean(value); updateVisibility(); requestRender(); }
  function setPlanMode(value) { planMode = Boolean(value); updateVisibility(); requestRender(); }
  function setShellVisible(value) { shellVisible = Boolean(value); updateVisibility(); requestRender(); }
  function endpoints() { return getWalls().flatMap(wall => [{ x: wall.x1, z: wall.z1, wallId: wall.id }, { x: wall.x2, z: wall.z2, wallId: wall.id }]); }
  function snapPoint(point, { enabled = true, step = .1, threshold = .15, anchor = null, ortho = false } = {}) {
    const result = point.clone(); let snap = null;
    if (enabled) {
      const nearest = endpoints().map(endpoint => ({ ...endpoint, distance: Math.hypot(point.x - endpoint.x, point.z - endpoint.z) })).sort((a, b) => a.distance - b.distance)[0];
      if (nearest && nearest.distance <= threshold) { result.x = nearest.x; result.z = nearest.z; snap = 'endpoint'; }
      else { result.x = Math.round(result.x / step) * step; result.z = Math.round(result.z / step) * step; snap = 'grid'; }
    }
    if (ortho && anchor) { if (Math.abs(result.x - anchor.x) >= Math.abs(result.z - anchor.z)) result.z = anchor.z; else result.x = anchor.x; snap = snap === 'endpoint' ? snap : 'orthogonal'; }
    result.x = mm(result.x); result.z = mm(result.z); return { point: result, snap };
  }
  function distanceToSegment(px, pz, ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az;
    const t = THREE.MathUtils.clamp(((px - ax) * dx + (pz - az) * dz) / Math.max(.000001, dx * dx + dz * dz), 0, 1);
    return Math.hypot(px - ax - t * dx, pz - az - t * dz);
  }
  function isBlocked(position, radius = .2, bodyHeight = 1.7) {
    const room = getRoomDimensions();
    if (Math.abs(position.x) > room.width / 2 - radius || Math.abs(position.z) > room.depth / 2 - radius) return true;
    for (const wall of walls.values()) {
      if (!wall.shell && !wall.group.visible) continue;
      const dims = dimensionsOf(wall), local = wall.group.worldToLocal(position.clone());
      const x = local.x * dims.sx, z = local.z * dims.sz;
      const elevation = wall.group.getWorldPosition(new THREE.Vector3()).y;
      if (elevation > bodyHeight || elevation + dims.height < .2 || Math.abs(x) > dims.length / 2 + radius || Math.abs(z) > dims.thickness / 2 + radius) continue;
      const passage = getOpenings(wall.id).find(opening => opening.type === 'door' && opening.sill < .05 && opening.height >= bodyHeight && opening.angle >= 35 && Math.abs(x + dims.length / 2 - opening.offset - opening.width / 2) < opening.width / 2 - radius);
      if (!passage) return true;
      const side = passage.hinge === 'right' ? -1 : 1;
      const hingeX = -dims.length / 2 + passage.offset + (side === 1 ? 0 : passage.width);
      const angle = THREE.MathUtils.degToRad(passage.angle);
      if (distanceToSegment(x, z, hingeX, 0, hingeX + side * Math.cos(angle) * passage.width, Math.sin(angle) * passage.width) < radius + .025) return true;
    }
    return false;
  }
  function serialize() { return { version: 1, cutaway, ceiling, defaultWindowRemoved, openings: getOpenings(), shell: [...shellOverrides].map(([id, params]) => ({ id, ...params })) }; }
  function setWallSurface(id, appearance = {}) {
    const wall = walls.get(id); if (!wall?.shell || wall.locked && !appearance.restore) return false;
    if (wall.material === wallMaterial) { wall.material = wallMaterial.clone(); ownedMaterials.add(wall.material); }
    const material = wall.material;
    if (appearance.color) material.color.set(appearance.color);
    if (appearance.map) material.map = appearance.map;
    if (appearance.roughness !== undefined) material.roughness = appearance.roughness;
    if (appearance.metalness !== undefined) material.metalness = appearance.metalness;
    material.userData.mintRole = 'walls'; material.userData.mintFinish = appearance.finish || material.userData.mintFinish || 'plaster'; material.userData.mintSurfaceOverride = material.userData.mintFinish !== 'plaster'; material.needsUpdate = true;
    shellOverrides.set(id, { ...shellOverrides.get(id), ...wall.params, color: `#${material.color.getHexString()}`, finish: material.userData.mintFinish });
    rebuild(wall); return wallDescriptor(wall);
  }
  function validate(data) {
    if (!data) return null;
    if (typeof data !== 'object' || data.version !== 1 || !Array.isArray(data.openings) || data.openings.length > 200) throw new Error('The saved architecture data is invalid.');
    const ids = new Set();
    for (const opening of data.openings) {
      if (!opening || typeof opening.id !== 'string' || ids.has(opening.id) || !['door', 'window'].includes(opening.type) || typeof opening.wallId !== 'string' || !Number.isFinite(opening.width) || opening.width < .1 || opening.width > 30 || !Number.isFinite(opening.height) || opening.height < .1 || opening.height > 8 || !Number.isFinite(opening.offset) || !Number.isFinite(opening.sill)) throw new Error('A saved door or window has invalid measurements.');
      ids.add(opening.id);
    }
    return data;
  }
  function restore(data) {
    validate(data); shellOverrides.clear(); openings.clear();
    [...walls.values()].filter(wall => wall.shell).forEach(wall => { if (wall.material !== wallMaterial && ownedMaterials.has(wall.material)) { ownedMaterials.delete(wall.material); wall.material.dispose(); } wall.material = wallMaterial; });
    if (data) {
      (data.shell || []).forEach(wall => { if (['shell-back', 'shell-front', 'shell-left', 'shell-right'].includes(wall.id)) shellOverrides.set(wall.id, { height: bounded(wall.height, .3, 8, getRoomDimensions().height), thickness: bounded(wall.thickness, .04, .8, .16), name: String(wall.name || '').slice(0, 80), visible: wall.visible !== false, locked: Boolean(wall.locked), color: /^#[0-9a-f]{6}$/i.test(wall.color) ? wall.color : null, finish: typeof wall.finish === 'string' ? wall.finish.slice(0, 30) : null }); });
      data.openings.forEach(opening => openings.set(opening.id, { ...opening }));
      cutaway = data.cutaway !== false; ceiling = Boolean(data.ceiling); defaultWindowRemoved = Boolean(data.defaultWindowRemoved) || !data.openings.some(opening => opening.id === 'shell-window');
    } else { cutaway = true; ceiling = false; defaultWindowRemoved = false; }
    updateDimensions(); [...walls.values()].filter(wall => !wall.shell).forEach(rebuild); updateVisibility();
  }
  function dispose() { if (disposed) return; disposed = true; root.removeFromParent(); clearGroup(root); ownedMaterials.forEach(material => material.dispose()); walls.clear(); openings.clear(); }
  updateDimensions();
  return { root, registerCustomWall, syncCustomWalls, updateWall, setWallSurface, rebuildWall: id => rebuild(walls.get(id)), addOpening, updateOpening, removeOpening, getWalls, getOpenings, getWallGroup: id => walls.get(id)?.group || null, setWallProperties: (id, values) => { const wall = walls.get(id); if (!wall) return null; if (values.name) wall.name = String(values.name).slice(0, 80); if (typeof values.locked === 'boolean') wall.locked = values.locked; if (typeof values.visible === 'boolean') wall.manualVisible = values.visible; if (wall.shell) shellOverrides.set(id, { ...shellOverrides.get(id), ...wall.params, name: wall.name, locked: wall.locked, visible: wall.manualVisible !== false }); updateVisibility(); return wallDescriptor(wall); }, setCutaway, setCeiling, setPlanMode, setShellVisible, updateDimensions, updateVisibility, snapPoint, isBlocked, serialize, validate, restore, dispose, getState: () => ({ cutaway, ceiling, planMode }) };
}
