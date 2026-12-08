import { assetUrl } from './assets.js';

/**
 * Studio Mint's interior library. Dimensions are metres (width across the front, depth front-to-back).
 * kind 'detailed' uses the sculpted furniture models; 'parametric' pieces are built to their exact size.
 * mount: floor | wall (back against a wall, optionally lifted) | ceiling.
 */
const d = (type, name, category, description, width, depth, height, extra = {}) => ({ id: `mint-${type}`, type, name, category, description, width, depth, height, kind: 'detailed', mount: 'floor', ...extra });
const p = (type, name, category, description, width, depth, height, extra = {}) => ({ id: `mint-${type}`, type, name, category, description, width, depth, height, kind: 'parametric', mount: 'floor', ...extra });

const HANDLE = { key: 'handle', label: 'Handles', type: 'select', default: 'bar', options: [['bar', 'Bar'], ['groove', 'Handleless'], ['knob', 'Knob']] };

export const FURNITURE_CATALOG = [
  // Living
  d('sofa', 'Forma three-seat sofa', 'Living', 'Deep, rounded seating with generous linen cushions.', 2.78, 1.03, 1.06, { against: true, finishes: ['fabric', 'wood'] }),
  p('sectional', 'Low L-shaped sectional', 'Living', 'A generous corner sofa with a chaise for slow evenings.', 2.9, 1.9, .82, { against: true, finishes: ['fabric', 'wood'], params: [{ key: 'chaise', label: 'Chaise side', type: 'select', default: 'right', options: [['left', 'Left'], ['right', 'Right']] }] }),
  d('chair', 'Arc lounge chair', 'Living', 'An oak frame, a relaxed angle, and a soft upholstered seat.', .86, 1.07, 1.03, { finishes: ['fabric', 'wood'] }),
  d('table', 'Pebble coffee table', 'Living', 'An organic oak centrepiece with a grounded silhouette.', 1.25, .65, .48, { finishes: ['wood'] }),
  p('sideTable', 'Round side table', 'Living', 'A pedestal side table for a lamp, a book and a cup of tea.', .5, .5, .55, { finishes: ['wood'] }),
  p('tvUnit', 'Floating media console', 'Living', 'A low wall-hung console with an optional fluted backdrop.', 1.8, .42, .45, { against: true, finishes: ['front', 'wood'], params: [{ key: 'panel', label: 'Fluted backdrop', type: 'toggle', default: true }, HANDLE] }),
  p('tv', 'Wall-mounted television', 'Living', 'A slim 65" screen, mounted at a comfortable viewing height.', 1.45, .05, .84, { mount: 'wall', against: true, elevation: 1 }),
  p('console', 'Slim hall console', 'Living', 'A narrow table for keys, flowers and a mirror above.', 1.2, .35, .78, { against: true, finishes: ['wood'] }),
  d('stool', 'Solid oak side stool', 'Living', 'An everyday companion that works as a seat or a side table.', .43, .43, .463, { finishes: ['wood'] }),
  d('bench', 'Everyday oak bench', 'Living', 'A simple timber seat for an entryway, dining table, or end of a bed.', 1.45, .43, .53, { finishes: ['fabric', 'wood'] }),
  // Kitchen
  p('kitchenBase', 'Kitchen base run', 'Kitchen', 'Base cabinets with worktop, drawers, sink and hob — sized in 60 cm modules.', 2.4, .6, .9, { against: true, finishes: ['front', 'top', 'metal'], params: [{ key: 'sink', label: 'Sink', type: 'toggle', default: true }, { key: 'hob', label: 'Hob', type: 'toggle', default: true }, { key: 'fronts', label: 'Fronts', type: 'select', default: 'mix', options: [['mix', 'Drawers & doors'], ['doors', 'Doors'], ['drawers', 'Drawers']] }, HANDLE] }),
  p('kitchenWall', 'Kitchen wall cabinets', 'Kitchen', 'Upper cabinets with under-cabinet lighting.', 2.4, .35, .7, { mount: 'wall', against: true, elevation: 1.45, finishes: ['front', 'metal'], params: [{ key: 'glass', label: 'Glass doors', type: 'toggle', default: false }, HANDLE] }),
  p('kitchenTall', 'Tall oven & pantry unit', 'Kitchen', 'Full-height storage with a built-in oven.', .6, .6, 2.2, { against: true, finishes: ['front', 'metal'], params: [{ key: 'oven', label: 'Built-in oven', type: 'toggle', default: true }, HANDLE] }),
  p('island', 'Kitchen island', 'Kitchen', 'A worktop island with storage and a breakfast overhang.', 1.8, .95, .9, { finishes: ['front', 'top', 'metal'], params: [{ key: 'seating', label: 'Breakfast overhang', type: 'toggle', default: true }, HANDLE] }),
  p('fridge', 'Refrigerator', 'Kitchen', 'A freestanding fridge-freezer.', .75, .72, 1.85, { against: true, finishes: ['appliance'], params: [{ key: 'doors', label: 'Doors', type: 'select', default: 'french', options: [['french', 'French doors'], ['single', 'Single door']] }] }),
  p('hood', 'Chimney hood', 'Kitchen', 'A slim extractor above the hob.', .9, .5, .95, { mount: 'wall', against: true, elevation: 1.55, finishes: ['metal'] }),
  // Dining
  d('diningTable', 'Gather dining table', 'Dining', 'A solid timber table designed around long conversations.', 1.95, .94, .76, { finishes: ['wood'] }),
  d('diningChair', 'Woven dining chair', 'Dining', 'An oak dining chair with a soft, considered seat.', .47, .5, .87, { finishes: ['fabric', 'wood'] }),
  p('crockery', 'Crockery unit', 'Dining', 'Closed storage below, glass-fronted display above.', 1.2, .45, 2, { against: true, finishes: ['front', 'metal'], params: [HANDLE] }),
  d('cabinet', 'Linear sideboard', 'Dining', 'Warm timber storage with a clean, uninterrupted profile.', 1.84, .47, .85, { against: true, finishes: ['wood'] }),
  // Bedroom
  d('bed', 'Linen platform bed', 'Bedroom', 'A low timber platform, upholstered headboard, and layered linen.', 2.02, 2.2, 1.03, { against: true, finishes: ['fabric', 'wood'] }),
  p('nightstand', 'Bedside table', 'Bedroom', 'Two soft-close drawers on slim legs.', .5, .4, .52, { finishes: ['front', 'wood'], params: [HANDLE] }),
  p('wardrobe', 'Fitted wardrobe', 'Bedroom', 'Full-height wardrobe with hanging, shelves and an optional loft.', 2, .6, 2.4, { against: true, finishes: ['front', 'metal'], params: [{ key: 'style', label: 'Doors', type: 'select', default: 'hinged', options: [['hinged', 'Hinged'], ['sliding', 'Sliding']] }, { key: 'loft', label: 'Loft storage', type: 'toggle', default: true }, { key: 'mirror', label: 'Mirror door', type: 'toggle', default: false }, { key: 'open', label: 'Show inside', type: 'toggle', default: false }, HANDLE] }),
  p('dresser', 'Dresser with mirror', 'Bedroom', 'Six drawers and a mirror for getting ready.', 1.2, .45, .8, { against: true, finishes: ['front', 'metal'], params: [{ key: 'mirror', label: 'Mirror', type: 'toggle', default: true }, HANDLE] }),
  d('desk', 'Atelier writing desk', 'Bedroom', 'An uncluttered surface for a focused corner of the home.', 1.55, .72, .76, { against: true, finishes: ['wood'] }),
  // Storage
  d('shelf', 'Column open shelving', 'Storage', 'Open oak shelves for books, ceramics, and personal objects.', 1.382, .392, 2, { against: true, finishes: ['wood'] }),
  p('bookcase', 'Library bookcase', 'Storage', 'Adjustable shelves, filled with books.', 1, .35, 2.1, { against: true, finishes: ['front'], params: [{ key: 'shelves', label: 'Shelves', type: 'number', default: 5, min: 2, max: 9, step: 1 }] }),
  p('shoeRack', 'Shoe cabinet', 'Storage', 'Tilt-out shoe storage for the entrance.', 1, .35, 1, { against: true, finishes: ['front', 'metal'], params: [HANDLE] }),
  p('prayer', 'Prayer unit', 'Storage', 'A calm arched niche with a backlit panel and drawers below.', .9, .45, 1.8, { against: true, finishes: ['front', 'wood'] }),
  // Bath
  p('vanity', 'Floating vanity', 'Bath', 'A wall-hung vanity with a countertop basin and mixer.', .9, .5, .85, { against: true, finishes: ['front', 'top', 'metal'], params: [HANDLE] }),
  p('wc', 'Wall-hung WC', 'Bath', 'A compact toilet with a concealed cistern and flush plate.', .4, .62, .8, { against: true, finishes: ['metal'] }),
  p('shower', 'Walk-in shower', 'Bath', 'Glass enclosure, low tray, rain head and hand shower.', .9, .9, 2.1, { against: true, finishes: ['metal'] }),
  p('bathtub', 'Built-in bathtub', 'Bath', 'A deep soaking tub with a tiled apron.', 1.7, .75, .58, { against: true, finishes: ['metal'] }),
  p('mirror', 'Mirror', 'Bath', 'A wall mirror — rectangular, round or arched.', .7, .03, .9, { mount: 'wall', against: true, elevation: 1.15, finishes: ['metal'], params: [{ key: 'shape', label: 'Shape', type: 'select', default: 'arch', options: [['rect', 'Rectangle'], ['round', 'Round'], ['arch', 'Arch']] }] }),
  // Lighting
  d('lamp', 'Paper floor light', 'Lighting', 'A softly diffused shade on a slender sculptural stand.', .56, .56, 1.705, { light: .86 }),
  p('pendant', 'Pendant light', 'Lighting', 'A ceiling pendant — lantern, dome or globe.', .45, .45, .7, { mount: 'ceiling', light: .1, finishes: ['metal'], params: [{ key: 'style', label: 'Shade', type: 'select', default: 'lantern', options: [['lantern', 'Paper lantern'], ['dome', 'Metal dome'], ['globe', 'Opal globe']] }] }),
  p('sconce', 'Wall light', 'Lighting', 'A soft wall light for reading and evening glow.', .18, .16, .28, { mount: 'wall', against: true, elevation: 1.65, light: .6, finishes: ['metal'] }),
  p('tableLamp', 'Table lamp', 'Lighting', 'A ceramic table lamp with a linen shade.', .32, .32, .52, { light: .8, finishes: ['metal'] }),
  p('ceilingFan', 'Ceiling fan', 'Lighting', 'A quiet three-blade fan in timber and matt metal.', 1.3, 1.3, .38, { mount: 'ceiling', finishes: ['wood', 'metal'] }),
  // Decor
  d('rug', 'Quiet woven rug', 'Decor', 'A tactile foundation in a grounded, natural shade.', 3.45, 2.35, .03, {}),
  d('plant', 'Ficus in a stone planter', 'Decor', 'A sculptural touch of green with a warm ceramic pot.', .85, .85, 1.92, {}),
  p('curtains', 'Curtains', 'Decor', 'Pleated curtains on a slim rod — sheer, linen or blackout.', 2.6, .14, 2.7, { mount: 'wall', against: true, elevation: 0, finishes: ['fabric', 'metal'], params: [{ key: 'weight', label: 'Fabric', type: 'select', default: 'sheer', options: [['sheer', 'Sheer'], ['linen', 'Linen'], ['blackout', 'Blackout']] }, { key: 'open', label: 'Open', type: 'number', default: .6, min: 0, max: 1, step: .05 }] }),
  p('art', 'Framed artwork', 'Decor', 'A framed print in the studio’s palette.', .9, .04, 1.2, { mount: 'wall', against: true, elevation: 1.2, params: [{ key: 'print', label: 'Print', type: 'select', default: 'sun', options: [['sun', 'Sun & field'], ['arches', 'Arches'], ['lines', 'Lines'], ['botanic', 'Botanic']] }] }),
  p('partition', 'Fluted screen', 'Decor', 'A freestanding timber screen that divides without closing.', 1.2, .06, 2.3, { finishes: ['wood'] }),
  // Utilities
  p('ac', 'Split air conditioner', 'Utilities', 'An indoor wall unit placed high on the wall.', .95, .24, .3, { mount: 'wall', against: true, elevation: 2.25 }),
  p('washer', 'Washing machine', 'Utilities', 'A front-loading washer.', .6, .6, .85, { against: true }),
  // Architecture
  p('stairs', 'Straight staircase', 'Architecture', 'Timber treads on steel stringers with a glass balustrade.', 1, 3.4, 3, { against: true, finishes: ['wood', 'metal'], params: [{ key: 'railing', label: 'Balustrade', type: 'toggle', default: true }] }),
  p('column', 'Column', 'Architecture', 'A structural column — square or round.', .3, .3, 3, { params: [{ key: 'shape', label: 'Shape', type: 'select', default: 'square', options: [['square', 'Square'], ['round', 'Round']] }] }),
  p('beam', 'Ceiling beam', 'Architecture', 'A dropped beam or a timber feature beam.', 3, .23, .4, { mount: 'ceiling', finishes: ['wood'], params: [{ key: 'timber', label: 'Exposed timber', type: 'toggle', default: false }] }),
];

