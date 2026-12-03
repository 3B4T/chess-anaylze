import { copyFile, mkdir } from 'node:fs/promises'
import { stockfishFile } from '../src/engine.js'

const target = new URL('../public/engine/', import.meta.url)
const source = new URL('../node_modules/stockfish/', import.meta.url)
await mkdir(target, { recursive: true })
for (const file of [stockfishFile, stockfishFile.replace(/\.js$/, '.wasm'), 'Copying.txt', 'AUTHORS']) {
  const path = /\.(js|wasm)$/.test(file) ? 'src/' + file : file
  await copyFile(new URL(path, source), new URL(file, target))
}
