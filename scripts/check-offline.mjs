import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { access, copyFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { constants } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'

async function findBrowser() {
  if (process.env.CHROME_BIN) return process.env.CHROME_BIN
  for (const dir of process.env.PATH.split(delimiter)) {
    for (const name of ['google-chrome', 'chromium', 'chromium-browser']) {
      const binary = join(dir, name)
      try {
        await access(binary, constants.X_OK)
        return binary
      } catch {}
    }
  }
  throw new Error('Set CHROME_BIN to the installed Chrome or Chromium executable.')
}

// CDP over pipes keeps the browser test independent of a local HTTP server.
function openBrowser(binary, temp, offline) {
  const browser = spawn(binary, [
    '--headless', '--remote-debugging-pipe', '--disable-background-networking',
    '--no-first-run', '--disable-dev-shm-usage', '--disable-quic',
    ...(offline ? ['--proxy-server=http://127.0.0.1:1', '--proxy-bypass-list=<-loopback>'] : []),
    '--user-data-dir=' + join(temp, 'profile'),
    ...(process.env.CHROME_NO_SANDBOX === '1' ? ['--no-sandbox'] : []),
    'about:blank'
  ], { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'] })
  const pending = new Map()
  let response = ''
  let diagnostics = ''
  let sequence = 0
  let sessionId
  const networkRequests = []
  const pageErrors = []
  browser.stderr.on('data', chunk => { diagnostics = (diagnostics + chunk).slice(-1500) })
  browser.stdio[4].setEncoding('utf8')
  browser.stdio[4].on('data', chunk => {
    const messages = (response + chunk).split('\0')
    response = messages.pop()
    for (const message of messages) {
      const reply = JSON.parse(message)
      pending.get(reply.id)?.(reply)
      if (reply.method === 'Runtime.exceptionThrown') {
        const exception = reply.params.exceptionDetails
        pageErrors.push((exception.exception?.description || exception.text).slice(0, 240))
      }
      if (reply.method === 'Network.loadingFailed') {
        pageErrors.push(reply.params.type + ' ' + reply.params.errorText)
      }
      if (reply.method === 'Network.requestWillBeSent' && /^https?:/.test(reply.params.request.url)) {
        networkRequests.push(reply.params.request.url)
      }
    }
  })
  const closed = new Promise(resolve => browser.once('close', code => {
    for (const handle of [...pending.values()]) handle({ error: { message: 'Chrome exited ' + code + ': ' + diagnostics } })
    resolve()
  }))
  browser.on('error', error => { diagnostics = error.message })
  // The command itself reports an early exit or EPIPE with startup diagnostics.
  browser.stdio[3].on('error', error => { diagnostics += '\n' + error.message })

  function command(method, params = {}) {
    const id = ++sequence
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        pending.delete(id)
        reject(new Error('Chrome timed out: ' + method + '\n' + diagnostics))
      }, 15000)
      pending.set(id, reply => {
        clearTimeout(timeout)
        pending.delete(id)
        if (reply.error) reject(new Error(reply.error.message))
        else resolve(reply.result)
      })
      browser.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0')
    })
  }

  return {
    command, networkRequests, pageErrors,
    async attachPage() {
      const { targetId } = await command('Target.createTarget', { url: 'about:blank' })
      ;({ sessionId } = await command('Target.attachToTarget', { targetId, flatten: true }))
    },
    async close() {
      browser.kill()
      await closed
    }
  }
}

