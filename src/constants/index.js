/**
 * 全局常量（组件与数据层共用）
 */

/** 项目类型选项 */
export const PROJECT_TYPES = [
  { value: 'course', label: '课程作业' },
  { value: 'contest', label: '学科竞赛' },
  { value: 'innovation', label: '创新项目' },
]

/** 项目类型 → el-tag 颜色映射（卡片与详情页共用） */
export const PROJECT_TYPE_TAGS = {
  course: { label: '课程作业', tag: 'primary' },
  contest: { label: '学科竞赛', tag: 'warning' },
  innovation: { label: '创新项目', tag: 'success' },
}

/** 成员角色选项（直接存标签文字，展示时无需再映射） */
export const ROLE_OPTIONS = ['组长', '组员']

/** 任务优先级选项（表单与展示共用） */
export const PRIORITY_OPTIONS = [
  { value: 'high', label: '高', tag: 'danger' },
  { value: 'medium', label: '中', tag: 'warning' },
  { value: 'low', label: '低', tag: 'info' },
]

/** 按值取优先级信息，未知值兜底为"中" */
export function getPriorityInfo(value) {
  return PRIORITY_OPTIONS.find((item) => item.value === value) || PRIORITY_OPTIONS[1]
}

/** 任务状态映射（待办 / 进行中 / 已完成） */
export const TASK_STATUS = {
  todo: { label: '待办', tag: 'info' },
  doing: { label: '进行中', tag: 'primary' },
  done: { label: '已完成', tag: 'success' },
}

/** 成员头像色板：按加入顺序循环取色，用于列表中的首字色块头像 */
export const MEMBER_COLORS = [
  '#6366f1', // 靛蓝
  '#10b981', // 翠绿
  '#f59e0b', // 琥珀
  '#3b82f6', // 天蓝
  '#ec4899', // 玫粉
  '#8b5cf6', // 紫罗兰
]
