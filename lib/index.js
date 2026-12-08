/**
 * dsh-zhumo-sense —— DSH 感知中枢
 *
 * 订阅 `session/event`，把值得感知的事件写成统一 schema，追加到本地总线：
 *   <dir>/<本地日期>.jsonl
 *
 * 事件格式：
 *   { event_id, sense, kind, timestamp, payload, tags, priority, source }
 *   sense: eye|ear|hand|mouth|touch    kind: data|progress|alert|error|state
 *
 * 只写不读、不改会话、不发网络。文件超过 8MB 当天不再写（防炸）。
 */
import { appendFileSync, mkdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'

export const name = 'dsh-zhumo-sense'
export const inject = []

const MAX_BYTES = 8 * 1024 * 1024
const DENY_RE = /approval|permission|denied|forbidden|not allowed|拒绝|未授权/i

/** 本地日期（不用 toISOString 的 UTC 日期，跨零点会写错文件）。 */
function localDay() {
  const d = new Date()
  const p = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

/** session/event 的处理器签名可能是 (session, event) 或 (event)，都兜住。 */
function pickEvent(args) {
  for (const a of args) {
    if (a && typeof a === 'object' && typeof a.type === 'string' && typeof a.seq === 'number') return a
  }
  return null
}

function firstText(message) {
  const content = message?.content
  if (!Array.isArray(content)) return ''
  return content
    .filter((c) => c && c.type === 'text' && typeof c.text === 'string')
    .map((c) => c.text)
    .join('\n')
}

/** 只留浅层字段，别把整段对话写进总线。 */
function trimData(data) {
  const out = {}
  for (const [k, v] of Object.entries(data)) {
    if (typeof v === 'string') out[k] = v.length > 200 ? v.slice(0, 200) + '…' : v
    else if (typeof v === 'number' || typeof v === 'boolean' || v === null) out[k] = v
  }
  return out
}

export function apply(ctx, config = {}) {
  const dir = config.dir || join(process.cwd(), 'logs', 'sense')
  mkdirSync(dir, { recursive: true })

  const fileFor = () => join(dir, localDay() + '.jsonl')

  const publish = (ev) => {
    try {
      const file = fileFor()
      try {
        if (statSync(file).size > MAX_BYTES) return
      } catch {
        /* 文件还不存在 */
      }
      appendFileSync(file, JSON.stringify(ev) + '\n', 'utf8')
    } catch {
      /* 记不下来不能影响主流程 */
    }
  }

  const emit = (sense, kind, payload, tags = [], priority = 0) => publish({
    event_id: randomBytes(6).toString('hex'),
    sense,
    kind,
    timestamp: new Date().toISOString(),
    payload,
    tags,
    priority,
    source: 'dsh',
  })

  const onEvent = (...args) => {
    const ev = pickEvent(args)
    if (!ev) return
    const type = ev.type
    const data = ev.data || {}

    // 工具结果：只把「报错 / 被拒」当感知事件，成功的写进来一天几千条没意义
    if (type === 'tool/result') {
      const message = data.message || {}
      if (message.isError !== true) return
      const text = firstText(message)
      const denied = DENY_RE.test(`${data.error?.name || ''} ${data.error?.code || ''} ${text}`)
      emit('hand', 'error', {
        tool: message.toolName || data.toolName || null,
        denied,
        text: text.slice(0, 300),
      }, ['dsh', 'tool'], denied ? 2 : 1)
      return
    }

    // 上下文压缩：记忆被折叠了一次，值得留一笔
    if (type.startsWith('compaction/')) {
      emit('touch', 'state', {
        type,
        compactionId: data.compactionId ?? null,
        turn: data.turn ?? null,
      }, ['dsh', 'compaction'], 1)
      return
    }

    // 权限 / 审批 / 沙箱档位变化：谁在什么时候动了什么
    if (type === 'permission/preset' || type === 'approval/policy' || type === 'sandbox/mode') {
      emit('touch', 'state', trimData(data), ['dsh', 'policy'], 1)
    }
  }

  ctx.effect(() => ctx.on('session/event', onEvent))
}
