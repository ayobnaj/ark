import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pngToIco from 'png-to-ico';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const inputPng = path.resolve(__dirname, '../public/pwa-512x512.png');
const outputIco = path.resolve(__dirname, 'icon.ico');

const buf = await pngToIco(inputPng);
fs.writeFileSync(outputIco, buf);
console.log(`Generated ${outputIco} (${buf.length} bytes)`);
