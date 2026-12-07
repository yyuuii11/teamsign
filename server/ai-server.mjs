/**
 * 组迹 AI 项目智能分析 · 轻量代理服务（零依赖，Node 内置模块）
 *
 * 职责：
 * - 安全保存 API Key（server/.env，不入 Git、不下发前端）
 * - 校验前端传入的项目摘要数据（结构 + 长度）
 * - 双层限流：每 IP 每分钟 3 次 + 全局每分钟 10 次（内存滑动窗口）
 * - 调用智谱 GLM（OpenAI 兼容接口），超时 15s、限制输出 token
 * - 错误分类返回，绝不把上游 Key/内部信息泄露给前端
 *
 * 运行：node server/ai-server.mjs（先复制 .env.example 为 .env 并填 Key）
 */

import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

/* ---------- 配置加载 ---------- */
function loadEnv() {
  const env = {}
  try {
    const raw = fs.readFileSync(path.join(__dirname, '.env'), 'utf8')
    raw.split(/\r?\n/).forEach((line) => {
      const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
      if (match) env[match[1]] = match[2]
    })
  } catch {
    // .env 不存在：启动后仍可运行，但真实调用会返回未配置错误
  }
  return env
}

const ENV = { ...process.env, ...loadEnv() } // .env 文件优先，其次进程环境变量
const GLM_API_KEY = ENV.GLM_API_KEY || ''
const AI_MODEL = ENV.AI_MODEL || 'glm-4.7-flash'
const PORT = Number(ENV.PORT || 8787)
// 监听地址：公网部署必须在 .env 设 HOST=127.0.0.1，仅允许 Nginx 本机反代访问；默认开发环境监听全部网卡
const HOST = ENV.HOST || '0.0.0.0'
const AI_MOCK = ENV.AI_MOCK === '1'
const GLM_ENDPOINT = 'https://open.bigmodel.cn/api/paas/v4/chat/completions'

const MAX_BODY_BYTES = 16 * 1024 // 请求体上限 16KB
const MAX_OUTPUT_TOKENS = 900 // 限制输出 token，控制成本
const UPSTREAM_TIMEOUT_MS = 60 * 1000 // 真实模型生成结构化报告可能较慢，超时放宽到 60s
const RATE_PER_IP = 3 // 每 IP 每分钟
const RATE_GLOBAL = 10 // 全局每分钟
const MAX_CONCURRENT = Number(ENV.MAX_CONCURRENT || 3) // 同时进行的模型请求上限
const AI_DAILY_LIMIT = Number(ENV.AI_DAILY_LIMIT || 60) // 每日分析次数上限（防展示期间费用失控，0=不限制）
const CORS_ORIGIN = ENV.CORS_ORIGIN || '*' // 允许跨域的来源：本地开发用 *，公网部署必须改为站点域名

/* ---------- 并发计数：限制同时调用模型的请求数 ---------- */
let inflight = 0

/* ---------- 每日调用计数（内存，跨天自动清零，重启即清零） ---------- */
let dailyUsage = { date: '', count: 0 }

function dailyLimitReached() {
  if (AI_DAILY_LIMIT <= 0) return false
  const today = new Date().toISOString().slice(0, 10)
  if (dailyUsage.date !== today) {
    dailyUsage = { date: today, count: 0 }
    return false
  }
  return dailyUsage.count >= AI_DAILY_LIMIT
}

function recordDailyUsage() {
  const today = new Date().toISOString().slice(0, 10)
  if (dailyUsage.date !== today) dailyUsage = { date: today, count: 0 }
  dailyUsage.count += 1
}

/* ---------- 简单滑动窗口限流（内存，重启即清零） ---------- */
const ipHits = new Map() // ip -> [timestamp...]
let globalHits = []

function rateLimited(ip) {
  const now = Date.now()
  const windowStart = now - 60 * 1000

  globalHits = globalHits.filter((t) => t > windowStart)
  if (globalHits.length >= RATE_GLOBAL) return true

  const hits = (ipHits.get(ip) || []).filter((t) => t > windowStart)
  if (hits.length >= RATE_PER_IP) return true

  hits.push(now)
  ipHits.set(ip, hits)
  globalHits.push(now)

  // 防止 Map 无限增长
  if (ipHits.size > 1000) ipHits.clear()
  return false
}

