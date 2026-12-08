import { readFile, writeFile } from 'node:fs/promises';
const dimensions = { sofa:[2.78,1.03,1.06],chair:[.86,1.07,1.03],table:[1.25,.65,.48],plant:[.85,.85,1.92],bed:[2.02,2.2,1.03],diningTable:[1.95,.94,.76],diningChair:[.47,.5,.87],desk:[1.55,.72,.76],shelf:[1.382,.392,2],lamp:[.56,.56,1.705],rug:[3.45,2.35,.03],stool:[.43,.43,.463],cabinet:[1.84,.47,.85],bench:[1.45,.43,.53] };
let source = await readFile('src/catalog.js','utf8');
source = source.split('\n').map(line => { const type = line.match(/type: '([^']+)'/)?.[1]; if (!dimensions[type]) return line; const [width,depth,height] = dimensions[type]; return line.replace(/width: [\d.]+, depth: [\d.]+, height: [\d.]+/,`width: ${width}, depth: ${depth}, height: ${height}`); }).join('\n');
await writeFile('src/catalog.js',source);