export const CATEGORIES = [...new Set(FURNITURE_CATALOG.map(item => item.category))];
export const CATALOG_INDEX = Object.fromEntries(FURNITURE_CATALOG.map(item => [item.type, item]));

export function defaultParams(type) {
  return Object.fromEntries((CATALOG_INDEX[type]?.params || []).map(param => [param.key, param.default]));
}

export const ROOM_TEMPLATES = [
  { id: 'apartment', name: 'A two-bedroom home', shortName: 'Two-bedroom home', description: 'Living, kitchen, two bedrooms and a bath — furnished end to end.', width: 11, depth: 8, height: 3, image: '/images/residence.jpg' },
  { id: 'living', name: 'The slow living room', shortName: 'Living room', description: 'Lounge, gather, and make yourself at home.', width: 8.4, depth: 6.5, height: 3.3, image: '/images/residence.jpg' },
  { id: 'kitchen', name: 'A kitchen to gather in', shortName: 'Kitchen', description: 'A worktop run, island and dining corner.', width: 5.6, depth: 4.6, height: 3, image: '/images/kitchen.jpg' },
  { id: 'bedroom', name: 'A quieter bedroom', shortName: 'Bedroom', description: 'A considered retreat with room to breathe.', width: 6, depth: 5.5, height: 3, image: '/images/bedroom-template.jpg' },
  { id: 'bath', name: 'A calm bathroom', shortName: 'Bathroom', description: 'Vanity, shower, tub and warm light.', width: 3.2, depth: 2.8, height: 2.8, image: '/images/bedroom.jpg' },
  { id: 'dining', name: 'Room to gather', shortName: 'Dining room', description: 'An open invitation to stay a little longer.', width: 7, depth: 5.5, height: 3.3, image: '/images/detail.jpg' },
  { id: 'office', name: 'The home atelier', shortName: 'Workspace', description: 'A focused corner for your next good idea.', width: 6, depth: 5, height: 3, image: '/images/office-template.jpg' },
  { id: 'empty', name: 'A fresh canvas', shortName: 'Empty room', description: 'Start from the architecture — or import your own plan.', width: 8.4, depth: 6.5, height: 3.3, image: '/images/hero.jpg' },
].map(template => ({ ...template, image: assetUrl(template.image) }));

