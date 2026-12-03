import { stockfishFile } from './engine.js'

function decodeWasm(base64) {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes.buffer
}

export function createStockfishWorker() {
  const script = document.getElementById('stockfish-script')
  if (!script) return new Worker(import.meta.env.BASE_URL + 'engine/' + stockfishFile)

  // A local file can have an opaque origin. Send the binary directly so
  // the worker can initialize WebAssembly without fetching another URL.
  const wasm = decodeWasm(document.getElementById('stockfish-wasm').textContent)
  const worker = new Worker('data:text/javascript;base64,' + script.textContent)
  worker.postMessage(wasm, [wasm])
  return worker
}
