// Bring existing drawings into the studio: plan images/PDFs as a scaled underlay, DXF linework as walls.
import { STATIC_HOST } from '../lib/hosting.js';

const MAX_BYTES = 25 * 1024 * 1024;

function readDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('This file could not be read.'));
    reader.readAsDataURL(blob);
  });
}
function imageSize(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve({ width: image.naturalWidth, height: image.naturalHeight, image });
    image.onerror = () => reject(new Error('This image could not be opened.'));
    image.src = src;
  });
}

/** Downscale very large scans so projects stay portable. */
async function normalise(src, maxSide = 2800) {
  const { width, height, image } = await imageSize(src);
  const scale = Math.min(1, maxSide / Math.max(width, height));
  if (scale === 1 && src.startsWith('data:image/png')) return { src, width, height };
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return { src: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height };
}

async function pdfPage(file, pageNumber = 1) {
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
  const page = await pdf.getPage(Math.min(Math.max(1, pageNumber), pdf.numPages));
  const base = page.getViewport({ scale: 1 }), scale = Math.min(4, 2600 / Math.max(base.width, base.height));
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas'); canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
  const ctx = canvas.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport, canvas }).promise;
  return { src: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height, pages: pdf.numPages };
}

/** An image or PDF plan → underlay record (width in metres is a first guess until calibrated). */
export async function importPlan(file, guessWidth = 14) {
  if (file.size > MAX_BYTES) throw new Error('Choose a plan smaller than 25 MB.');
  let result;
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) result = await pdfPage(file);
  else if (/^image\/(png|jpeg|webp)$/.test(file.type)) result = await normalise(await readDataUrl(file));
  else throw new Error('Import a PNG, JPG, WebP or PDF plan, or a DXF drawing.');
  return { src: result.src, width: guessWidth, aspect: result.height / result.width, pixels: [result.width, result.height], x: 0, z: 0, rotation: 0, opacity: .55, visible: true, name: file.name.slice(0, 80) };
}

const UNITS = { 1: .0254, 2: .3048, 4: .001, 5: .01, 6: 1 };

/** ASCII DXF LINE / LWPOLYLINE / POLYLINE entities → wall centre-line segments in metres. */
export function parseDxf(text, { layer = null } = {}) {
  const lines = text.split(/\r?\n/);
  const pairs = [];
  for (let i = 0; i + 1 < lines.length; i += 2) pairs.push([lines[i].trim(), lines[i + 1].trim()]);
  let unit = .001;
  const insunits = pairs.findIndex(([code, value]) => code === '9' && value === '$INSUNITS');
  if (insunits >= 0 && UNITS[Number(pairs[insunits + 1]?.[1])]) unit = UNITS[Number(pairs[insunits + 1][1])];
  const entities = [];
  let current = null;
  const flush = () => { if (current) entities.push(current); current = null; };
  let inEntities = false;
  for (const [code, value] of pairs) {
    if (code === '2' && value === 'ENTITIES') inEntities = true;
    if (!inEntities) continue;
    if (code === '0') {
      if (value === 'VERTEX' && current?.type === 'POLYLINE') { current.pending = {}; continue; }
      if (value === 'SEQEND' && current?.type === 'POLYLINE') { flush(); continue; }
      flush();
      if (['LINE', 'LWPOLYLINE', 'POLYLINE'].includes(value)) current = { type: value, layer: '', points: [], closed: false, x1: null, y1: null, x2: null, y2: null };
      if (value === 'ENDSEC') inEntities = false;
      continue;
    }
    if (!current) continue;
    const n = Number(value);
    if (code === '8') current.layer = value;
    else if (current.type === 'LINE') { if (code === '10') current.x1 = n; if (code === '20') current.y1 = n; if (code === '11') current.x2 = n; if (code === '21') current.y2 = n; }
    else if (code === '70') current.closed = (n & 1) === 1;
    else if (code === '10') { if (current.pending) current.pending.x = n; else current.points.push([n, null]); }
    else if (code === '20') { if (current.pending) { current.points.push([current.pending.x, n]); current.pending = null; } else if (current.points.length) current.points.at(-1)[1] = n; }
  }
  flush();
  const layers = [...new Set(entities.map(entity => entity.layer))];
  const segments = [];
  for (const entity of entities) {
    if (layer && entity.layer !== layer) continue;
    if (entity.type === 'LINE' && [entity.x1, entity.y1, entity.x2, entity.y2].every(Number.isFinite)) segments.push([[entity.x1, entity.y1], [entity.x2, entity.y2]]);
    else {
      const pts = entity.points.filter(p => p.every(Number.isFinite));
      for (let i = 0; i + 1 < pts.length; i++) segments.push([pts[i], pts[i + 1]]);
      if (entity.closed && pts.length > 2) segments.push([pts.at(-1), pts[0]]);
    }
  }
  // DXF Y points up; the plan's Z points down the screen.
  const metric = segments.map(([a, b]) => [[a[0] * unit, -a[1] * unit], [b[0] * unit, -b[1] * unit]]).filter(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]) > .25);
  if (!metric.length) return { segments: [], layers };
  const xs = metric.flatMap(s => [s[0][0], s[1][0]]), zs = metric.flatMap(s => [s[0][1], s[1][1]]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
  const round = v => Math.round(v * 1000) / 1000;
  return { segments: metric.map(([a, b]) => [[round(a[0] - cx), round(a[1] - cz)], [round(b[0] - cx), round(b[1] - cz)]]), layers };
}

/** Ask the studio service to trace walls in a plan image; returns segments in underlay pixels. */
export async function detectWalls(underlay) {
  if (STATIC_HOST) throw new Error('Automatic tracing is unavailable here. Use the Wall tool to trace your plan.');
  const blob = await (await fetch(underlay.src)).blob();
  const response = await fetch('/api/plans/detect', { method: 'POST', headers: { 'Content-Type': blob.type || 'image/png' }, body: blob, credentials: 'same-origin' });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Wall detection is unavailable right now.');
  return data;
}

/** Underlay pixel → plan metres, honouring its position, scale and rotation. */
export function pixelToPlan(underlay, [px, py], [w, h]) {
  const width = underlay.width, height = width * underlay.aspect;
  const lx = (px / w - .5) * width, lz = (py / h - .5) * height;
  const a = underlay.rotation * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return [underlay.x + lx * c - lz * s, underlay.z + lx * s + lz * c];
}
