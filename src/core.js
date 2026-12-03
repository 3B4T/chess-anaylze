import { parseGames as readPgn } from '@mliebelt/pgn-parser'
import { Chess } from 'chess.js'

function normalizePgn(input) {
  const text = input.trim().replace(/^%[^\n]*/gm, '')
  if (!text.includes('\\')) return text

  // Match tag strings and PGN comments first so their contents stay verbatim.
  // Outside those tokens, Markdown can escape line breaks and numbered lists.
  const tokens = /"(?:\\[^\r\n]|[^"\\\r\n])*"|\{[^}]*\}|;[^\r\n]*|\b(\d+)\\(?=\.)|\\(?=\r?$)/gm
  return text.replace(tokens, (token, moveNumber) => {
    if (moveNumber !== undefined) return moveNumber
    return token === '\\' ? '' : token
  })
}

export function parseGames(input) {
  const text = normalizePgn(input)
  if (!text.trim()) throw new Error('Please import a PGN containing at least one move.')
  let parsed
  try {
    parsed = readPgn(text)
  } catch (error) {
    throw new Error(`Invalid PGN. ${error.message}`)
  }
  if (!parsed.length) throw new Error('No games found in the PGN.')
  return parsed.map(({ tags = {}, moves }, index) => {
    const variant = tags.Variant?.toLowerCase()
    if (variant && !['standard', 'chess', 'from position', 'classical'].includes(variant)) {
      throw new Error(`Game ${index + 1}: unsupported chess variant (${tags.Variant}).`)
    }
    if (!moves.length) throw new Error(`Game ${index + 1} contains no moves.`)
    let board
    try {
      if (tags.SetUp === '1' && !tags.FEN) throw new Error('Missing FEN tag.')
      board = new Chess(tags.FEN)
    } catch (error) {
      throw new Error(`Game ${index + 1}: invalid starting position. ${error.message}`)
    }
    const start = board.fen()
    const mainline = moves.map(({ notation }, ply) => {
      const before = board.fen()
      const number = board.moveNumber()
      try {
        const { color, san, from, to, promotion, after } = board.move(notation.notation)
        return { color, number, san, from, to, before, after, uci: from + to + (promotion ?? '') }
      } catch {
        throw new Error(`Game ${index + 1}: illegal move ${notation.notation} at ply ${ply + 1}.`)
      }
    })
    return { tags, start, moves: mainline }
  })
}

export function winChance({ cp, mate }) {
  if (mate !== undefined) return mate > 0 ? 100 : 0
  return 100 / (1 + Math.exp(-0.00368208 * cp))
}

export function classify(loss, best, sacrifice) {
  if (sacrifice && loss <= 2) return 'Brilliant'
  if (best) return 'Best'
  if (loss <= 2) return 'Excellent'
  if (loss <= 5) return 'Good'
  if (loss <= 10) return 'Inaccuracy'
  if (loss <= 20) return 'Mistake'
  return 'Blunder'
}

export function moveAccuracy(loss) {
  return Math.min(100, Math.max(0, 103.1668 * Math.exp(-0.04354 * loss) - 3.1668))
}

export function summarize(moves) {
  return Object.fromEntries(['w', 'b'].map(color => {
    const side = moves.filter(move => move.color === color)
    return [color, side.length ? side.reduce((sum, move) => sum + move.accuracy, 0) / side.length : null]
  }))
}

const values = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }

function material(board, side) {
  return board.board().flat().reduce((total, piece) => {
    return piece ? total + values[piece.type] * (piece.color === side ? 1 : -1) : total
  }, 0)
}

export function isSacrifice(move, line) {
  const reply = line[1]
  if (line[0] !== move.uci || reply?.slice(2, 4) !== move.to) return false
  const board = new Chess(move.before)
  const previous = material(board, move.color)
  const piece = board.get(move.from)
  if (values[piece.type] < 3) return false
  try {
    for (const uci of line.slice(0, 5)) board.move(uci)
  } catch {
    return false
  }
  return material(board, move.color) <= previous - 2
}
