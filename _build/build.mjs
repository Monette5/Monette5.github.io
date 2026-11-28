// Bundles each app's src/main.tsx into a single self-contained index.html.
// Usage (from _build/): node build.mjs ../sprint-board "Sprint Board" "<description>"
// Output: <appDir>/index.html with the JS and CSS inlined, so GitHub Pages needs no build step.
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [, , appDir, title, desc] = process.argv;
const result = await build({
  entryPoints: [join(appDir, 'src/main.tsx')],
  bundle: true, minify: true, write: false, format: 'iife', target: 'es2020',
  jsx: 'automatic', nodePaths: [new URL('./node_modules', import.meta.url).pathname],
  define: { 'process.env.NODE_ENV': '"production"' }, legalComments: 'none',
});
const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = readFileSync(new URL('./theme.css', import.meta.url), 'utf8') + '\n' + readFileSync(join(appDir, 'src/styles.css'), 'utf8');
const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title} — Monette Gordon</title>
<meta name="description" content="${desc}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=VT323&family=JetBrains+Mono:wght@400;700&display=swap" rel="stylesheet">
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'><rect width='100' height='100' fill='%230a0f0a'/><text x='12' y='72' font-family='monospace' font-size='64' fill='%238fbf9f'>&gt;_</text></svg>">
<!-- Built from ./src (React + TypeScript) with esbuild. See ./README.md -->
<style>${css}</style>
</head>
<body>
<div id="root"></div>
<noscript>This app needs JavaScript.</noscript>
<script>${js}</script>
</body>
</html>
`;
writeFileSync(join(appDir, 'index.html'), html);
console.log(`built ${appDir}/index.html (${(html.length / 1024).toFixed(0)} KB)`);
