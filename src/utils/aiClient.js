/**
 * AI 项目智能分析 · 前端调用层
 *
 * - buildProjectSummary：把项目数据压缩成白名单摘要（只含任务名/状态/优先级/截止/负责人、
 *   成员名与任务量、统计数字），不包含项目简介、成果链接、交接原因等无关信息
 * - analyzeProject：POST /api/ai/analyze（开发环境由 Vite 代理到本地 Node 服务）
 * - 60 秒冷却：同一项目两次分析至少间隔一分钟，减少误触与滥用（服务端另有双层限流兜底）
 * - 只读取数据、不上传任何可修改数据的操作，AI 结果不会改动项目内容
 */

const AI_ENDPOINT = '/api/ai/analyze'
const COOLDOWN_MS = 60 * 1000
const SUMMARY_NAME_MAX = 60

/** 错误码 → 用户可读文案（与服务端错误分类一一对应） */
const ERROR_MESSAGES = {
  cooldown: '距离上次分析不足一分钟，请稍后再试',
  rate_limit: '请求过于频繁，请一分钟后再试',
  daily_limit: '今日 AI 分析次数已达上限，请明天再试或联系管理员',
  concurrent: '当前分析请求较多，请稍等几秒后重试',
  bad_request: '项目数据校验失败，请检查任务与成员信息',
  too_large: '项目数据过大，无法进行分析',
  not_configured: 'AI 服务尚未配置模型密钥，暂时无法使用',
  service_down: 'AI 分析服务未启动或暂时不可用，请确认已运行 AI 服务后重试',
  quota: '模型额度不足或今日免费额度已用完，请检查智谱账户余额与额度',
  timeout: '分析超时，请稍后重试',
  network: '网络连接异常，请检查网络后重试',
  upstream_rate: '模型调用达到限流，请一分钟后再试',
  auth: 'AI 服务鉴权失败，请联系管理员检查配置',
  upstream: '模型服务暂时不可用，请稍后重试',
  empty: '模型未返回有效内容，请重试',
  not_found: 'AI 接口不存在，请确认分析服务已启动',
  server_error: 'AI 服务内部错误，请稍后重试',
}

export function aiErrorMessage(code) {
  return ERROR_MESSAGES[code] || ERROR_MESSAGES.server_error
}

/** 截断过长文本，防止个别超长任务名撑爆请求 */
function truncate(text, max) {
  const str = String(text ?? '')
  return str.length > max ? `${str.slice(0, max)}…` : str
}

/**
 * 构建上传给 AI 的项目摘要（白名单字段，服务端会再做一次结构校验）：
 * - 任务：名称（截断 60 字）、状态、优先级、截止日期、负责人显示名
 * - 成员：在册成员姓名 + 当前负责任务数（历史成员不参与当前负荷统计）
 * - 统计：任务总数 / 各状态数量 / 完成率 / 逾期与临期数量
 */
export function buildProjectSummary(project, risks = []) {
  const tasks = project.tasks ?? []
  const members = project.members ?? []
  const formerMembers = project.formerMembers ?? []

  // 负责人显示名：在册成员优先，已退出的历史成员按历史记录显示，缺失显示「未分配」
  const nameById = new Map()
  for (const member of [...members, ...formerMembers]) {
    if (member?.id && member.name) nameById.set(member.id, member.name)
  }
  const nameOf = (id) => (id && nameById.get(id)) || '未分配'

  // 前端已计算好的风险标记：逾期天数等确定性指标由程序计算，AI 只负责解释，不得自行编数字
  const riskByTaskId = new Map()
  for (const item of risks) {
    if (item?.task?.id) riskByTaskId.set(item.task.id, { level: item.level, days: item.days })
  }

  const taskSummary = tasks.map((task) => {
    const risk = riskByTaskId.get(task.id)
    return {
      id: task.id,
      name: truncate(task.name, SUMMARY_NAME_MAX),
      status: task.status,
      priority: task.priority,
      dueDate: task.dueDate || '',
      assignee: nameOf(task.assigneeId),
      // 以下字段仅在存在风险时携带（JSON.stringify 会自动省略 undefined）
      riskLevel: risk?.level,
      riskDays: risk?.days,
    }
  })

  const memberSummary = members.map((member) => ({
    name: member.name,
    taskCount: tasks.filter((task) => task.assigneeId === member.id).length,
  }))

  const total = tasks.length
  const done = tasks.filter((task) => task.status === 'done').length
  const doing = tasks.filter((task) => task.status === 'doing').length
  const todo = tasks.filter((task) => task.status === 'todo').length

  return {
    name: truncate(project.name, SUMMARY_NAME_MAX),
    stats: {
      total,
      todo,
      doing,
      done,
      rate: total === 0 ? 0 : Math.round((done / total) * 100),
      overdue: risks.filter((item) => item.level === 'overdue').length,
      today: risks.filter((item) => item.level === 'today').length,
      soon: risks.filter((item) => item.level === 'soon').length,
    },
    tasks: taskSummary,
    members: memberSummary,
  }
}

