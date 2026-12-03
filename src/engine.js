import { Chess } from 'chess.js'
import { findSacrifice, moveAccuracy, winChance } from './core.js'
import { canBeBrilliant, classify } from './ratings.js'

export const stockfishFile = 'stockfish-17.1-lite-single-03e3232.js'

function exchange(engine, commands, done, signal, onLine = () => {}) {
  return new Promise((resolve, reject) => {
    signal?.throwIfAborted()
    function finish(error, line) {
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
      engine.removeEventListener('message', message)
      engine.removeEventListener('error', failed)
      if (error) reject(error)
      else resolve(line)
    }
    const abort = () => finish(signal.reason)
    const failed = event => {
      const detail = event.message || 'The worker stopped unexpectedly.'
      finish(new Error(`Stockfish: ${detail}`))
    }
    const message = ({ data }) => {
      for (const line of String(data).trim().split('\n')) {
        if (done.test(line)) {
          finish(null, line)
          return
        }
        onLine(line)
      }
    }
    const timer = setTimeout(() => finish(new Error('Stockfish timed out.')), 60000)
    signal?.addEventListener('abort', abort, { once: true })
    engine.addEventListener('message', message)
    engine.addEventListener('error', failed)
    for (const command of commands) engine.postMessage(command)
  })
}

async function search(engine, position, depth, signal, move) {
  // Keep only exact scores at the requested final depth. MultiPV reports
  // several depths/ranks before bestmove; scores from different depths cannot be compared.
  const candidates = []
  const line = await exchange(engine, [
    position,
    `go depth ${depth}${move ? ` searchmoves ${move}` : ''}`
  ], /^bestmove\s/, signal, info => {
    const score = /^info depth (\d+) .*?\bmultipv (\d+) score (cp|mate) (-?\d+) (.*)$/.exec(info)
    if (!score || Number(score[1]) !== depth || /\b(?:lowerbound|upperbound)\b/.test(score[5])) return
    const pv = /\bpv (.+)$/.exec(score[5])
    if (pv) candidates[Number(score[2]) - 1] = { [score[3]]: Number(score[4]), pv: pv[1].trim().split(/\s+/) }
  })
  const best = line.split(/\s+/)[1]
  if (candidates[0]?.pv[0] !== best || (move && best !== move)) {
    throw new Error('Stockfish returned an incomplete evaluation.')
  }
  return candidates
}

export async function analyzeGame(game, engine, { depth = 13, signal, onMove = () => {} } = {}) {
  await exchange(engine, ['uci'], /^uciok$/, signal)
  await exchange(engine, ['setoption name Hash value 16', 'setoption name MultiPV value 2', 'ucinewgame', 'isready'], /^readyok$/, signal)
  const history = []
  const rows = []
  for (const move of game.moves) {
    const position = `position fen ${game.start}${history.length ? ' moves ' + history.join(' ') : ''}`
    const board = new Chess(move.before)
    const candidates = await search(engine, position, depth, signal)
    const [best, alternative] = candidates
    if (!alternative && board.moves().length > 1) {
      throw new Error('Stockfish did not return the second candidate.')
    }
    const played = candidates.find(line => line.pv[0] === move.uci) ??
      (await search(engine, position, depth, signal, move.uci))[0]
    const playedChance = winChance(played)
    const bestChance = winChance(best)
    const alternativeChance = alternative ? winChance(alternative) : null
    const loss = Math.max(0, bestChance - playedChance)
    const isBest = best.pv[0] === move.uci
    const otherChance = isBest ? alternativeChance : bestChance
    const sacrifice = canBeBrilliant(loss, playedChance, otherChance) ? findSacrifice(move, played.pv) : null
    const previous = rows.at(-1)
    const opponentLoss = previous?.loss ?? null
    const opportunityGain = previous ? Math.max(0, bestChance - (100 - previous.bestChance)) : null
    const rating = classify({
      isBest, bestChance, alternativeChance, loss, sacrifice, opponentLoss, opportunityGain
    })
    const row = {
      ...move, rating, sacrifice, loss, bestChance, playedChance, alternativeChance, opponentLoss, opportunityGain,
      accuracy: moveAccuracy(loss),
      bestSan: board.move(best.pv[0]).san,
      alternativeSan: alternative ? new Chess(move.before).move(alternative.pv[0]).san : null,
      evaluation: played.cp !== undefined ? { cp: played.cp } : { mate: played.mate }
    }
    rows.push(row)
    history.push(move.uci)
    onMove(row, rows.length)
  }
  return rows
}
