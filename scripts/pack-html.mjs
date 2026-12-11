import esbuild from 'esbuild';
import fs from 'node:fs';

const outdir = 'dist-pack';
await esbuild.build({
  entryPoints: ['src/main.js'],
  bundle: true,
  format: 'iife',
  minify: true,
  outdir,
  entryNames: 'app',
  legalComments: 'none',
  target: ['es2020'],
});

const js = fs.readFileSync(`${outdir}/app.js`, 'utf8').replace(/<\/script/gi, '<\\/script');
const css = fs.readFileSync(`${outdir}/app.css`, 'utf8').replace(/<\/style/gi, '<\\/style');

const page = fs.readFileSync('index.html', 'utf8');
const html = page.replace('<script type="module" src="/src/main.js"></script>', () => {
  return `<style>${css}</style>\n    <script>${js}</script>`;
});

fs.writeFileSync('verano-bay.html', html);
console.log(`verano-bay.html ${(html.length / 1024).toFixed(0)} KB`);
