import test from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { parseGames } from '../src/core.js'
import { analyzeGame, stockfishFile } from '../src/engine.js'

test('Stockfish finds mate and penalizes ignoring an immediate mate', async () => {
  const child = spawn(process.execPath, ['node_modules/stockfish/src/' + stockfishFile])
  const transport = new EventTarget()
  transport.postMessage = message => child.stdin.write(message + '\n')
  createInterface({ input: child.stdout }).on('line', data => {
    transport.dispatchEvent(new MessageEvent('message', { data }))
  })
  try {
    const game = parseGames('1. f3 e5 2. g4 Qh4# *')[0]
    const rows = await analyzeGame(game, transport, { depth: 8 })
    assert.equal(rows.length, 4)
    assert.equal(rows[3].bestSan, 'Qh4#')
    assert.equal(rows[3].rating, 'Great')
    assert.notEqual(rows[3].bestSan, rows[3].alternativeSan)
    assert.ok(rows[3].bestChance - rows[3].alternativeChance >= 12)
    assert.equal(rows[3].accuracy, 100)
    const missed = parseGames('1. f3 e5 2. g4 a6 *')[0]
    const missedRows = await analyzeGame(missed, transport, { depth: 8 })
    assert.equal(missedRows[3].bestSan, 'Qh4#')
    assert.equal(missedRows[2].rating, 'Blunder')
    assert.equal(missedRows[3].rating, 'Miss')
    assert.ok(missedRows[3].opportunityGain > 12)
    assert.ok(missedRows[3].loss >= missedRows[3].opportunityGain / 2)

    const opera = parseGames('[SetUp "1"]\n[FEN "4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 16"]\n\n16. Qb8+ Nxb8 17. Rd8# 1-0')[0]
    const operaRows = await analyzeGame(opera, transport, { depth: 10 })
    assert.equal(operaRows[0].rating, 'Brilliant')
    assert.equal(operaRows[0].bestSan, 'Qb8+')
    assert.equal(operaRows[0].sacrifice.captureSan, 'Nxb8')
    assert.equal(operaRows[1].alternativeSan, null)
    assert.equal(operaRows[1].rating, 'Best')
  } finally {
    child.kill()
  }
})
