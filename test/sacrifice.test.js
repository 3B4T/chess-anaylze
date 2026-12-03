import test from 'node:test'
import assert from 'node:assert/strict'
import { Chess } from 'chess.js'
import { findSacrifice } from '../src/core.js'

function play(fen, san, reply) {
  const board = new Chess(fen)
  const move = board.move(san)
  const line = [move.lan]
  if (reply) line.push(board.move(reply).lan)
  return findSacrifice({ ...move, uci: move.lan }, line)
}

test('finds the Opera Game queen sacrifice even with a short PV', () => {
  const offer = play('4kb1r/p2n1ppp/4q3/4p1B1/4P3/1Q6/PPP2PPP/2KR4 w k - 0 16', 'Qb8+', 'Nxb8')
  assert.deepEqual(offer, { captureSan: 'Nxb8', square: 'b8', gain: 9 })
})

test('recognizes a new material offer even if the reply declines it', () => {
  const offer = play('k7/8/2p5/8/Q7/8/8/K7 w - - 0 1', 'Qb5', 'Ka7')
  assert.deepEqual(offer, { captureSan: 'cxb5', square: 'b5', gain: 9 })
})

test('uncovering a different piece can offer that piece', () => {
  const offer = play('4k3/8/8/8/8/8/P6K/RB4r1 w - - 0 1', 'Bd3')
  assert.deepEqual(offer, { captureSan: 'Rxa1', square: 'a1', gain: 5 })
})

test('an equal exchange or a piece that was already lost is not a new sacrifice', () => {
  assert.equal(play('k7/r7/8/8/8/8/8/R6K w - - 0 1', 'Rxa7+', 'Kxa7'), null)
  assert.equal(play('r7/8/8/8/8/2P5/2k4K/B7 w - - 0 1', 'Bb2'), null)
})

test('an attacked square with a pinned attacker does not establish a sacrifice', () => {
  assert.equal(play('2k5/8/2p5/8/Q7/8/8/K1R5 w - - 0 1', 'Qb5'), null)
})

test('recognizes a voluntary bishop sacrifice for two pawns when the bishop could escape', () => {
  const offer = play('3B4/3k4/3p3p/6p1/1P5P/2P5/P6K/8 w - - 0 35', 'Bxg5', 'hxg5')
  assert.deepEqual(offer, { captureSan: 'hxg5', square: 'g5', gain: 1 })
})

test('castling does not renew an existing threat elsewhere on the rook file', () => {
  assert.equal(play('k7/8/8/3n4/5B2/8/5P2/4K2R w K - 0 1', 'O-O'), null)
})
