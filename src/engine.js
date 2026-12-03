import { Chess } from 'chess.js'
import { classify, isSacrifice, moveAccuracy, winChance } from './core.js'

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
  let evaluation
  const line = await exchange(engine, [
    position,
    `go depth ${depth}${move ? ` searchmoves ${move}` : ''}`
  ], /^bestmove\s/, signal, info => {
    const score = /^info depth \d+ .*?\bscore (cp|mate) (-?\d+) (.*)$/.exec(info)
    if (!score || /\b(?:lowerbound|upperbound)\b/.test(score[3])) return
    const pv = /\bpv (.+)$/.exec(score[3])
    if (pv) evaluation = { [score[1]]: Number(score[2]), pv: pv[1].trim().split(/\s+/) }
  })
  const best = line.split(/\s+/)[1]
  if (!evaluation || evaluation.pv[0] !== best) {
    throw new Error('Stockfish returned an incomplete evaluation.')
  }
  return { ...evaluation, best }
}

export async function analyzeGame(game, engine, { depth = 13, signal, onMove = () => {} } = {}) {
  await exchange(engine, ['uci'], /^uciok$/, signal)
  await exchange(engine, ['setoption name Hash value 16', 'ucinewgame', 'isready'], /^readyok$/, signal)
  const history = []
  const rows = []
  for (const move of game.moves) {
    const position = `position fen ${game.start}${history.length ? ' moves ' + history.join(' ') : ''}`
    const best = await search(engine, position, depth, signal)
    const played = best.best === move.uci ? best : await search(engine, position, depth, signal, move.uci)
    const chance = winChance(played)
    const bestChance = winChance(best)
    const loss = Math.max(0, bestChance - chance)
    const sacrifice = chance >= 45 && isSacrifice(move, played.pv)
    const row = {
      ...move,
      rating: classify(loss, best.best === move.uci, sacrifice),
      accuracy: moveAccuracy(loss),
      loss,
      bestSan: new Chess(move.before).move(best.best).san,
      evaluation: played.cp !== undefined ? { cp: played.cp } : { mate: played.mate }
    }
    rows.push(row)
    history.push(move.uci)
    onMove(row, rows.length)
  }
  return rows
}
