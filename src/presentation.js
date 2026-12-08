import { MATERIAL_LIBRARY, getInventory, formatCurrency } from './catalog.js';

const PALETTES = {
  sand: { name: 'Warm minimal', finishes: ['plaster', 'oak', 'linen', 'boucle'] },
  sage: { name: 'Soft sage', finishes: ['sage', 'oak', 'linen', 'concrete'] },
  clay: { name: 'Earth & clay', finishes: ['plaster', 'walnut', 'terrazzo', 'linen'] },
  mono: { name: 'Quiet contrast', finishes: ['concrete', 'walnut', 'marble', 'boucle'] },
};

function roundedRect(ctx, x, y, width, height, radius, fill) {
  ctx.beginPath(); ctx.roundRect(x, y, width, height, radius); ctx.fillStyle = fill; ctx.fill();
}

function label(ctx, text, x, y, color = '#78816e', size = 15) {
  ctx.fillStyle = color; ctx.font = `500 ${size}px "DM Sans", Arial, sans-serif`;
  ctx.letterSpacing = '2px'; ctx.fillText(String(text).toUpperCase(), x, y); ctx.letterSpacing = '0px';
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines = 3) {
  const words = String(text).split(/\s+/);
  let line = '', lineCount = 0;
  for (let i = 0; i < words.length; i++) {
    const candidate = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(candidate).width > maxWidth && line) {
      lineCount += 1;
      if (lineCount === maxLines) { ctx.fillText(`${line}…`, x, y); return y + lineHeight; }
      ctx.fillText(line, x, y); y += lineHeight; line = words[i];
    } else line = candidate;
  }
  if (line) ctx.fillText(line, x, y);
  return y + lineHeight;
}

function drawSwatch(ctx, material, x, y, size) {
  const random = seed => { const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453; return value - Math.floor(value); };
  ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, size, size, 9); ctx.clip();
  ctx.fillStyle = material.color; ctx.fillRect(x, y, size, size);
  if (material.id === 'oak' || material.id === 'walnut') {
    for (let i = 0; i < size; i += 3) {
      ctx.strokeStyle = `rgba(50,31,17,${.03 + random(i) * .13})`; ctx.lineWidth = .7 + random(i + 3) * 2;
      ctx.beginPath(); ctx.moveTo(x + i, y); ctx.bezierCurveTo(x + i + 7, y + size / 3, x + i - 7, y + size * .7, x + i + 2, y + size); ctx.stroke();
    }
  } else if (material.category === 'Textile') {
    ctx.strokeStyle = '#79694b25'; ctx.lineWidth = .7;
    for (let i = 0; i < size; i += 4) { ctx.beginPath(); ctx.moveTo(x + i, y); ctx.lineTo(x + i, y + size); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x, y + i); ctx.lineTo(x + size, y + i); ctx.stroke(); }
  } else if (material.id === 'terrazzo') {
    const tones = ['#a19683', '#eee7d6', '#bcaa8f', '#847866'];
    for (let i = 0; i < 80; i++) { ctx.fillStyle = tones[i % tones.length]; ctx.beginPath(); ctx.ellipse(x + random(i) * size, y + random(i + 91) * size, 1 + random(i + 30) * 4, 1 + random(i + 10) * 3, random(i) * Math.PI, 0, Math.PI * 2); ctx.fill(); }
  } else if (material.id === 'marble') {
    ctx.strokeStyle = '#8e8b803b'; ctx.lineWidth = 1;
    for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.moveTo(x + i * 35, y); ctx.bezierCurveTo(x + i * 33 - 15, y + 30, x + i * 30 + 30, y + 80, x + i * 25 - 25, y + size); ctx.stroke(); }
  }
  ctx.restore();
}

