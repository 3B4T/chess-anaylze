import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseGames } from '../src/core.js'

const original = readFileSync(new URL('./fixtures/reported-game.pgn', import.meta.url), 'utf8').trim()
const pasted = original.replaceAll('\n', '\\\r\n').replace('1. d4', '1\\. d4')

test('a Markdown-pasted draw imports all 49 moves for both sides', () => {
  const [game] = parseGames(pasted)
  assert.deepEqual(game, parseGames(original)[0])
  assert.equal(game.tags.Result, '1/2-1/2')
  assert.equal(game.moves.length, 98)
  assert.equal(game.moves[0].san, 'd4')
  assert.deepEqual(game.moves.slice(-2).map(move => move.san), ['b7', 'Kc6'])
  assert.equal(game.moves.at(-1).after, '8/QP6/2k5/8/8/8/8/2K5 w - - 1 50')
})

test('Markdown cleanup preserves PGN string escapes and chess validation', () => {
  const header = '[Event "Round 1\\\\. \\"East\\""]'
  const comment = '{1\\. is a move number\nin the annotation}'
  const [game] = parseGames(header + '\\\n\\\n1\\. e4 ' + comment + ' e5 *')
  assert.equal(game.tags.Event, parseGames(header + '\n\n1. e4 *')[0].tags.Event)
  assert.deepEqual(game.moves.map(move => move.san), ['e4', 'e5'])
  assert.throws(() => parseGames('1\\. e5 *'), /illegal move e5/i)
  assert.throws(() => parseGames('[Event "Round 1\\."]\n\n1. e4 *'), /Invalid PGN/)
})
