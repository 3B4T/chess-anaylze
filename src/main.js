import { Chess } from 'chess.js'
import { parseGames, summarize } from './core.js'
import { analyzeGame, stockfishFile } from './engine.js'
import './style.css'

const element = id => document.getElementById(id)
const board = element('board')
const gameSelect = element('games')
const status = element('status')
const progress = element('progress')
const analyze = element('analyze')
const error = element('error')
const moveList = element('moves')
const symbols = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' }
const pieceNames = { k: '王', q: '后', r: '车', b: '象', n: '马', p: '兵' }
const sample = '[Event "示例 · 愚人杀"]\n[White "白方"]\n[Black "黑方"]\n[Result "0-1"]\n\n1. f3 e5 2. g4 Qh4# 0-1'
let games = []
let game
let rows = []
let ply = 0
let flipped = false
let active
let importVersion = 0

function player(color) {
  return (color === 'w' ? game?.tags.White : game?.tags.Black) || (color === 'w' ? '白方' : '黑方')
}

function showBoard() {
  const move = game?.moves[ply - 1]
  const position = new Chess(move?.after ?? game?.start)
  const squares = position.board().flat()
  if (flipped) squares.reverse()
  const files = flipped ? 'hgfedcba' : 'abcdefgh'
  const ranks = flipped ? '12345678' : '87654321'
  const grid = document.createDocumentFragment()
  squares.forEach((piece, index) => {
    const row = Math.floor(index / 8)
    const col = index % 8
    const square = files[col] + ranks[row]
    const cell = document.createElement('div')
    cell.className = `square ${(row + col) % 2 ? 'dark' : 'light'}`
    if (square === move?.from || square === move?.to) cell.classList.add('played')
    if (piece) {
      const shape = document.createElement('span')
      shape.className = `piece ${piece.color}`
      shape.textContent = symbols[piece.type]
      cell.title = square + ' ' + (piece.color === 'w' ? '白' : '黑') + pieceNames[piece.type]
      cell.append(shape)
    }
    for (const [visible, value, type] of [[col === 0, ranks[row], 'rank'], [row === 7, files[col], 'file']]) {
      if (!visible) continue
      const coordinate = document.createElement('small')
      coordinate.className = type
      coordinate.textContent = value
      cell.append(coordinate)
    }
    grid.append(cell)
  })
  board.replaceChildren(grid)
  board.setAttribute('aria-label', move ? `走完 ${moveLabel(move)} 后的棋盘` : '初始棋盘')
  element('top-player').textContent = player(flipped ? 'w' : 'b')
  element('bottom-player').textContent = player(flipped ? 'b' : 'w')
  element('top-player').previousElementSibling.className = flipped ? 'dot white' : 'dot black'
  element('bottom-player').previousElementSibling.className = flipped ? 'dot black' : 'dot white'
}

function moveLabel(move) {
  return `${move.number}${move.color === 'w' ? '.' : '…'} ${move.san}`
}

function showPosition() {
  showBoard()
  const move = game?.moves[ply - 1]
  element('position').textContent = move ? moveLabel(move) : '初始局面'
  element('first').disabled = element('previous').disabled = ply === 0
  element('next').disabled = element('last').disabled = ply >= (game?.moves.length ?? 0)
  for (const [index, item] of Array.from(moveList.children).entries()) {
    const button = item.firstElementChild
    button.setAttribute('aria-current', index + 1 === ply ? 'step' : 'false')
  }
  const detail = element('detail')
  const row = rows[ply - 1]
  detail.hidden = !row
  if (row) {
    const score = row.evaluation.mate !== undefined
      ? `M${row.evaluation.mate > 0 ? '+' : ''}${row.evaluation.mate}`
      : (row.evaluation.cp / 100).toFixed(2)
    detail.textContent = `${row.rating} · 推荐 ${row.bestSan} · ${row.color === 'w' ? '白' : '黑'}方视角 ${score} · 胜率损失 ${row.loss.toFixed(1)} 个百分点`
  }
}

function seek(position) {
  ply = Math.max(0, Math.min(position, game?.moves.length ?? 0))
  showPosition()
  if (ply) moveList.children[ply - 1]?.scrollIntoView({ block: 'nearest', container: 'nearest' })
}

