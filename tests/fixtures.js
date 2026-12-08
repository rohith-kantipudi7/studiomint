export const OBJ_CUBE = `# A real, self-contained OBJ model
o TestCube
v -1 0 -1
v 1 0 -1
v 1 2 -1
v -1 2 -1
v -1 0 1
v 1 0 1
v 1 2 1
v -1 2 1
f 1 4 3 2
f 5 6 7 8
f 1 2 6 5
f 4 8 7 3
f 1 5 8 4
f 2 3 7 6
`;

export async function floorPlanFile(page) {
  const data = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 640; canvas.height = 480;
    const context = canvas.getContext('2d');
    context.fillStyle = '#ffffff'; context.fillRect(0, 0, 640, 480);
    context.strokeStyle = '#253c30'; context.lineWidth = 12;
    context.strokeRect(50, 45, 540, 380);
    context.beginPath(); context.moveTo(345, 45); context.lineTo(345, 260); context.lineTo(590, 260); context.stroke();
    context.lineWidth = 4; context.strokeRect(88, 85, 210, 85); context.strokeRect(395, 85, 140, 125);
    context.font = '22px sans-serif'; context.fillStyle = '#253c30';
    context.fillText('LIVING', 155, 310); context.fillText('BEDROOM', 395, 235);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  return { name: 'my-floor-plan.png', mimeType: 'image/png', buffer: Buffer.from(data, 'base64') };
}

export function pdfFloorPlanFile() {
  const drawing = '1 1 1 rg 0 0 640 480 re f 0.14 0.23 0.19 RG 8 w 50 40 540 390 re S 345 40 m 345 430 l S BT /F1 24 Tf 100 280 Td (LIVING ROOM) Tj ET';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 640 480] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${Buffer.byteLength(drawing)} >>\nstream\n${drawing}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.slice(1).map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('');
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return { name: 'floor-plan.pdf', mimeType: 'application/pdf', buffer: Buffer.from(pdf) };
}

export function glbModelFile() {
  const binary = Buffer.alloc(72);
  [0, 0, 0, 2, 0, 0, 1, 2, 0, 1, .7, 1.8].forEach((value, index) => binary.writeFloatLE(value, index * 4));
  [0, 2, 1, 0, 1, 3, 1, 2, 3, 2, 0, 3].forEach((value, index) => binary.writeUInt16LE(value, 48 + index * 2));
  const model = {
    asset: { version: '2.0', generator: 'Studio Mint integration fixture' },
    buffers: [{ byteLength: binary.length }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: 48, target: 34962 }, { buffer: 0, byteOffset: 48, byteLength: 24, target: 34963 }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 4, type: 'VEC3', min: [0, 0, 0], max: [2, 2, 1.8] },
      { bufferView: 1, componentType: 5123, count: 12, type: 'SCALAR' },
    ],
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [.6, .7, .5, 1], metallicFactor: 0, roughnessFactor: .8 } }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }],
    nodes: [{ mesh: 0 }], scenes: [{ nodes: [0] }], scene: 0,
  };
  const text = JSON.stringify(model);
  const json = Buffer.from(text.padEnd(Math.ceil(Buffer.byteLength(text) / 4) * 4, ' '));
  const glb = Buffer.alloc(12 + 8 + json.length + 8 + binary.length);
  glb.writeUInt32LE(0x46546c67, 0); glb.writeUInt32LE(2, 4); glb.writeUInt32LE(glb.length, 8);
  glb.writeUInt32LE(json.length, 12); glb.writeUInt32LE(0x4e4f534a, 16); json.copy(glb, 20);
  const binaryOffset = 20 + json.length;
  glb.writeUInt32LE(binary.length, binaryOffset); glb.writeUInt32LE(0x004e4942, binaryOffset + 4); binary.copy(glb, binaryOffset + 8);
  return { name: 'mint-model.glb', mimeType: 'model/gltf-binary', buffer: glb };
}

