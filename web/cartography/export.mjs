// Generate a single offline preview from the same repository files and rendering code.
// Usage: node web/cartography/export.mjs /path/to/Paddlers_Cartography_Lab.html
import fs from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {loadStudyData,PRESETS} from './snapshot.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
const read=relative=>fs.readFile(path.join(root,relative),'utf8');
const study=await loadStudyData(async relative=>JSON.parse(await read(relative)));
const payload=gzipSync(JSON.stringify({study,presets:PRESETS}),{level:9}).toString('base64');
const [html,css,styles,lab]=await Promise.all(['cartography-lab.html','web/cartography/lab.css','web/cartography/styles.mjs','web/cartography/lab.mjs'].map(read));
const script=styles.replace(/^export /gm,'')+'\n'+lab.replace(/^import .*?;\s*\n/,'');
const bundled=html.replace('<link rel="stylesheet" href="web/cartography/lab.css">',()=>'<style>\n'+css+'\n</style>')
  .replace('<script type="module" src="web/cartography/lab.mjs"></script>',()=>'<script>globalThis.__LAB_PAYLOAD__="'+payload+'";</script>\n<script type="module">\n'+script+'\n</script>');
const output=process.argv[2];if(!output)throw new Error('Provide an output path');
await fs.writeFile(output,bundled);
console.log('Preview saved:',output, Buffer.byteLength(bundled),'bytes; reaches:',study.national.rivers.length,study.regional.rivers.length,'eligible sections:',study.national.eligibleSections,study.regional.eligibleSections,'launches:',study.launches.length);
