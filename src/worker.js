import { stockfishFile } from './engine.js'

let embeddedWorkerUrl

function blobUrl(base64, type) {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return URL.createObjectURL(new Blob([bytes], { type }))
}

export function createStockfishWorker() {
  const script = document.getElementById('stockfish-script')
  if (!script) return new Worker(import.meta.env.BASE_URL + 'engine/' + stockfishFile)

  if (!embeddedWorkerUrl) {
    const wasm = document.getElementById('stockfish-wasm')
    const wasmUrl = blobUrl(wasm.textContent, 'application/wasm')
    const scriptUrl = blobUrl(script.textContent, 'text/javascript')
    // Stockfish.js accepts its WASM URL in the worker's location fragment.
    embeddedWorkerUrl = scriptUrl + '#' + encodeURIComponent(wasmUrl)
  }
  return new Worker(embeddedWorkerUrl)
}
