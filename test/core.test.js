import test from 'node:test'
import assert from 'node:assert/strict'
import { parseGames, classify, moveAccuracy, summarize } from '../src/core.js'

test('imports annotated games, variations, and starting FEN', () => {
  const games = parseGames('\uFEFF[Event "First"]\n\n1. e4 {hello} e5 (1... c5) 2. Nf3 $1 *\n\n[Event "Second"]\n[SetUp "1"]\n[FEN "7k/8/8/8/8/8/4p3/K7 b - - 0 42"]\n\n42... e1=Q+ *')
  assert.deepEqual(games.map(game => game.moves.map(move => move.san)), [['e4', 'e5', 'Nf3'], ['e1=Q+']])
  assert.equal(games[1].moves[0].uci, 'e2e1q')
})

test('rejects illegal and empty games', () => {
  assert.throws(() => parseGames('1. e5 *'), /illegal/i)
  assert.throws(() => parseGames(''), /PGN/)
})

test('grades best, brilliant, and blunder and computes per-side accuracy', () => {
  assert.equal(classify(0, true, false), 'Best')
  assert.equal(classify(1, true, true), 'Brilliant')
  assert.equal(classify(25, false, false), 'Blunder')
  assert.equal(moveAccuracy(0), 100)
  assert.ok(moveAccuracy(25) < 50)
  assert.deepEqual(summarize([{color:'w', accuracy:100}, {color:'b', accuracy:60}, {color:'b', accuracy:80}]), {w:100,b:70})
})
