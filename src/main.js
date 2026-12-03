import { Chess } from 'chess.js'
import { parseGames, summarize } from './core.js'
import { analyzeGame } from './engine.js'
import { chessComRating, rawAnnotation } from './annotations.js'
import { createStockfishWorker } from './worker.js'
import './style.css'

const element = id => document.getElementById(id)
const pgn = element('pgn')
const board = element('board')
const gameSelect = element('games')
const status = element('status')
const progress = element('progress')
const analyze = element('analyze')
const error = element('error')
const moveList = element('moves')
const sourceSelect = element('rating-source')
const ratingLabels = [
  ['Brilliant', '妙手'], ['Great', '关键好棋'], ['Best', '最佳'],
  ['Mistake', '失误'], ['Miss', '错失机会'], ['Blunder', '严重失误'],
  ['Excellent', '优秀'], ['Good', '良好'], ['Inaccuracy', '不够精确']
]
const sourceExtras = { Unmarked: '未标注', Other: '其他标注' }
const annotationLabels = [...ratingLabels.slice(0, 6), ...Object.entries(sourceExtras)]
const symbols = { k: '♚', q: '♛', r: '♜', b: '♝', n: '♞', p: '♟' }
const pieceNames = { k: '王', q: '后', r: '车', b: '象', n: '马', p: '兵' }
const sample = '[Event "示例 · 愚人杀"]\n[White "白方"]\n[Black "黑方"]\n[Result "0-1"]\n\n1. f3 e5 2. g4 Qh4# 0-1'
let importedText
let games = []
let game
let rows = []
let analysisComplete = false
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
  const annotation = rawAnnotation(move)
  if (move && sourceSelect.value === 'chesscom') {
    const rating = chessComRating(move)
    detail.hidden = false
    detail.textContent = [sourceExtras[rating] ?? rating, annotation].filter(Boolean).join(' · ')
    return
  }
  detail.hidden = !row && !annotation
  if (!row) {
    detail.textContent = annotation
  } else {
    const score = row.evaluation.mate !== undefined
      ? `M${row.evaluation.mate > 0 ? '+' : ''}${row.evaluation.mate}`
      : (row.evaluation.cp / 100).toFixed(2)
    detail.textContent = `引擎估算 ${row.rating} · 推荐 ${row.bestSan} · ${row.color === 'w' ? '白' : '黑'}方视角 ${score} · 胜率损失 ${row.loss.toFixed(1)} 个百分点`
    let explanation
    if (row.sacrifice) {
      const { captureSan, square, gain } = row.sacrifice
      explanation = `对手可以走 ${captureSan}，在 ${square} 的交换中预计净得 ${gain} 兵值。`
    } else if (row.rating === 'Great') {
      const gap = row.bestChance - row.alternativeChance
      explanation = `次选 ${row.alternativeSan} 的估计胜率比最佳着法低 ${gap.toFixed(1)} 个百分点。`
    } else if (row.rating === 'Miss') {
      explanation = `对手上一步让本方的估计胜率增加了 ${row.opportunityGain.toFixed(1)} 个百分点。`
    }
    for (const message of [explanation, annotation].filter(Boolean)) {
      const line = document.createElement('p')
      line.textContent = message
      detail.append(line)
    }
  }
}

function seek(position) {
  ply = Math.max(0, Math.min(position, game?.moves.length ?? 0))
  showPosition()
  if (ply) moveList.children[ply - 1]?.scrollIntoView({ block: 'nearest', container: 'nearest' })
}

function showMoveRating(badge, index) {
  const imported = sourceSelect.value === 'chesscom'
  const rating = imported ? chessComRating(game.moves[index]) : rows[index]?.rating
  badge.textContent = sourceExtras[rating] ?? rating ?? ''
  if (rating) badge.dataset.rating = rating
  else delete badge.dataset.rating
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
    showMoveRating(rating, index)
    button.append(label, rating)
    button.addEventListener('click', () => seek(index + 1))
    item.append(button)
    return item
  })
  moveList.replaceChildren(...items)
}

function renderRatingSummary() {
  const imported = sourceSelect.value === 'chesscom'
  const results = imported ? game.moves : analysisComplete ? rows : []
  const labels = imported ? annotationLabels : ratingLabels
  const section = element('rating-summary')
  const body = element('rating-rows')
  body.replaceChildren()
  section.hidden = !results.length
  const totals = { w: 0, b: 0 }
  const groups = new Map(labels.map(([rating]) => [rating, { w: [], b: [] }]))
  results.forEach((move, index) => {
    const rating = imported ? chessComRating(move) : move.rating
    groups.get(rating)[move.color].push(index + 1)
    totals[move.color]++
  })
  element('white-total').textContent = String(totals.w)
  element('black-total').textContent = String(totals.b)
  if (!results.length) return

  element('rating-origin').textContent = imported ? 'Chess.com 棋谱标注' : '本地估算'
  element('annotation-key').hidden = !imported
  for (const [rating, name] of labels) {
    const counts = groups.get(rating)
    if (sourceExtras[rating] && !counts.w.length && !counts.b.length) continue
    const tr = body.insertRow()
    const label = document.createElement('th')
    label.scope = 'row'
    label.dataset.rating = rating
    label.textContent = sourceExtras[rating] ?? rating
    const translation = document.createElement('small')
    translation.textContent = name
    if (!sourceExtras[rating]) label.append(translation)
    tr.append(label)

    for (const color of ['w', 'b']) {
      const plies = counts[color]
      const count = document.createElement(plies.length ? 'button' : 'span')
      count.textContent = imported && rating === 'Best' ? '—' : String(plies.length)
      count.dataset.rating = rating
      count.dataset.color = color
      if (plies.length) {
        count.type = 'button'
        count.setAttribute('aria-label', `${color === 'w' ? '白方' : '黑方'} ${rating} 共 ${plies.length} 步，跳转到下一处`)
        count.addEventListener('click', () => seek(plies.find(index => index > ply) ?? plies[0]))
      }
      tr.insertCell().append(count)
    }
  }
}

