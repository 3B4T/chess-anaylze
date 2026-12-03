// All chance differences are expressed in percentage points from the mover's perspective.
const criticalGap = 12
const viableChance = 35

export function canBeBrilliant(loss, playedChance, otherChance) {
  // The sacrifice must be voluntary and sound. If a different move already
  // reaches a decisive 95% estimate (including forced mate), no special mark.
  return loss <= 2 && playedChance >= 45 && Number.isFinite(otherChance) && otherChance < 95
}

export function classify({ isBest, bestChance, alternativeChance, loss, sacrifice, opponentLoss, opportunityGain }) {
  if (sacrifice) return 'Brilliant'
  if (isBest) {
    if (bestChance >= viableChance && Number.isFinite(alternativeChance) && bestChance - alternativeChance >= criticalGap) {
      return 'Great'
    }
    return 'Best'
  }
  const missedOpportunity = bestChance >= viableChance && opponentLoss >= criticalGap &&
    opportunityGain >= criticalGap && loss >= Math.max(criticalGap, opportunityGain / 2)
  if (missedOpportunity) return 'Miss'
  if (loss <= 2) return 'Excellent'
  if (loss <= 5) return 'Good'
  if (loss <= 10) return 'Inaccuracy'
  if (loss <= 20) return 'Mistake'
  return 'Blunder'
}
