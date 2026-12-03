const chessComNags = new Map([
  ['$1', 'Great'], ['$2', 'Mistake'], ['$3', 'Brilliant'],
  ['$4', 'Blunder'], ['$9', 'Miss']
])

// Only used when the reader selects the Chess.com interpretation. Multiple
// conflicting move-quality annotations are kept together in the "Other" row.
export function chessComRating(move) {
  if (!move.pgnNags?.length) return 'Unmarked'
  const ratings = new Set(move.pgnNags.map(nag => chessComNags.get(nag)).filter(Boolean))
  return ratings.size === 1 ? ratings.values().next().value : 'Other'
}

export function rawAnnotation(move) {
  if (!move?.pgnNags?.length) return ''
  const symbol = move.pgnNags.includes('$3') ? ' !!' : ''
  return `棋谱标注${symbol} · ${move.pgnNags.join(' ')}`
}
