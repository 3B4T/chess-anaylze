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
    const mainline = moves.map(({ notation, nag }, ply) => {
      const before = board.fen()
      const number = board.moveNumber()
      try {
        const { color, san, from, to, promotion, after } = board.move(notation.notation)
        const move = { color, number, san, from, to, before, after, uci: from + to + (promotion ?? '') }
        if (nag?.length) {
          move.pgnNags = [...new Set(nag)]
          if (move.pgnNags.includes('$3')) move.pgnBrilliant = true
        }
        return move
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

function materialWon(move) {
  return (values[move.captured] ?? 0) + (move.promotion ? values[move.promotion] - 1 : 0)
}

// Static exchange evaluation. Each side may stop trading on the square.
// Legal moves account for pins, checks, x-rays and king recaptures.
function exchangeGain(board, square) {
  if (!board.isAttacked(square, board.turn())) return 0
  let best = 0
  for (const from of board.attackers(square, board.turn())) {
    const captures = board.moves({ square: from, verbose: true })
    for (const capture of captures) {
      if (capture.to !== square || !capture.captured) continue
      board.move(capture)
      const gain = materialWon(capture) - exchangeGain(board, square)
      board.undo()
      best = Math.max(best, gain)
    }
  }
  return best
}

function bestCountercapture(board) {
  let best = 0
  for (const capture of board.moves({ verbose: true })) {
    if (!capture.captured || materialWon(capture) <= best) continue
    board.move(capture)
    const gain = materialWon(capture) - exchangeGain(board, capture.to)
    board.undo()
    best = Math.max(best, gain)
  }
  return best
}

// An attacked piece can still be offered voluntarily if it had an escape
// that preserved material. Search its legal alternatives in the actual position.
function canSavePiece(fen, square, playedUci) {
  const board = new Chess(fen)
  return board.moves({ square, verbose: true }).some(escape => {
    if (escape.lan === playedUci) return false
    board.move(escape)
    const safe = exchangeGain(board, escape.to) <= materialWon(escape)
    board.undo()
    return safe
  })
}

export function findSacrifice(move, line) {
  if (line[0] !== move.uci) return null
  const board = new Chess(move.before)
  const played = board.move(move.uci)
  // Pass the turn in the original position to measure pre-existing exposure.
  // An en passant target belongs only to the actual player to move.
  const previous = move.before.split(' ')
  previous[1] = board.turn()
  previous[3] = '-'
  const before = new Chess(previous.join(' '))
  const replies = board.moves({ verbose: true }).filter(reply => values[reply.captured] >= 3)
  let offer = null
  for (const take of replies) {
    board.move(take)
    const gain = materialWon(take) - materialWon(played) - bestCountercapture(board)
    board.undo()
    if (gain < 1 || (offer && gain <= offer.gain)) continue
    let originalSquare = take.to === played.to ? played.from : take.to
    // When castling, the rook also moved.
    if (played.isKingsideCastle() && take.to === 'f' + played.to[1]) originalSquare = 'h' + played.to[1]
    if (played.isQueensideCastle() && take.to === 'd' + played.to[1]) originalSquare = 'a' + played.to[1]
    const previousExposure = exchangeGain(before, originalSquare)
    if (gain <= previousExposure) {
      if (take.to !== played.to || !canSavePiece(move.before, played.from, move.uci)) continue
    }
    offer = { captureSan: take.san, square: take.to, gain }
  }
  return offer
}