/** A self-contained presentation image that clients can keep without a Studio Mint account. */
export async function createPresentation({ name = 'Untitled space', image, objects = [], room = {}, palette = 'sand', environment = 'day', materials = [] } = {}) {
  if (typeof image !== 'string' || !image.startsWith('data:image/')) throw new Error('Create a room view before exporting a presentation.');
  if (document.fonts?.ready) await document.fonts.ready;
  const rendered = new Image();
  const loaded = new Promise((resolve, reject) => { rendered.onload = resolve; rendered.onerror = () => reject(new Error('The room view could not be prepared for your board.')); });
  rendered.src = image; await loaded;
  const canvas = document.createElement('canvas'); canvas.width = 2400; canvas.height = 1700;
  const ctx = canvas.getContext('2d');
  const paletteData = PALETTES[palette] || PALETTES.sand;
  const explicitMaterials = Array.isArray(materials) ? materials.map(item => typeof item === 'string' ? item : item.id || item.finish) : Object.values(materials || {}).map(item => typeof item === 'string' ? item : item?.finish);
  const materialIds = explicitMaterials.filter(Boolean).length ? [...explicitMaterials.filter(Boolean), ...paletteData.finishes] : paletteData.finishes;
  const finishes = [...new Set(materialIds)].map(id => MATERIAL_LIBRARY.find(item => item.id === id)).filter(Boolean).slice(0, 4);
  if (!finishes.length) finishes.push(...MATERIAL_LIBRARY.filter(item => paletteData.finishes.includes(item.id)));
  ctx.fillStyle = '#f7f8f2'; ctx.fillRect(0, 0, 2400, 1700);
  // Architectural wordmark, title, and generous whitespace give the board a useful print hierarchy.
  ctx.strokeStyle = '#294c38'; ctx.lineWidth = 2.5;
  for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(82, 78 + i * 9); ctx.lineTo(108, 63 + i * 9); ctx.lineTo(134, 78 + i * 9); ctx.lineTo(108, 93 + i * 9); ctx.closePath(); ctx.stroke(); }
  ctx.fillStyle = '#294c38'; ctx.font = '650 38px "Manrope", Arial, sans-serif'; ctx.fillText('studio mint.', 153, 99);
  label(ctx, 'A considered space, by you', 80, 166, '#819071', 13);
  label(ctx, 'DESIGN STUDY / 01', 2062, 93, '#819071', 14);
  ctx.strokeStyle = '#dce2d2'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(80, 195); ctx.lineTo(2320, 195); ctx.stroke();
  ctx.fillStyle = '#284630';
  let titleSize = 61;
  do { ctx.font = `500 ${titleSize}px "Manrope", Arial, sans-serif`; titleSize -= 1; } while (ctx.measureText(String(name)).width > 2120 && titleSize > 31);
  wrapText(ctx, name, 80, 289, 2120, 70, 1);
  label(ctx, `${paletteData.name} · ${environment === 'golden' ? 'Golden hour' : environment === 'night' ? 'Evening light' : 'Natural daylight'}`, 82, 350, '#849176', 14);
  // Scene image contains actual design geometry and finishes, never a stock substitute.
  const frame = { x: 80, y: 400, width: 1610, height: 1030 };
  roundedRect(ctx, frame.x, frame.y, frame.width, frame.height, 16, '#e9e7dd');
  const scale = Math.min(frame.width / rendered.naturalWidth, frame.height / rendered.naturalHeight);
  ctx.save(); ctx.beginPath(); ctx.roundRect(frame.x, frame.y, frame.width, frame.height, 16); ctx.clip();
  ctx.drawImage(rendered, frame.x + (frame.width - rendered.naturalWidth * scale) / 2, frame.y + (frame.height - rendered.naturalHeight * scale) / 2, rendered.naturalWidth * scale, rendered.naturalHeight * scale); ctx.restore();
  label(ctx, 'YOUR SPACE, AT A GLANCE', 1750, 426, '#738365', 13);
  const width = Number(room.width) || 8.4, depth = Number(room.depth) || 6.5, height = Number(room.height) || 3.3;
  const specs = [['ROOM DIMENSIONS', `${width.toFixed(1)} × ${depth.toFixed(1)} m`], ['CEILING HEIGHT', `${height.toFixed(1)} m`], ['FLOOR AREA', `${(width * depth).toFixed(1)} m²`], ['OBJECTS IN YOUR SPACE', `${objects.length}`]];
  specs.forEach(([key, value], i) => {
    const y = 484 + i * 95;
    label(ctx, key, 1750, y, '#919a84', 11);
    ctx.fillStyle = '#294731'; ctx.font = '400 29px "Manrope", Arial, sans-serif'; ctx.fillText(value, 1750, y + 38);
  });
  ctx.strokeStyle = '#dce2d2'; ctx.beginPath(); ctx.moveTo(1750, 878); ctx.lineTo(2320, 878); ctx.stroke();
  label(ctx, 'MATERIAL STORY', 1750, 926, '#738365', 13);
  finishes.forEach((material, i) => {
    const column = i % 2, row = Math.floor(i / 2), x = 1750 + column * 290, y = 956 + row * 190;
    drawSwatch(ctx, material, x, y, 135);
    ctx.fillStyle = '#4d6142'; ctx.font = '400 18px "DM Sans", Arial, sans-serif'; ctx.fillText(material.name, x, y + 161);
  });
  label(ctx, 'MATERIAL MOOD · INDICATIVE PALETTE', 1750, 1388, '#9aa38e', 10);
  const inventory = getInventory(objects), total = inventory.reduce((sum, item) => sum + item.subtotal, 0);
  label(ctx, 'FURNITURE DIRECTION', 82, 1480, '#7a896b', 12);
  ctx.fillStyle = '#65745a'; ctx.font = '400 18px "DM Sans", Arial, sans-serif';
  const summary = inventory.length ? inventory.slice(0, 5).map(item => `${item.quantity} × ${item.name}`).join('   /   ') : 'An open canvas, ready for your ideas.';
  wrapText(ctx, summary, 82, 1517, 1520, 29, 2);
  label(ctx, 'FURNITURE PLANNING ALLOWANCE', 1750, 1480, '#7a896b', 11);
  ctx.fillStyle = '#294731'; ctx.font = '400 32px "Manrope", Arial, sans-serif'; ctx.fillText(formatCurrency(total), 1750, 1528);
  ctx.fillStyle = '#8a947f'; ctx.font = '400 12px "DM Sans", Arial, sans-serif'; ctx.fillText('Indicative only. Not a quotation.', 1750, 1553);
  ctx.strokeStyle = '#dce2d2'; ctx.beginPath(); ctx.moveTo(80, 1593); ctx.lineTo(2320, 1593); ctx.stroke();
  label(ctx, 'CONCEPT PRESENTATION · VERIFY ALL DIMENSIONS ON SITE', 82, 1639, '#8b967e', 10);
  const date = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });
  ctx.textAlign = 'right'; label(ctx, date, 2320, 1639, '#8b967e', 10); ctx.textAlign = 'left';
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('The presentation could not be exported.')), 'image/png'));
}

export async function downloadPresentation(options) {
  const blob = await createPresentation(options);
  const filename = `${String(options?.name || 'studio-mint').replace(/[^a-z0-9_-]+/gi, '-').toLowerCase()}-presentation.png`;
  const url = URL.createObjectURL(blob), link = document.createElement('a');
  link.href = url; link.download = filename; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return { filename, bytes: blob.size };
}