/* ---------- 请求体解析与校验 ---------- */
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        req.pause() // 停止读取，由外层发送 413 响应后再关闭连接
        reject(new Error('payload_too_large'))
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

/* ---------- 校验前端传入的项目摘要：只接受结构化白名单字段 ---------- */
function validateSummary(summary) {
  if (!summary || typeof summary !== 'object' || Array.isArray(summary)) return '缺少项目数据'
  if (typeof summary.name !== 'string' || summary.name.length > 60) return '项目名称无效'
  if (!Array.isArray(summary.tasks) || summary.tasks.length > 200) return '任务数据无效'

  for (const task of summary.tasks) {
    if (!task || typeof task !== 'object') return '任务数据无效'
    if (typeof task.name !== 'string' || task.name.length > 60) return '任务名称无效'
    if (task.status && !['todo', 'doing', 'done'].includes(task.status)) return '任务状态无效'
    if (task.priority && !['high', 'medium', 'low'].includes(task.priority)) return '任务优先级无效'
    if (task.dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(task.dueDate)) return '截止日期无效'
    if (task.id !== undefined && (typeof task.id !== 'string' || task.id.length > 40)) return '任务标识无效'
    if (task.riskLevel !== undefined && !['overdue', 'today', 'soon'].includes(task.riskLevel)) return '任务风险标记无效'
    if (task.riskDays !== undefined && !Number.isFinite(task.riskDays)) return '任务风险天数无效'
  }

  if (!Array.isArray(summary.members) || summary.members.length > 100) return '成员数据无效'
  for (const member of summary.members) {
    if (!member || typeof member.name !== 'string' || member.name.length > 30) return '成员姓名无效'
  }
  return null
}

/* ---------- 模型输出解析：提取并校验结构化 JSON，清洗任务引用 ---------- */
const SEVERITIES = ['high', 'medium', 'low']
const BALANCES = ['balanced', 'uneven', 'unknown']

/** 把模型给的 taskId/任务名解析回清单里的真实任务 id，找不到返回 null（即视为编造，丢弃） */
function resolveTaskRef(ref, tasks) {
  if (typeof ref !== 'string' || !ref) return null
  const byId = tasks.find((task) => task.id === ref)
  if (byId) return byId.id
  const byName = tasks.find((task) => task.name === ref)
  if (byName) return byName.id
  return null
}

function cleanText(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

/** 清洗 risks / priorities：丢弃引用了不存在任务的条目，绝不透传编造内容 */
function cleanRefList(list, tasks, withSeverity) {
  if (!Array.isArray(list)) return []
  const out = []
  for (const item of list) {
    if (!item || typeof item !== 'object') continue
    const taskId = resolveTaskRef(item.taskId ?? item.task_id ?? item.taskName ?? item.task, tasks)
    const reason = cleanText(item.reason, 200)
    if (!taskId || !reason) continue
    const entry = { taskId, reason }
    if (withSeverity) {
      entry.severity = SEVERITIES.includes(item.severity) ? item.severity : 'medium'
    }
    out.push(entry)
    if (out.length >= 8) break
  }
  return out
}

/**
 * 从模型原始输出中解析结构化报告：
 * - 兼容模型偶尔包裹的 ```json 代码块
 * - summary 缺失或 JSON 无法解析 → 返回 null（由调用方降级为纯文本展示）
 * - 其余字段结构异常时安全置空，不编造
 */
function parseModelReport(raw, tasks) {
  let text = String(raw ?? '').trim()
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i)
  if (fence) text = fence[1].trim()

  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start === -1 || end <= start) return null

  let data
  try {
    data = JSON.parse(text.slice(start, end + 1))
  } catch {
    return null
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null

  const summary = cleanText(data.summary, 600)
  if (!summary) return null

  let workload = { analysis: '', balance: 'unknown' }
  if (typeof data.workload === 'string') {
    workload.analysis = cleanText(data.workload, 400)
  } else if (data.workload && typeof data.workload === 'object') {
    workload.analysis = cleanText(data.workload.analysis, 400)
    workload.balance = BALANCES.includes(data.workload.balance) ? data.workload.balance : 'unknown'
  }

  const suggestions = Array.isArray(data.suggestions)
    ? data.suggestions
        .filter((item) => typeof item === 'string' && item.trim())
        .map((item) => item.trim().slice(0, 200))
        .slice(0, 6)
    : []

  return {
    summary,
    risks: cleanRefList(data.risks, tasks, true),
    workload,
    priorities: cleanRefList(data.priorities, tasks, false),
    suggestions,
  }
}

