/** Studio Mint's editable concept library. Dimensions are metres; allowances are planning estimates in INR. */
export const FURNITURE_CATALOG = [
  { id: 'mint-sofa', type: 'sofa', name: 'Forma three-seat sofa', category: 'Seating', description: 'Deep, rounded seating with generous linen cushions.', width: 2.78, depth: 1.03, height: 1.06, allowance: 78000, icon: 'sofa', swatch: '#d8c9ae' },
  { id: 'mint-chair', type: 'chair', name: 'Arc lounge chair', category: 'Seating', description: 'An oak frame, a relaxed angle, and a soft upholstered seat.', width: 0.86, depth: 1.07, height: 1.03, allowance: 24500, icon: 'chair', swatch: '#9e7959' },
  { id: 'mint-table', type: 'table', name: 'Pebble coffee table', category: 'Tables', description: 'An organic oak centrepiece with a grounded silhouette.', width: 1.25, depth: 0.65, height: 0.48, allowance: 22000, icon: 'table', swatch: '#b08a5f' },
  { id: 'mint-plant', type: 'plant', name: 'Ficus in a stone planter', category: 'Decor', description: 'A sculptural touch of green with a warm ceramic pot.', width: 0.85, depth: 0.85, height: 1.92, allowance: 6500, icon: 'plant', swatch: '#738368' },
  { id: 'mint-bed', type: 'bed', name: 'Linen platform bed', category: 'Bedroom', description: 'A low timber platform, upholstered headboard, and layered linen.', width: 2.02, depth: 2.2, height: 1.03, allowance: 68000, icon: 'bed', swatch: '#c6b69a' },
  { id: 'mint-dining-table', type: 'diningTable', name: 'Gather dining table', category: 'Tables', description: 'A solid timber table designed around long conversations.', width: 1.95, depth: 0.94, height: 0.76, allowance: 42000, icon: 'table', swatch: '#9b7956' },
  { id: 'mint-dining-chair', type: 'diningChair', name: 'Woven dining chair', category: 'Seating', description: 'An oak dining chair with a soft, considered seat.', width: 0.47, depth: 0.5, height: 0.87, allowance: 11500, icon: 'chair', swatch: '#b49a74' },
  { id: 'mint-desk', type: 'desk', name: 'Atelier writing desk', category: 'Workspace', description: 'An uncluttered surface for a focused corner of the home.', width: 1.55, depth: 0.72, height: 0.76, allowance: 28500, icon: 'desk', swatch: '#b6956b' },
  { id: 'mint-shelf', type: 'shelf', name: 'Column open shelving', category: 'Storage', description: 'Open oak shelves for books, ceramics, and personal objects.', width: 1.382, depth: 0.392, height: 2, allowance: 32000, icon: 'shelf', swatch: '#b99468' },
  { id: 'mint-lamp', type: 'lamp', name: 'Paper floor light', category: 'Lighting', description: 'A softly diffused shade on a slender sculptural stand.', width: 0.56, depth: 0.56, height: 1.705, allowance: 9500, icon: 'lamp', swatch: '#e3d8be' },
  { id: 'mint-rug', type: 'rug', name: 'Quiet woven rug', category: 'Decor', description: 'A tactile foundation in a grounded, natural shade.', width: 3.45, depth: 2.35, height: 0.03, allowance: 18000, icon: 'rug', swatch: '#d9d1bf' },
  { id: 'mint-stool', type: 'stool', name: 'Solid oak side stool', category: 'Seating', description: 'An everyday companion that works as a seat or a side table.', width: 0.43, depth: 0.43, height: 0.463, allowance: 6500, icon: 'stool', swatch: '#b58e60' },
  { id: 'mint-cabinet', type: 'cabinet', name: 'Linear sideboard', category: 'Storage', description: 'Warm timber storage with a clean, uninterrupted profile.', width: 1.84, depth: 0.47, height: 0.85, allowance: 38000, icon: 'cabinet', swatch: '#9d7950' },
  { id: 'mint-bench', type: 'bench', name: 'Everyday oak bench', category: 'Seating', description: 'A simple timber seat for an entryway, dining table, or end of a bed.', width: 1.45, depth: 0.43, height: 0.53, allowance: 15500, icon: 'stool', swatch: '#b3936c' },
];