/** Quantities and sizes of the pieces in a design (no prices). */
export function getSchedule(items = []) {
  const groups = new Map();
  for (const item of items) {
    const entry = CATALOG_INDEX[item.type];
    if (!entry) continue;
    const size = ['width', 'depth', 'height'].map(key => Math.round((item.size?.[key] ?? entry[key]) * 100) / 100);
    const groupKey = `${item.type}|${size.join('x')}`;
    const row = groups.get(groupKey) || { type: item.type, name: entry.name, category: entry.category, width: size[0], depth: size[1], height: size[2], quantity: 0, rooms: new Set() };
    row.quantity += 1;
    if (item.room) row.rooms.add(item.room);
    groups.set(groupKey, row);
  }
  return [...groups.values()].sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
}

export function downloadSchedule(items, name = 'Studio Mint') {
  const rows = [['Studio Mint furniture & fittings schedule'], ['Project', name], [], ['Item', 'Category', 'Quantity', 'Width (m)', 'Depth (m)', 'Height (m)', 'Rooms']];
  getSchedule(items).forEach(row => rows.push([row.name, row.category, row.quantity, row.width, row.depth, row.height, [...row.rooms].join(' · ')]));
  const csv = '\uFEFF' + rows.map(row => row.map(value => {
    let text = String(value ?? '');
    if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  }).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
  const link = document.createElement('a');
  link.href = url; link.download = `${name.replace(/[^a-z0-9_-]+/gi, '-').toLowerCase() || 'studio-mint'}-schedule.csv`; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