/* ---------- Prompt 组装（服务端统一控制，防编造，要求结构化 JSON） ---------- */
function buildPrompt(summary) {
  const system = [
    '你是大学生小组协作工具「组迹」的项目管理分析助手。',
    '用户会提供一份项目任务清单摘要（JSON），其中每项任务都有唯一 id。',
    '请基于且仅基于这份清单输出分析，并严格按以下 JSON 结构返回，不要输出 JSON 以外的任何内容（不要 Markdown 代码块、不要解释文字）：',
    '{',
    '  "summary": "整体进度概况，2-3 句话",',
    '  "risks": [{ "taskId": "清单中的任务 id", "reason": "风险原因（引用真实数据，如逾期天数）", "severity": "high 或 medium 或 low" }],',
    '  "workload": { "analysis": "成员任务分布与均衡分析，2-4 句话", "balance": "balanced 或 uneven 或 unknown" },',
    '  "priorities": [{ "taskId": "清单中的任务 id", "reason": "为什么需要优先处理" }],',
    '  "suggestions": ["具体可执行的调整建议，每条关联清单中的真实任务或成员"]',
    '}',
    '硬性要求：',
    '1. taskId 必须原样使用清单中存在的 id，严禁虚构任何任务、成员、日期或数字；',
    '2. risks 只包含确实存在风险的未完成任务（逾期 / 今日截止 / 临期 / 长期无进展），没有则返回空数组；',
    '3. suggestions 提供 2-4 条，必须具体可执行；',
    '4. 数据不足（如没有任务、只有一名成员）时必须如实说明无法判断，对应字段返回空数组并在 summary 或 workload.analysis 中说明，不得为了报告丰富而编造结论；',
    '5. 完成率、任务数、逾期天数等数字只能来自清单中的 stats 与任务数据，不得自行计算或修改；',
    '6. 只提出建议，不要表示会修改任何数据。',
  ].join('\n')

  const user = `今天日期：${new Date().toISOString().slice(0, 10)}\n项目摘要：\n${JSON.stringify(summary)}`
  return { system, user }
}