export const MATERIAL_LIBRARY = [
  { id: 'oak', name: 'Natural oak', description: 'Warm, quiet grain · matte timber', color: '#bd9b70', roughness: .66, category: 'Timber', css: 'repeating-linear-gradient(92deg,#bd9b70 0px,#c6a77e 2px,#ad895d 3px,#c8aa81 5px,#bd9b70 9px)' },
  { id: 'walnut', name: 'Smoked walnut', description: 'Rich grain · satin timber', color: '#735237', roughness: .5, category: 'Timber', css: 'repeating-linear-gradient(91deg,#735237 0px,#876246 2px,#67482f 4px,#8c694c 6px,#735237 11px)' },
  { id: 'terrazzo', name: 'Warm terrazzo', description: 'Mineral aggregate · honed stone', color: '#d8cfbd', roughness: .64, category: 'Stone', css: 'radial-gradient(ellipse at 20% 30%,#8c7f6b 0 2px,transparent 3px),radial-gradient(ellipse at 70% 70%,#f4efe4 0 3px,transparent 4px),radial-gradient(ellipse at 60% 20%,#bba88a 0 2px,transparent 3px),#d8cfbd' },
  { id: 'marble', name: 'Calacatta cream', description: 'Soft veining · polished stone', color: '#eee9de', roughness: .22, category: 'Stone', css: 'repeating-linear-gradient(139deg,#eeebe3 0px,#f1eee8 18px,#b9b4aa 19px,#eeeae2 20px,#f5f2ec 55px)' },
  { id: 'concrete', name: 'Soft concrete', description: 'Fine mineral texture · matte', color: '#a8aaa2', roughness: .92, category: 'Mineral', css: 'radial-gradient(ellipse at 30% 20%,#c2c3b9aa,transparent 60%),repeating-linear-gradient(30deg,#a7aaa1 0px,#adb0a7 2px,#a8aba2 3px)' },
  { id: 'linen', name: 'Oatmeal linen', description: 'Natural woven texture · soft', color: '#ded4bf', roughness: .98, category: 'Textile', css: 'repeating-linear-gradient(0deg,transparent 0 2px,#b9ac9133 2px 3px),repeating-linear-gradient(90deg,#e2d7c1 0 2px,#ccbea3 2px 3px)' },
  { id: 'boucle', name: 'Ivory bouclé', description: 'Tactile looped upholstery · soft', color: '#eee8d9', roughness: 1, category: 'Textile', css: 'radial-gradient(circle at 30% 40%,#d4cab4 1px,transparent 2px),radial-gradient(circle at 70% 70%,#fffdf5 1px,transparent 3px),#e8e2d2' },
  { id: 'plaster', name: 'Limewash ivory', description: 'Clouded, hand-worked texture · matte', color: '#e8e3d5', roughness: .96, category: 'Mineral', css: 'radial-gradient(ellipse at 25% 20%,#f4efe4 0%,transparent 60%),radial-gradient(ellipse at 75% 80%,#d2c8b7 0%,transparent 65%),#e5dfd1' },
  { id: 'sage', name: 'Botanical sage', description: 'Muted mineral green · eggshell', color: '#899780', roughness: .84, category: 'Paint', css: 'linear-gradient(135deg,#a5af97,#87977c 55%,#76876d)' },
];

export const ROOM_TEMPLATES = [
  { id: 'living', name: 'The slow living room', shortName: 'Living room', description: 'Lounge, gather, and make yourself at home.', width: 8.4, depth: 6.5, height: 3.3, palette: 'sand', image: '/images/residence.jpg' },
  { id: 'bedroom', name: 'A quieter bedroom', shortName: 'Bedroom', description: 'A considered retreat with room to breathe.', width: 6, depth: 5.5, height: 3, palette: 'sand', image: '/images/bedroom-template.jpg' },
  { id: 'dining', name: 'Room to gather', shortName: 'Dining room', description: 'An open invitation to stay a little longer.', width: 7, depth: 5.5, height: 3.3, palette: 'clay', image: '/images/detail.jpg' },
  { id: 'office', name: 'The home atelier', shortName: 'Workspace', description: 'A focused corner for your next good idea.', width: 6, depth: 5, height: 3, palette: 'sage', image: '/images/office-template.jpg' },
  { id: 'empty', name: 'A fresh canvas', shortName: 'Empty room', description: 'Start from the architecture and build your own story.', width: 8.4, depth: 6.5, height: 3.3, palette: 'sand', image: '/images/residence.jpg' },
];

export const formatCurrency = value => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(value);

/** An explicit planning allowance, never a supplier quote or construction estimate. */
export function getInventory(objects = []) {
  const groups = new Map();
  for (const object of objects) {
    if (object.type === 'model') continue;
    const item = FURNITURE_CATALOG.find(entry => entry.type === object.type);
    if (!item) continue;
    const dimensions = Object.fromEntries(['width', 'depth', 'height'].map(key => [key, Number.isFinite(object[key]) && object[key] > 0 ? Math.round(object[key] * 1000) / 1000 : item[key]]));
    const groupKey = `${item.type}-${dimensions.width}-${dimensions.depth}-${dimensions.height}`;
    const entry = groups.get(groupKey) || { ...item, ...dimensions, quantity: 0, subtotal: 0 };
    entry.quantity += 1;
    entry.subtotal = entry.quantity * item.allowance;
    groups.set(groupKey, entry);
  }
  return [...groups.values()];
}

export function downloadInventory(objects, name = 'Studio Mint') {
  const rows = [['Studio Mint concept furniture schedule'], ['Project', name], ['Currency', 'INR'], ['Note', 'Indicative furniture planning allowances only; excludes construction, installation, delivery and taxes. Not a quotation.'], [], ['Item', 'Category', 'Quantity', 'Width (m)', 'Depth (m)', 'Height (m)', 'Allowance per item (INR)', 'Subtotal (INR)']];
  const inventory = getInventory(objects);
  inventory.forEach(item => rows.push([item.name, item.category, item.quantity, item.width, item.depth, item.height, item.allowance, item.subtotal]));
  rows.push([], ['Total planning allowance', '', '', '', '', '', '', inventory.reduce((sum, item) => sum + item.subtotal, 0)]);
  const csv = '\uFEFF' + rows.map(row => row.map(value => {
    let text = String(value ?? '');
    if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  }).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
  const link = document.createElement('a');
  link.href = url; link.download = `${name.replace(/[^a-z0-9_-]+/gi, '-').toLowerCase() || 'studio-mint'}-furniture.csv`; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
