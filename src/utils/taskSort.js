/**
 * 任务列表排序（纯展示逻辑，不修改任务数据）
 * 传入数组不会被改变，始终返回新数组
 */

/** 优先级权重：高 0 → 中 1 → 低 2，未知优先级按最低处理 */
const PRIORITY_WEIGHT = { high: 0, medium: 1, low: 2 }

/**
 * 状态权重：进行中 0 → 待办 1 → 已完成 2。
 * 已完成任务统一沉底，用户优先看到还需要处理的任务；未知状态按已完成沉底处理
 */
const STATUS_WEIGHT = { doing: 0, todo: 1, done: 2 }

/**
 * 仅区分"是否已完成"：非默认排序模式下，进行中与待办按所选规则混排，
 * 只把已完成（及未知状态）的任务统一沉底
 */
function doneWeight(task) {
  return (STATUS_WEIGHT[task.status] ?? 2) >= 2 ? 1 : 0
}

/**
 * 解析截止日期为可比较的时间戳。
 * 缺失或无效（含非法字符串）返回 Infinity，排在该组最后，页面不会报错。
 */
function dueTimestamp(task) {
  if (!task.dueDate) return Infinity
  const time = new Date(`${task.dueDate}T00:00:00`).getTime()
  return Number.isNaN(time) ? Infinity : time
}

/** 通用比较链：依次比较多个取值函数，全部相等时保持稳定（返回 0） */
function compareBy(tasks, getters) {
  return [...tasks].sort((a, b) => {
    for (const get of getters) {
      const diff = get(a) - get(b)
      // NaN（如 Infinity-Infinity）视为相等，落到下一个比较器
      if (diff) return diff
    }
    return 0
  })
}

export const TASK_SORT_MODES = [
  { value: 'priority', label: '按优先级' },
  { value: 'dueDate', label: '按截止日期' },
  { value: 'created', label: '按创建时间' },
]

/**
 * 按模式排序：
 * - priority（默认）：进行中→待办→已完成；同级内按优先级高→低，再按截止日期近→远
 * - dueDate：未完成任务（进行中/待办混排）按截止日期近→远；已完成排最后
 * - created：未完成任务按创建时间新→旧；已完成排最后
 */
export function sortTasks(tasks, mode = 'priority') {
  if (mode === 'dueDate') {
    return compareBy(tasks, [
      (task) => doneWeight(task),
      (task) => dueTimestamp(task),
      (task) => PRIORITY_WEIGHT[task.priority] ?? 3,
      (task) => task.createdAt,
    ])
  }
  if (mode === 'created') {
    return compareBy(tasks, [
      (task) => doneWeight(task),
      (task) => -task.createdAt, // 新创建的排前面
    ])
  }
  // 默认：状态 → 优先级 → 截止日期 → 创建时间
  return compareBy(tasks, [
    (task) => STATUS_WEIGHT[task.status] ?? 2,
    (task) => PRIORITY_WEIGHT[task.priority] ?? 3,
    (task) => dueTimestamp(task),
    (task) => task.createdAt,
  ])
}

/** 各排序模式的规则说明（展示在排序控件旁，让用户知道当前顺序） */
export const TASK_SORT_HINTS = {
  priority: '进行中→待办在前，已完成排最后；同级按优先级从高到低，再按截止日期从近到远',
  dueDate: '未完成任务按截止日期从近到远（未设置的排最后），已完成统一排在末尾',
  created: '未完成任务按创建时间从新到旧，已完成统一排在末尾',
}
