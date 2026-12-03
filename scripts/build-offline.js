import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'
import { stockfishFile } from '../src/engine.js'

const root = new URL('../', import.meta.url)
const modules = new URL('node_modules/', root)
const release = new URL('release/', root)

const { output } = await build({
  root: fileURLToPath(root),
  publicDir: false,
  build: {
    write: false,
    modulePreload: false,
    cssCodeSplit: false,
    assetsInlineLimit: () => true,
    rollupOptions: { output: { inlineDynamicImports: true } }
  }
})
const entry = output.find(file => file.type === 'chunk' && file.isEntry)
const css = output.find(file => file.fileName.endsWith('.css'))
const page = output.find(file => file.fileName === 'index.html')
if (!entry || !css || !page || output.length !== 3) {
  throw new Error('The offline app must contain exactly one script, stylesheet and HTML page.')
}

const engine = new URL('stockfish/src/', modules)
const worker = await readFile(new URL(stockfishFile, engine), 'base64')
const wasm = await readFile(new URL(stockfishFile.replace(/\.js$/, '.wasm'), engine), 'base64')
const notices = []
for (const path of ['stockfish/Copying.txt', 'stockfish/AUTHORS', 'chess.js/LICENSE',
  '@mliebelt/pgn-parser/LICENSE', '@mliebelt/pgn-types/LICENSE']) {
  notices.push(path + '\n\n' + await readFile(new URL(path, modules), 'utf8'))
}
const escapeHtml = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
const licenseDetails = `<details style="padding:1rem"><summary>第三方软件许可与源码</summary>
<p><a href="https://github.com/nmrugg/stockfish.js/tree/602fd7e1a571a2be71f242942db90483731f2a1f">Stockfish.js 17.1 对应源码</a></p>
<pre style="white-space:pre-wrap">${escapeHtml(notices.join('\n\n'))}</pre></details>`
const data = `<script type="application/octet-stream" id="stockfish-script">${worker}</script>
<script type="application/octet-stream" id="stockfish-wasm">${wasm}</script>`
const scriptTag = /<script\b[^>]*\bsrc="[^"]+"[^>]*><\/script>/
const styleTag = /<link\b[^>]*\brel="stylesheet"[^>]*>/
if (!scriptTag.test(page.source) || !styleTag.test(page.source)) {
  throw new Error('Offline packaging could not locate the generated entry tags.')
}
const html = page.source
  .replace(scriptTag, () => `<script type="module">${entry.code.replace(/<\/script/gi, '<\\/script')}</script>`)
  .replace(styleTag, () => `<style>${css.source}</style>`)
  .replace('</body>', () => data + licenseDetails + '\n</body>')
await mkdir(release, { recursive: true })
await writeFile(new URL('Chess-Analyze.html', release), html)
console.log('Offline application written to release/Chess-Analyze.html')
