import test from 'node:test'
import assert from 'node:assert/strict'
import { canBeBrilliant, classify } from '../src/ratings.js'

const best = { isBest: true, bestChance: 66, alternativeChance: 47, loss: 0 }
test('Great requires a strong unique choice with a scored alternative', () => {
  assert.equal(classify(best), 'Great')
  assert.equal(classify({ ...best, alternativeChance: null }), 'Best')
  assert.equal(classify({ ...best, alternativeChance: 55 }), 'Best')
  assert.equal(classify({ ...best, bestChance: 20, alternativeChance: 5 }), 'Best')
})

test('Miss needs a recent gift and a significant immediate giveback', () => {
  const missed = { isBest: false, bestChance: 80, loss: 18, opponentLoss: 32, opportunityGain: 33 }
  assert.equal(classify(missed), 'Miss')
  assert.equal(classify({ ...missed, opponentLoss: null, opportunityGain: null }), 'Mistake')
  assert.equal(classify({ ...missed, opponentLoss: 2 }), 'Mistake')
  assert.equal(classify({ ...missed, opportunityGain: 4 }), 'Mistake')
  assert.equal(classify({ ...missed, opportunityGain: 40 }), 'Mistake')
  assert.equal(classify({ ...missed, loss: 5 }), 'Good')
  assert.equal(classify({ ...missed, bestChance: 20 }), 'Mistake')
})

test('a Brilliant candidate must be sound and cannot have an independently decisive alternative', () => {
  assert.equal(canBeBrilliant(2, 45, 94), true)
  assert.equal(canBeBrilliant(2.1, 50, 45), false)
  assert.equal(canBeBrilliant(0, 44, 30), false)
  assert.equal(canBeBrilliant(0, 100, 95), false)
  assert.equal(canBeBrilliant(0, 100, 100), false)
  assert.equal(canBeBrilliant(0, 100, null), false)
})

test('a sound sacrifice takes priority, ordinary losses retain their grades', () => {
  assert.equal(classify({ ...best, sacrifice: true }), 'Brilliant')
  for (const [loss, name] of [[1, 'Excellent'], [5, 'Good'], [10, 'Inaccuracy'], [20, 'Mistake'], [21, 'Blunder']]) {
    assert.equal(classify({ isBest: false, loss }), name)
  }
})