function showReviewSummary(results = []) {
  analysisComplete = Boolean(results.length)
  renderRatingSummary()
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
  sourceSelect.value = 'engine'
  element('source-picker').hidden = !game?.moves.some(move => move.pgnNags?.length)
  const marked = element('marked-brilliants')
  marked.replaceChildren()
  for (const [index, move] of (game?.moves ?? []).entries()) {
    if (!move.pgnNags?.includes('$3')) continue
    const link = document.createElement('button')
    link.type = 'button'
    link.textContent = `棋谱标注 !! · ${moveLabel(move)}`
    link.addEventListener('click', () => seek(index + 1))
    marked.append(link)
  }
  marked.hidden = !marked.childElementCount
  rows = []
  ply = 0
  progress.hidden = true
  progress.value = 0
  showReviewSummary()
  showMoves()
  showPosition()

  const summary = element('game-summary')
  summary.hidden = !game
  summary.textContent = ''
  if (game) {
    const { Event, Result } = game.tags
    const pairing = `${player('w')} 对 ${player('b')}`
    summary.textContent = [Event && Event !== '?' ? Event : '', pairing, Result].filter(Boolean).join(' · ')
    status.textContent = `已导入 · ${game.moves.length} 个半回合`
  }
}

function showError(message = '') {
  error.textContent = message
  error.hidden = !message
  pgn.setAttribute('aria-invalid', String(Boolean(message)))
}

function discardImport() {
  importedText = undefined
  games = []
  gameSelect.replaceChildren()
  element('game-picker').hidden = true
  selectGame()
}

function updateDraft() {
  importVersion++
  if (pgn.value === importedText) return
  if (importedText !== undefined) discardImport()
  showError()
  analyze.disabled = !pgn.value.trim()
  status.textContent = analyze.disabled ? '请粘贴或上传 PGN 棋谱。' : '棋谱待导入，可直接开始分析。'
}

// Bind the selected game to the exact source displayed beside the analysis button.
function importDraft() {
  const text = pgn.value
  if (text === importedText) return true
  try {
    games = parseGames(text)
    importedText = text
    gameSelect.replaceChildren(...games.map(({ tags }, index) => {
      const name = [tags.White, tags.Black].filter(Boolean).join(' — ') || tags.Event || '未命名棋局'
      return new Option(`${index + 1}. ${name}`, String(index))
    }))
    element('game-picker').hidden = games.length < 2
    selectGame()
    analyze.disabled = false
    showError()
    return true
  } catch (cause) {
    discardImport()
    showError(`棋谱导入失败。 ${cause.message}`)
    status.textContent = '请检查棋谱后重试。'
    analyze.disabled = !text.trim()
    return false
  }
}

analyze.addEventListener('click', async () => {
  if (!importDraft()) return
  if (active) {
    cancel()
    status.textContent = `分析已取消 · ${rows.length} / ${game.moves.length} 个半回合`
    progress.hidden = true
    return
  }
  const selected = game
  rows = []
  showReviewSummary()
  showMoves()
  showPosition()
  progress.hidden = false
  progress.max = game.moves.length
  progress.value = 0
  status.textContent = '正在启动 Stockfish…'
  analyze.textContent = '取消分析'
  let task
  try {
    const worker = createStockfishWorker()
    task = { worker, controller: new AbortController() }
    active = task
    const results = await analyzeGame(selected, worker, {
      signal: task.controller.signal,
      onMove(row, count) {
        if (active !== task) return
        rows.push(row)
        const rating = moveList.children[count - 1].querySelector('.rating')
        showMoveRating(rating, count - 1)
        progress.value = count
        status.textContent = `正在分析 ${count} / ${selected.moves.length} 个半回合`
        if (ply === count) showPosition()
      }
    })
    if (active !== task) return
    showReviewSummary(results)
    status.textContent = `分析完成 · ${results.length} 个半回合`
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

pgn.addEventListener('input', updateDraft)

element('import-form').addEventListener('submit', event => {
  event.preventDefault()
  importVersion++
  importDraft()
})
element('file').addEventListener('change', async event => {
  const file = event.target.files[0]
  event.target.value = ''
  if (!file) return
  pgn.value = ''
  updateDraft()
  const version = importVersion
  if (file.size > 5 * 1024 * 1024) {
    showError('请选择不超过 5 MiB 的 PGN 文件。')
    return
  }
  try {
    status.textContent = '正在读取棋谱文件…'
    const text = await file.text()
    if (version !== importVersion) return
    pgn.value = text
    importDraft()
  } catch {
    if (version === importVersion) {
      showError('无法读取棋谱文件。')
      status.textContent = '请选择文件或粘贴 PGN。'
    }
  }
})
element('sample').addEventListener('click', () => {
  importVersion++
  pgn.value = sample
  importDraft()
})
gameSelect.addEventListener('change', selectGame)
sourceSelect.addEventListener('change', () => {
  renderRatingSummary()
  showMoves()
  showPosition()
})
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
