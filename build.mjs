import { mkdir, readFile, writeFile, copyFile, cp } from 'node:fs/promises';

const assets = {};
for (const file of ['index.html', 'style.css', 'icon.svg', 'app.js', 'admin.html', 'admin.js']) {
  assets[file] = await readFile('assets/' + file, 'utf8');
}
const worker = await readFile('worker/index.js', 'utf8');
await mkdir('dist/server', { recursive: true });
await mkdir('dist/.openai', { recursive: true });
await copyFile('.openai/hosting.json', 'dist/.openai/hosting.json');
await cp('drizzle', 'dist/drizzle', { recursive: true });
// The only deployed handler is this self-contained module. No public static fallback.
await writeFile('dist/server/index.js', 'const assets = ' + JSON.stringify(assets) + ';\n' + worker);