function showMoves() {
  const items = (game?.moves ?? []).map((move, index) => {
    const item = document.createElement('li')
    const button = document.createElement('button')
    const label = document.createElement('span')
    const rating = document.createElement('span')
    button.type = 'button'
    label.textContent = moveLabel(move)
    rating.className = 'rating'
    button.append(label, rating)
    button.addEventListener('click', () => seek(index + 1))
    item.append(button)
    return item
  })
  moveList.replaceChildren(...items)
}

function showAccuracy(results = []) {
  const accuracy = summarize(results)
  for (const [side, id] of [['w', 'white-accuracy'], ['b', 'black-accuracy']]) {
    element(id).textContent = accuracy[side] === null ? '—' : `${accuracy[side].toFixed(1)}%`
  }
}

function cancel() {
  const task = active
  active = undefined
  task?.controller.abort()
  task?.worker.terminate()
  analyze.textContent = '开始分析'
}

function selectGame() {
  cancel()
  game = games[Number(gameSelect.value)]
  rows = []
  ply = 0
  showAccuracy()
  showMoves()
  showPosition()
  progress.hidden = true
  analyze.disabled = false
  status.textContent = `已导入 · ${game.moves.length} 步`
}

function showError(message = '') {
  error.textContent = message
  error.hidden = !message
}

function importPgn(text) {
  try {
    const parsed = parseGames(text)
    games = parsed
    gameSelect.replaceChildren(...games.map(({ tags }, index) => {
      const name = [tags.White, tags.Black].filter(Boolean).join(' — ') || tags.Event || '未命名棋局'
      return new Option(`${index + 1}. ${name}`, String(index))
    }))
    element('game-picker').hidden = games.length < 2
    selectGame()
    showError()
  } catch (cause) {
    showError(cause.message)
  }
}

analyze.addEventListener('click', async () => {
  if (active) {
    cancel()
    status.textContent = '分析已取消。'
    progress.hidden = true
    return
  }
  if (!game) return
  rows = []
  showAccuracy()
  showMoves()
  showPosition()
  progress.hidden = false
  progress.max = game.moves.length
  progress.value = 0
  status.textContent = '正在启动 Stockfish…'
  analyze.textContent = '取消分析'
  let task
  try {
    const worker = new Worker(import.meta.env.BASE_URL + 'engine/' + stockfishFile)
    task = { worker, controller: new AbortController() }
    active = task
    const results = await analyzeGame(game, worker, {
      signal: task.controller.signal,
      onMove(row, count) {
        rows.push(row)
        const rating = moveList.children[count - 1].querySelector('.rating')
        rating.textContent = row.rating
        rating.dataset.rating = row.rating
        progress.value = count
        status.textContent = `正在分析 ${count} / ${game.moves.length}`
        if (ply === count) showPosition()
      }
    })
    showAccuracy(results)
    status.textContent = `分析完成 · ${results.length} 步`
  } catch (cause) {
    if (task && active !== task) return
    status.textContent = `分析失败。 ${cause.message}`
    progress.hidden = true
  } finally {
    task?.worker.terminate()
    if (!task || active === task) {
      active = undefined
      analyze.textContent = '开始分析'
    }
  }
})

element('import-form').addEventListener('submit', event => {
  event.preventDefault()
  importVersion++
  importPgn(element('pgn').value)
})
element('file').addEventListener('change', async event => {
  const file = event.target.files[0]
  event.target.value = ''
  if (!file) return
  const version = ++importVersion
  if (file.size > 5 * 1024 * 1024) {
    showError('PGN 文件需小于 5 MB。')
    return
  }
  try {
    const text = await file.text()
    if (version !== importVersion) return
    element('pgn').value = text
    importPgn(text)
  } catch {
    if (version === importVersion) showError('无法读取棋谱文件。')
  }
})
element('sample').addEventListener('click', () => {
  importVersion++
  element('pgn').value = sample
  importPgn(sample)
})
gameSelect.addEventListener('change', selectGame)
element('first').addEventListener('click', () => seek(0))
element('previous').addEventListener('click', () => seek(ply - 1))
element('next').addEventListener('click', () => seek(ply + 1))
element('last').addEventListener('click', () => seek(game.moves.length))
element('flip').addEventListener('click', () => {
  flipped = !flipped
  showBoard()
})
document.addEventListener('keydown', event => {
  if (!game || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey ||
    event.target.closest('input, textarea, select, [contenteditable]')) return
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault()
    seek(ply + (event.key === 'ArrowLeft' ? -1 : 1))
  }
})
showPosition()
