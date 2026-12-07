/**
 * 任务风险识别（核心功能 3）：根据任务状态与截止日期识别临期、逾期任务
 * 纯函数，不修改任务数据；today 参数可注入，便于测试与复用
 */

/** 风险等级定义：逾期 > 今日截止 > 临期（3 天内） */
export const RISK_LEVELS = {
  overdue: { label: '已逾期', tag: 'danger' },
  today: { label: '今日截止', tag: 'warning' },
  soon: { label: '临期', tag: 'warning' },
}

/** 临期阈值：截止日期在未来 3 天内（不含今天）视为临期 */
export const SOON_DAYS = 3

/** 把 Date 对象格式化为 YYYY-MM-DD（按本地时区） */
export function toLocalDateKey(date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** 解析 YYYY-MM-DD 为本地时区零点时间戳；缺失/无效返回 null */
function parseDueDate(dueDate) {
  if (!dueDate) return null
  const time = new Date(`${dueDate}T00:00:00`).getTime()
  return Number.isNaN(time) ? null : time
}

/**
 * 评估单个任务的风险等级：
 * - 已完成任务永不预警
 * - 无截止日期或日期无效的任务不参与预警
 * - overdue：截止日期早于今天；today：等于今天；soon：未来 3 天内
 */
export function assessTaskRisk(task, today = new Date()) {
  if (task.status === 'done') return null
  const dueTime = parseDueDate(task.dueDate)
  if (dueTime === null) return null

  const todayKey = toLocalDateKey(today)
  const todayTime = parseDueDate(todayKey)
  const dayMs = 24 * 60 * 60 * 1000

  // 剩余天数：正数=还有 N 天，0=今天，负数=已逾期 N 天
  const days = Math.round((dueTime - todayTime) / dayMs)

  if (days < 0) {
    return { level: 'overdue', days, note: `已逾期 ${-days} 天` }
  }
  if (days === 0) {
    return { level: 'today', days: 0, note: '今天截止' }
  }
  if (days <= SOON_DAYS) {
    return { level: 'soon', days, note: `还有 ${days} 天截止` }
  }
  return null
}

/** 优先级权重（风险排序用）：高 0 → 中 1 → 低 2，未知按最低 */
const PRIORITY_WEIGHT = { high: 0, medium: 1, low: 2 }

/**
 * 生成项目的风险任务清单（已按紧急程度排序）：
 * - 组间：逾期 → 今日截止 → 临期
 * - 逾期组内：逾期越久越靠前；同逾期天数按优先级高→低
 * - 今日/临期组内：优先级高→低；再按剩余天数（临期组）、创建时间
 */
export function listTaskRisks(tasks, today = new Date()) {
  const LEVEL_ORDER = { overdue: 0, today: 1, soon: 2 }
  const priorityOf = (task) => PRIORITY_WEIGHT[task.priority] ?? 3

  return tasks
    .map((task) => ({ task, risk: assessTaskRisk(task, today) }))
    .filter((item) => item.risk !== null)
    .sort((a, b) => {
      const levelDiff = LEVEL_ORDER[a.risk.level] - LEVEL_ORDER[b.risk.level]
      if (levelDiff !== 0) return levelDiff
      // 逾期组：逾期天数是第一排序（越久越紧急）；其余组：优先级优先
      const primaryA = a.risk.level === 'overdue' ? a.risk.days : priorityOf(a.task)
      const primaryB = b.risk.level === 'overdue' ? b.risk.days : priorityOf(b.task)
      if (primaryA !== primaryB) return primaryA - primaryB
      // 次级：逾期组按优先级，其余组按剩余天数
      const secondaryA = a.risk.level === 'overdue' ? priorityOf(a.task) : a.risk.days
      const secondaryB = b.risk.level === 'overdue' ? priorityOf(b.task) : b.risk.days
      if (secondaryA !== secondaryB) return secondaryA - secondaryB
      return (a.task.createdAt ?? 0) - (b.task.createdAt ?? 0)
    })
    .map((item) => ({ ...item.risk, task: item.task }))
}
