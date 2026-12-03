import test from 'node:test'
import assert from 'node:assert/strict'
import { parseGames, moveAccuracy, summarize } from '../src/core.js'

test('imports annotated games, variations, and starting FEN', () => {
  const games = parseGames('\uFEFF[Event "First"]\n\n1. e4 {hello} e5 (1... c5) 2. Nf3 $1 *\n\n[Event "Second"]\n[SetUp "1"]\n[FEN "7k/8/8/8/8/8/4p3/K7 b - - 0 42"]\n\n42... e1=Q+ *')
  assert.deepEqual(games.map(game => game.moves.map(move => move.san)), [['e4', 'e5', 'Nf3'], ['e1=Q+']])
  assert.equal(games[1].moves[0].uci, 'e2e1q')
})

test('rejects illegal and empty games', () => {
  assert.throws(() => parseGames('1. e5 *'), /illegal/i)
  assert.throws(() => parseGames(''), /PGN/)
})

test('computes single-move and per-side accuracy', () => {
  assert.equal(moveAccuracy(0), 100)
  assert.ok(moveAccuracy(25) < 50)
  assert.deepEqual(summarize([{color:'w', accuracy:100}, {color:'b', accuracy:60}, {color:'b', accuracy:80}]), {w:100,b:70})
})

test('preserves brilliant annotations only on their annotated mainline moves', () => {
  const [game] = parseGames('1. e4!! e5 $1 $3 2. Nf3 {Maybe Bb5!! next} (2. Bc4!!) Nc6!? 3. Bb5 *')
  assert.deepEqual(game.moves.map(move => move.pgnBrilliant), [true, true, undefined, undefined, undefined])
})

test('retains distinct standard and custom mainline NAGs in source order', () => {
  const [game] = parseGames('1. e4! $1 $230 $1 e5 { $7 } (1... c5 $4) 2. Nf3?! *')
  assert.deepEqual(game.moves.map(move => move.pgnNags), [['$1', '$230'], undefined, ['$6']])
})
