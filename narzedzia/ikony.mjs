// Robi ikony PNG z ikona.svg (wymaga playwright): node narzedzia/ikony.mjs
import { createRequire } from 'node:module'; import fs from 'node:fs'; const { chromium } = createRequire(process.env.PW || import.meta.url)('playwright');
const svg = fs.readFileSync(new URL('ikona.svg', import.meta.url), 'utf8'); const b = await chromium.launch(); const p = await b.newPage();
for (const [n, s, m] of [['32', 32, 0], ['180', 180, 0], ['192', 192, 0], ['512', 512, 0], ['maskable-512', 512, 1]]) { await p.setViewportSize({ width: s, height: s }); await p.setContent(`<style>*{margin:0}body{background:#1f58a9}svg{display:block;width:${s}px;height:${s}px;${m ? 'transform:scale(.86)' : ''}}</style>${svg}`); await p.screenshot({ path: new URL(`../ikony/ikona-${n}.png`, import.meta.url).pathname }); }
await b.close();