/** 读取同一项目两次分析的冷却剩余时间（毫秒）；存储不可用时返回 0 不拦截 */
export function getCooldownRemainingMs(projectId) {
  try {
    const last = Number(localStorage.getItem(`ai_last_call_${projectId}`)) || 0
    return Math.max(0, last + COOLDOWN_MS - Date.now())
  } catch {
    return 0
  }
}

function markAnalysisDone(projectId) {
  try {
    localStorage.setItem(`ai_last_call_${projectId}`, String(Date.now()))
  } catch {
    // 存储不可用时跳过冷却标记，服务端限流仍然兜底
  }
}

/**
 * 调用 AI 分析接口。始终返回结构化结果，不抛异常：
 * - 成功（结构化报告）：{ ok: true, degraded: false, report, model, mock }
 * - 成功（模型未返回有效结构，降级为文本）：{ ok: true, degraded: true, content, model }
 * - 失败：{ ok: false, code, message }（message 已是可直接展示的中文文案）
 * 冷却只在成功后写入，失败可立即重试（频繁重试由服务端限流拦截）。
 */
export async function analyzeProject(projectId, summary) {
  const remaining = getCooldownRemainingMs(projectId)
  if (remaining > 0) {
    return {
      ok: false,
      code: 'cooldown',
      message: `距离上次分析不足一分钟，请约 ${Math.ceil(remaining / 1000)} 秒后再试`,
    }
  }

  let response
  try {
    response = await fetch(AI_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project: summary }),
    })
  } catch {
    return { ok: false, code: 'network', message: aiErrorMessage('network') }
  }

  let data = null
  try {
    data = await response.json()
  } catch {
    // 非 JSON 响应（如代理层错误页），按服务错误处理
  }

  if (!response.ok || !data?.ok) {
    let code
    if (data?.code) {
      // 服务端返回了结构化错误（timeout / quota / auth 等分类）
      code = data.code
    } else if (!data && response.status >= 500) {
      // 非 JSON 响应 + 5xx：多为代理层报错，即 AI 服务未启动或不可达
      code = 'service_down'
    } else if (response.status === 404) {
      code = 'not_found'
    } else {
      code = 'server_error'
    }
    return { ok: false, code, message: data?.message || aiErrorMessage(code) }
  }

  markAnalysisDone(projectId)
  return {
    ok: true,
    degraded: Boolean(data.degraded),
    report: data.report || null,
    content: typeof data.content === 'string' ? data.content : '',
    model: data.model || '',
    mock: Boolean(data.mock),
  }
}

/**
 * 把结构化分析报告组装为可复制的纯文本。
 * 全部数据来自前端真实摘要与服务端清洗过的报告，不添加任何编造内容。
 */
export function buildReportText(summary, analysis) {
  if (!summary || !analysis) return ''
  const stats = summary.stats
  const lines = []
  const title = (text) => {
    lines.push('', `【${text}】`)
  }

  lines.push(`AI 项目智能分析 · ${summary.name}`)
  lines.push(
    `数据概览：共 ${stats.total} 项任务，已完成 ${stats.done}、进行中 ${stats.doing}、待办 ${stats.todo}，完成率 ${stats.rate}%；逾期 ${stats.overdue} 项、今日截止 ${stats.today} 项、临期 ${stats.soon} 项。`
  )

  if (analysis.degraded || !analysis.report) {
    lines.push('', '【分析结果】', analysis.content || '（无内容）')
  } else {
    const report = analysis.report
    const taskName = (taskId) => {
      const task = summary.tasks.find((item) => item.id === taskId)
      return task ? `「${task.name}」` : ''
    }

    title('整体概况')
    lines.push(report.summary)

    title('关键风险')
    if (report.risks.length) {
      report.risks.forEach((item, index) => {
        lines.push(`${index + 1}. ${taskName(item.taskId) || '（未知任务）'}：${item.reason}`)
      })
    } else {
      lines.push('未发现需要重点关注的风险任务。')
    }

    title('成员负荷')
    lines.push(
      summary.members.length
        ? summary.members.map((member) => `${member.name}：${member.taskCount} 项`).join('；')
        : '暂无成员数据。'
    )
    if (report.workload.analysis) lines.push(report.workload.analysis)

    title('优先处理建议')
    if (report.priorities.length) {
      report.priorities.forEach((item, index) => {
        lines.push(`${index + 1}. ${taskName(item.taskId) || '（未知任务）'}：${item.reason}`)
      })
    } else {
      lines.push('暂无明确的优先处理项。')
    }

    title('优化建议')
    if (report.suggestions.length) {
      report.suggestions.forEach((item, index) => {
        lines.push(`${index + 1}. ${item}`)
      })
    } else {
      lines.push('暂无具体建议。')
    }
  }

  lines.push(
    '',
    `—— 由 AI 模型${analysis.model ? `（${analysis.model}）` : ''}生成，仅供参考，不会修改项目数据。`
  )
  return lines.join('\n')
}