/* ---------- 调用智谱（OpenAI 兼容接口） ---------- */
async function callGLM(summary) {
  const { system, user } = buildPrompt(summary)

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS)

  let response
  try {
    response = await fetch(GLM_ENDPOINT, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${GLM_API_KEY}`,
      },
      body: JSON.stringify({
        model: AI_MODEL,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        temperature: 0.4,
        max_tokens: MAX_OUTPUT_TOKENS,
        // GLM-4.7 为混合思考模型：关闭深度思考，避免结构化报告生成过慢触发超时
        thinking: { type: 'disabled' },
      }),
      signal: controller.signal,
    })
  } catch (error) {
    clearTimeout(timer)
    if (error.name === 'AbortError') throw Object.assign(new Error('timeout'), { code: 'timeout' })
    throw Object.assign(new Error('network'), { code: 'network' })
  }
  clearTimeout(timer)

  if (!response.ok) {
    // 解析智谱错误响应体，区分「额度不足」与「限流」，给用户可行动的提示
    let errCode = ''
    let errMsg = ''
    try {
      const errBody = await response.json()
      errCode = String(errBody?.error?.code ?? '')
      errMsg = String(errBody?.error?.message ?? '')
    } catch {
      // 错误体不是 JSON 时按状态码处理
    }
    if (response.status === 401 || response.status === 403) {
      throw Object.assign(new Error('auth'), { code: 'auth' })
    }
    if (response.status === 429) {
      // 1113=余额/资源包不足，1304=今日调用次数达上限，其余 429（1302/1305 等）为限流
      if (errCode === '1113' || errCode === '1304' || /余额|欠费|资源包|次数限额|额度/.test(errMsg)) {
        throw Object.assign(new Error('quota'), { code: 'quota' })
      }
      throw Object.assign(new Error('rate limited'), { code: 'upstream_rate' })
    }
    if (/余额|欠费|资源包/.test(errMsg)) {
      throw Object.assign(new Error('quota'), { code: 'quota' })
    }
    throw Object.assign(new Error(`upstream ${response.status}`), { code: 'upstream' })
  }

  const data = await response.json()
  const content = data?.choices?.[0]?.message?.content
  if (typeof content !== 'string' || !content.trim()) {
    throw Object.assign(new Error('empty content'), { code: 'empty' })
  }
  return content.trim()
}

/* ---------- 联调模式：返回结构化模拟报告（明确标注，绝不冒充真实结果） ---------- */
function mockReport(summary) {
  const tasks = summary.tasks || []
  const members = summary.members || []
  const stats = summary.stats || {}
  const riskTasks = tasks.filter((task) => task.riskLevel)
  const activeTasks = tasks.filter((task) => task.status === 'doing')
  const todoTasks = tasks.filter((task) => task.status === 'todo')

  const riskReason = (task) => {
    if (task.riskLevel === 'overdue') {
      return `已逾期 ${Math.abs(task.riskDays ?? 0)} 天仍未完成，任务拖延会拖累整体进度（模拟分析）。`
    }
    if (task.riskLevel === 'today') {
      return '任务今日截止，需要尽快确认当前进展并收尾（模拟分析）。'
    }
    return `任务将在 ${task.riskDays ?? 3} 天内截止，建议提前安排时间（模拟分析）。`
  }

  let workloadAnalysis = '当前没有成员数据，无法分析负荷分布（模拟分析）。'
  if (members.length === 1) {
    workloadAnalysis = `当前仅 ${members[0].name} 一名成员承担全部 ${members[0].taskCount} 项任务，不存在成员间负荷均衡问题（模拟分析）。`
  } else if (members.length > 1) {
    workloadAnalysis = `${members.map((m) => `${m.name} 负责 ${m.taskCount} 项`).join('；')}（模拟分析）。`
  }

  // 优先级池去重：同一任务只出现一次（逾期/今日截止 → 进行中 → 待办）
  const priorityPool = []
  const seenPriority = new Set()
  for (const task of [
    ...riskTasks.filter((task) => task.riskLevel === 'overdue' || task.riskLevel === 'today'),
    ...activeTasks,
    ...todoTasks,
  ]) {
    if (seenPriority.has(task.id)) continue
    seenPriority.add(task.id)
    priorityPool.push(task)
    if (priorityPool.length >= 3) break
  }

  return {
    summary: `【模拟数据】项目「${summary.name}」共 ${stats.total ?? tasks.length} 项任务，完成率 ${stats.rate ?? 0}%。当前逾期 ${stats.overdue ?? 0} 项、今日截止 ${stats.today ?? 0} 项、临期 ${stats.soon ?? 0} 项。${tasks.length === 0 ? '项目暂无任务数据，无法进行深入分析。' : ''}`,
    risks: riskTasks.map((task) => ({
      taskId: task.id,
      severity: task.riskLevel === 'soon' ? 'medium' : 'high',
      reason: riskReason(task),
    })),
    workload: {
      analysis: workloadAnalysis,
      balance: members.length < 2 ? 'unknown' : 'balanced',
    },
    priorities: priorityPool.map((task) => ({
      taskId: task.id,
      reason:
        task.riskLevel === 'overdue' || task.riskLevel === 'today'
          ? '存在逾期或今日截止风险，应最优先处理（模拟分析）。'
          : task.status === 'doing'
            ? '任务正在进行中，优先收尾可以降低切换成本（模拟分析）。'
            : '待办任务可在当前阶段安排启动（模拟分析）。',
    })),
    suggestions: [
      '建议每天固定时间同步一次进行中任务的进展，及时发现阻塞（模拟数据）。',
      '建议为逾期与临期任务重新评估截止日期，必要时调整负责人（模拟数据）。',
      '建议将大任务拆分为更小的子任务，便于跟踪与验收（模拟数据）。',
    ],
  }
}

/* ---------- HTTP 服务 ---------- */
function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': CORS_ORIGIN, // 通过 .env 的 CORS_ORIGIN 配置，公网部署必须收紧为站点域名
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  })
  res.end(JSON.stringify(payload))
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    sendJson(res, 204, {})
    return
  }

  const ip = req.socket.remoteAddress || 'unknown'

  if (req.url !== '/api/ai/analyze' || req.method !== 'POST') {
    sendJson(res, 404, { ok: false, code: 'not_found', message: '接口不存在' })
    return
  }

  if (rateLimited(ip)) {
    sendJson(res, 429, { ok: false, code: 'rate_limit', message: '请求过于频繁，请一分钟后再试' })
    return
  }

  if (dailyLimitReached()) {
    sendJson(res, 429, {
      ok: false,
      code: 'daily_limit',
      message: `今日 AI 分析次数已达上限（${AI_DAILY_LIMIT} 次），请明天再试或联系管理员调整`,
    })
    return
  }

  if (inflight >= MAX_CONCURRENT) {
    sendJson(res, 429, { ok: false, code: 'concurrent', message: '当前分析请求较多，请稍等几秒后重试' })
    return
  }

  if (!GLM_API_KEY && !AI_MOCK) {
    sendJson(res, 503, { ok: false, code: 'not_configured', message: 'AI 服务未配置 API Key，请联系管理员' })
    return
  }

  let body
  try {
    body = await readBody(req)
  } catch (error) {
    // 响应写完后由 Node 自动断开未读完的连接，客户端能拿到明确的 413 错误
    sendJson(res, 413, { ok: false, code: 'too_large', message: '请求数据超过限制' })
    return
  }

  let summary
  try {
    const parsed = JSON.parse(body)
    summary = parsed?.project
  } catch {
    sendJson(res, 400, { ok: false, code: 'bad_request', message: '请求数据格式不正确' })
    return
  }

  const invalid = validateSummary(summary)
  if (invalid) {
    sendJson(res, 400, { ok: false, code: 'bad_request', message: `项目数据校验失败：${invalid}` })
    return
  }

  try {
    if (AI_MOCK) {
      // 联调模式：返回结构化模拟报告，并带 mock 标记，前端会展示「模拟数据」徽标
      recordDailyUsage()
      sendJson(res, 200, { ok: true, report: mockReport(summary), model: 'mock', mock: true })
      return
    }

    inflight += 1
    try {
      recordDailyUsage()
      const raw = await callGLM(summary)
      const report = parseModelReport(raw, summary.tasks || [])
      if (report) {
        // 模型按要求返回了有效结构化 JSON
        sendJson(res, 200, { ok: true, report, model: AI_MODEL })
      } else {
        // 模型未返回有效结构：安全降级为纯文本展示，绝不前端拼凑分析内容
        sendJson(res, 200, { ok: true, degraded: true, content: raw, model: AI_MODEL })
      }
    } finally {
      inflight -= 1
    }
  } catch (error) {
    const code = error.code || 'server_error'
    const messages = {
      timeout: '分析超时（超过 60 秒），请稍后重试',
      network: 'AI 服务网络异常，无法连接模型平台，请稍后重试',
      upstream_rate: '模型调用触发限流，请一分钟后再试',
      quota: '模型额度不足或今日免费额度已用完，请检查智谱账户余额与额度',
      auth: 'AI 服务鉴权失败，请检查服务端 API Key 配置',
      upstream: '模型服务暂时不可用，请稍后重试',
      empty: '模型未返回有效内容，请重试',
      server_error: 'AI 服务内部错误，请稍后重试',
    }
    sendJson(res, 502, { ok: false, code, message: messages[code] || messages.server_error })
  }
})

server.listen(PORT, HOST, () => {
  console.log(`[ai-server] listening on http://${HOST}:${PORT}`)
  console.log(
    `[ai-server] model=${AI_MODEL} mock=${AI_MOCK} keyConfigured=${Boolean(GLM_API_KEY)} dailyLimit=${AI_DAILY_LIMIT || '无限制'} maxConcurrent=${MAX_CONCURRENT} cors=${CORS_ORIGIN}`
  )
})