const target = process.argv[2] || 'release/Chess-Analyze.html'
const offline = !target.startsWith('https://')
const binary = await findBrowser()
const temp = await mkdtemp(join(tmpdir(), 'chess-offline-'))
let browser
let stage = 'start browser'
try {
  let url = target
  if (offline) {
    const app = join(temp, 'Chess Analyze.html')
    await copyFile(target, app)
    url = pathToFileURL(app).href
  }
  const file = join(temp, 'mate.pgn')
  await writeFile(file, '[Result "0-1"]\n\n1. f3 e5 2. g4 Qh4# 0-1\n')
  browser = openBrowser(binary, temp, offline)
  await browser.attachPage()
  const { command } = browser
  stage = offline ? 'open local HTML' : 'open hosted application'
  await command('Runtime.enable')
  await command('Network.enable')
  if (offline) {
    await command('Network.setBlockedURLs', { urls: ['http://*', 'https://*', 'ws://*', 'wss://*'] })
  }
  const navigation = await command('Page.navigate', { url })
  if (navigation.errorText) throw new Error(navigation.errorText)
  async function evaluate(expression) {
    const { result, exceptionDetails } = await command('Runtime.evaluate', { expression, returnByValue: true })
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description || exceptionDetails.text)
    return result.value
  }
  async function waitFor(expression, timeout = 30000) {
    const deadline = Date.now() + timeout
    while (Date.now() < deadline) {
      if (await evaluate(expression)) return
      await delay(100)
    }
    const state = await evaluate(`({
      title: document.title, ready: document.readyState,
      status: document.querySelector('#status')?.textContent,
      error: document.querySelector('#error')?.textContent,
      body: document.body?.innerText?.slice(0, 240)
    })`)
    throw new Error('Timed out waiting for ' + expression + ': ' + JSON.stringify(state))
  }
  await waitFor('document.querySelectorAll(".square").length === 64')
  stage = 'import PGN'
  if (offline) {
    await command('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 })
  }
  const { root } = await command('DOM.getDocument')
  const { nodeId } = await command('DOM.querySelector', { nodeId: root.nodeId, selector: '#file' })
  await command('DOM.setFileInputFiles', { nodeId, files: [file] })
  await waitFor('document.querySelectorAll("#moves li").length === 4')
  stage = 'analyze moves with Stockfish'
  await evaluate('document.querySelector("#analyze").click()')
  await waitFor('/分析完成|分析失败/.test(document.querySelector("#status").textContent)')
  assert.match(await evaluate('document.querySelector("#status").textContent'), /分析完成/)
  await evaluate('document.querySelector("#last").click()')
  assert.match(await evaluate('document.querySelector("#detail").textContent'), /Best.*Qh4#/)
  assert.match(await evaluate('document.querySelector("#white-accuracy").textContent'), /^\d+\.\d%$/)
  assert.equal(await evaluate('document.querySelector("#black-accuracy").textContent'), '100.0%')
  async function replaceInput(text) {
    await evaluate('document.querySelector("#pgn").focus(); document.querySelector("#pgn").select()')
    await command('Input.insertText', { text })
  }
  async function assertResultsCleared() {
    assert.equal(await evaluate('document.querySelectorAll("#moves li").length'), 0)
    assert.equal(await evaluate('document.querySelector("#white-accuracy").textContent'), '—')
    assert.equal(await evaluate('document.querySelector("#black-accuracy").textContent'), '—')
    assert.equal(await evaluate('document.querySelector("#detail").hidden'), true)
  }

  stage = 'paste a replacement game after completing another review'
  const fixture = new URL('../test/fixtures/reported-game.pgn', import.meta.url)
  const plain = (await readFile(fixture, 'utf8')).trimEnd()
  // Chat copies can contain Markdown hard breaks and an escaped first move number.
  const escaped = plain.replaceAll('\n', '\\\n').replace(/\b1\. d4/, '1\\. d4')
  await replaceInput(escaped)
  await assertResultsCleared()
  await evaluate('document.querySelector("#analyze").click()')
  await waitFor('document.querySelectorAll("#moves li").length === 98')
  assert.equal(await evaluate('document.querySelector("#top-player").textContent'), 'PlayerBlack')
  assert.equal(await evaluate('document.querySelector("#bottom-player").textContent'), 'PlayerWhite')
  assert.match(await evaluate('document.querySelector("#moves li:first-child").textContent'), /1\.\s*d4/)
  stage = 'finish analysis of the new 98-ply game'
  await waitFor('/分析完成|分析失败/.test(document.querySelector("#status").textContent)', 240000)
  assert.match(await evaluate('document.querySelector("#status").textContent'), /分析完成.*98 个半回合/)
  assert.equal(await evaluate('document.querySelectorAll("#moves .rating[data-rating]").length'), 98)
  for (const side of ['white', 'black']) {
    assert.match(await evaluate(`document.querySelector("#${side}-accuracy").textContent`), /^\d+\.\d%$/)
  }
  await evaluate('document.querySelector("#last").click()')
  assert.match(await evaluate('document.querySelector("#position").textContent'), /49(?:…|\.{3})\s*Kc6/)

  stage = 'reject an invalid replacement without restoring the previous review'
  await replaceInput('1. e5 *')
  await assertResultsCleared()
  await evaluate('document.querySelector("#analyze").click()')
  await waitFor('!document.querySelector("#error").hidden && document.querySelector("#error").textContent.length > 0')
  await assertResultsCleared()
  if (offline) assert.deepEqual(browser.networkRequests, [])
  console.log(`${offline ? 'Offline' : 'Hosted'} import, mate, and full 98-ply replacement review passed.`)
} catch (error) {
  const diagnostic = [stage, error.message, ...(browser?.pageErrors ?? []).slice(-4)].join(' | ').slice(0, 1800)
  const escaped = diagnostic.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A')
  if (process.env.GITHUB_ACTIONS) console.error('::error title=Chess Analyze smoke test::' + escaped)
  throw error
} finally {
  await browser?.close()
  await rm(temp, { recursive: true, force: true, maxRetries: 3 })
}
