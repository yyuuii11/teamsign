import { reactive } from 'vue'
import { MEMBER_COLORS, PROJECT_TYPES } from '../constants/index.js'
import { buildDemoPlan, demoDateKey } from '../utils/demoPlan.js'

/**
 * 组迹数据层（单例 Store）
 *
 * - 全部项目 / 成员 / 任务数据集中保存在一个 reactive 对象里
 * - 组件只读取 state 做展示，所有增删改一律调用本模块暴露的方法
 * - 每次变更：先改内存 → save() 写入 localStorage → 写入失败则回滚内存
 *   （保证"页面上显示的"和"localStorage 里保存的"始终一致）
 * - 读取失败（数据损坏）时锁定写入并保留原数据，绝不清空 localStorage
 */

export const STORAGE_KEY = 'teamsign_data_v1'
/** 演示项目初始化标记：设置后刷新页面不再自动生成演示数据 */
export const DEMO_FLAG_KEY = 'teamsign_demo_initialized_v1'
/** 当前存储格式版本：导入备份时用于兼容性检查 */
export const DATA_VERSION = 1

/** 生成带前缀的短 ID，例如 p_3f9a2c1d，保证项目 / 成员 / 任务可区分 */
function genId(prefix) {
  const random =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}${Math.random().toString(16).slice(2)}`
  return `${prefix}_${random.replace(/-/g, '').slice(0, 8)}`
}

/** 为新成员挑选头像颜色（按当前成员数循环取色板） */
function pickMemberColor(project) {
  return MEMBER_COLORS[project.members.length % MEMBER_COLORS.length]
}

/** 项目类型兜底：传入未知类型时归一化为"课程作业" */
function normalizeType(type) {
  return PROJECT_TYPES.some((item) => item.value === type) ? type : 'course'
}

const state = reactive({
  version: 1,
  projects: [],
  // 读取 / 写入 localStorage 出错时的提示信息，页面据此显示警告
  storageError: null,
  // 读取失败时锁定写入，防止后续操作覆盖损坏的原始数据
  storageLocked: false,
})

/** 序列化时只保存业务数据，不把错误提示写入 localStorage */
function serialize() {
  return JSON.stringify({ version: state.version, projects: state.projects })
}

/** 模块加载时从 localStorage 恢复数据（相当于"读取存档"） */
function loadFromStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return // 首次使用：保持空数据，不写入任何内容
    const data = JSON.parse(raw)
    if (data && Array.isArray(data.projects)) {
      state.version = data.version || 1
      state.projects = data.projects
    } else {
      state.storageError = '本地数据格式异常，已暂停读取与保存（原数据未被清除）'
      state.storageLocked = true
    }
  } catch {
    state.storageError = '本地数据解析失败，已暂停读取与保存（原数据未被清除）'
    state.storageLocked = true
  }
}

/**
 * 把当前数据整体写入 localStorage。
 * 返回 true 表示保存成功；失败返回 false，由调用方决定是否回滚。
 */
function save() {
  if (state.storageLocked) return false // 读取异常时锁定写入，防止覆盖损坏的原始数据
  try {
    localStorage.setItem(STORAGE_KEY, serialize())
    return true
  } catch {
    state.storageError = '数据保存失败，请检查浏览器存储是否可用'
    return false
  }
}

/** 清空本地数据并重置为初始状态（用于数据损坏后的手动恢复） */
function resetStorage() {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // 存储不可用时无需清理，保持静默
  }
  state.version = 1
  state.projects = []
  state.storageError = null
  state.storageLocked = false
}

/* ================= 演示项目（首次使用体验） ================= */

/**
 * 按演示计划真实走一遍数据链路（建项目/成员/任务/改状态/成果/退出交接），
 * 保证演示数据与用户手动创建的数据结构完全一致。
 */
function seedDemoProject(today = new Date()) {
  const plan = buildDemoPlan(today)
  const project = createProject(plan.project)
  project.isDemo = true

  const memberIds = plan.members.map(
    (member) => addMember(project.id, member).id
  )
  // 退出成员先入组（index = plan.members.length），任务创建后才走退出交接流程
  if (plan.exit) {
    memberIds.push(addMember(project.id, plan.exit.member).id)
  }

  const taskIds = {}
  plan.tasks.forEach((task) => {
    const created = addTask(project.id, {
      name: task.name,
      assigneeId: memberIds[task.assigneeIdx],
      dueDate: demoDateKey(plan.dueOffsetBase, task.dueOffset),
      priority: task.priority,
    })
    taskIds[task.key] = created.id
    if (task.status !== 'todo') {
      updateTask(project.id, created.id, { status: task.status })
    }
    task.deliverables.forEach((deliverable) => {
      const added = addDeliverable(project.id, created.id, {
        url: deliverable.first.url,
        note: deliverable.first.note,
        submitterId: memberIds[deliverable.submitterIdx],
      })
      deliverable.revisions?.forEach((revision) => {
        updateDeliverable(project.id, created.id, added.id, {
          url: revision.url,
          note: revision.note,
          submitterId: memberIds[revision.submitterIdx],
        })
      })
    })
  })

  if (plan.exit) {
    const exitingMemberId = memberIds[plan.members.length]
    const handoverArgs = plan.exit.handovers.map((item) => ({
      taskId: taskIds[item.taskKey],
      newAssigneeId: memberIds[item.newAssigneeIdx],
      reason: item.reason,
    }))
    exitMember(project.id, exitingMemberId, handoverArgs)
  }

  save()
  return project
}

/**
 * 获取或创建演示项目并返回：
 * - 已有演示项目：直接返回（不重复生成，不覆盖）
 * - 无演示项目且从未初始化过（首次访问且没有任何项目数据）：自动生成
 * - 无演示项目但标记已存在（用户删除过演示项目）：不自动生成，由显式入口决定
 */
function ensureDemoProject() {
  const existing = state.projects.find((project) => project.isDemo)
  if (existing) return existing

  const firstVisit = state.projects.length === 0
  let flagged = true
  try {
    flagged = localStorage.getItem(DEMO_FLAG_KEY) !== null
  } catch {
    flagged = true
  }
  if (!firstVisit || flagged) return null

  const project = seedDemoProject()
  markDemoVisited()
  return project
}

/** 显式重建一份新的演示项目（不影响其他项目数据），并写入初始化标记 */
function recreateDemoProject() {
  const project = seedDemoProject()
  markDemoVisited()
  return project
}

function markDemoVisited() {
  try {
    localStorage.setItem(DEMO_FLAG_KEY, String(Date.now()))
  } catch {
    // 存储不可用时静默：标记失败仅影响"删除后不再自动生成"的体验
  }
}

/* ================= 数据备份与恢复 ================= */

/** 导出当前全部数据为 JSON 字符串（含项目/成员/任务/交接/成果完整结构） */
function exportData() {
  return JSON.stringify(
    { app: 'teamsign', version: DATA_VERSION, exportedAt: Date.now(), projects: state.projects },
    null,
    2
  )
}

/**
 * 校验导入文件内容：格式合法返回解析后的数据对象，不合法返回错误说明。
 * 校验通过也不会立即写入，由调用方确认覆盖后调用 importData。
 */
function parseBackup(text) {
  let data
  try {
    data = JSON.parse(text)
  } catch {
    return { ok: false, error: '文件不是有效的 JSON 格式，无法解析' }
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { ok: false, error: '文件结构不正确：缺少数据对象' }
  }
  if (data.app && data.app !== 'teamsign') {
    return { ok: false, error: '这不是组迹导出的备份文件' }
  }
  if (typeof data.version !== 'number' || data.version > DATA_VERSION) {
    return { ok: false, error: `备份版本不兼容（文件版本 ${data.version}，当前支持 ≤ ${DATA_VERSION}）` }
  }
  if (!Array.isArray(data.projects)) {
    return { ok: false, error: '文件结构不正确：缺少项目列表（projects）' }
  }
  for (const project of data.projects) {
    if (!project || typeof project.name !== 'string' || !project.name.trim()) {
      return { ok: false, error: '文件结构不正确：存在缺少名称的项目' }
    }
    if (!Array.isArray(project.members) || !Array.isArray(project.tasks)) {
      return { ok: false, error: `项目「${project.name}」缺少成员或任务数据` }
    }
  }
  return { ok: true, data: { version: data.version, projects: data.projects }, count: data.projects.length }
}

/**
 * 用备份内容整体替换当前数据（覆盖前调用方必须先向用户确认）。
 * 写入失败时自动回滚到导入前的完整状态，原数据不受破坏。
 */
function importData(parsed) {
  const backupProjects = JSON.parse(JSON.stringify(state.projects))
  const backupVersion = state.version
  const wasLocked = state.storageLocked

  state.version = parsed.version
  state.projects = JSON.parse(JSON.stringify(parsed.projects))
  // 导入合法完整数据视为对损坏数据的修复：解除写入锁定
  if (wasLocked) {
    state.storageLocked = false
    state.storageError = null
  }
  if (!save()) {
    state.projects = backupProjects
    state.version = backupVersion
    if (wasLocked) {
      state.storageLocked = true
    }
    return false
  }
  return true
}

function findProject(projectId) {
  return state.projects.find((project) => project.id === projectId)
}

/* ================= 项目 ================= */

function createProject({ name, description = '', type = 'course' }) {
  const now = Date.now()
  const project = {
    id: genId('p'),
    name,
    description,
    type: normalizeType(type),
    createdAt: now,
    updatedAt: now,
    members: [], // 每个项目拥有独立的成员与任务，互不混杂
    tasks: [],
  }
  state.projects.push(project)
  if (!save()) {
    state.projects.pop() // 保存失败：回滚内存，页面不会显示"假"数据
    return null
  }
  return project
}

function updateProject(projectId, patch) {
  const project = findProject(projectId)
  if (!project) return null
  // 记录被修改字段的旧值，保存失败时用于回滚
  const backup = {}
  for (const key of Object.keys(patch)) backup[key] = project[key]
  const prevUpdatedAt = project.updatedAt

  Object.assign(project, patch)
  project.updatedAt = Date.now()
  if (!save()) {
    Object.assign(project, backup)
    project.updatedAt = prevUpdatedAt
    return null
  }
  return project
}

function removeProject(projectId) {
  const index = state.projects.findIndex((project) => project.id === projectId)
  if (index === -1) return false
  const [removed] = state.projects.splice(index, 1)
  if (!save()) {
    state.projects.splice(index, 0, removed) // 回滚：放回原位置
    return false
  }
  return true
}

function getProject(projectId) {
  return findProject(projectId) || null
}

/** 按 ID 查找成员（包含已退出的历史成员，用于展示历史任务与交接记录） */
function getMemberById(projectId, memberId) {
  const project = findProject(projectId)
  if (!project) return null
  return (
    project.members.find((member) => member.id === memberId) ||
    (project.formerMembers || []).find((member) => member.id === memberId) ||
    null
  )
}

/* ================= 成员 ================= */

function addMember(projectId, { name, role = '组员' }) {
  const project = findProject(projectId)
  if (!project) return null
  const trimmed = (name || '').trim()
  if (!trimmed) return null
  // 数据层重名防护：同一项目内在册成员不允许同名（UI 也有提示，这里兜底）
  if (project.members.some((member) => member.name === trimmed)) return null
  const member = {
    id: genId('m'),
    name: trimmed,
    role,
    color: pickMemberColor(project),
    createdAt: Date.now(),
  }
  project.members.push(member)
  if (!save()) {
    project.members.pop()
    return null
  }
  return member
}

function updateMember(projectId, memberId, patch) {
  const project = findProject(projectId)
  const member = project?.members.find((item) => item.id === memberId)
  if (!member) return null
  // 改名时数据层重名防护：不得与其他在册成员同名（排除自己）
  if (typeof patch.name === 'string') {
    const trimmed = patch.name.trim()
    if (!trimmed) return null
    if (project.members.some((item) => item.name === trimmed && item.id !== memberId)) return null
    patch = { ...patch, name: trimmed }
  }
  const backup = {}
  for (const key of Object.keys(patch)) backup[key] = member[key]
  const prevUpdatedAt = project.updatedAt

  Object.assign(member, patch)
  project.updatedAt = Date.now()
  if (!save()) {
    Object.assign(member, backup)
    project.updatedAt = prevUpdatedAt
    return null
  }
  return member
}

/**
 * 成员退出项目（原子操作）：
 * - handovers: [{ taskId, newAssigneeId }]，必须覆盖该成员全部未完成任务
 * - 已完成任务不重新分配，保留原负责人；交接记录写入 task.handovers
 * - 全部任务交接完成后，成员移入 formerMembers（历史成员），贡献记录不丢失
 * - 所有修改完成后只调用一次 save()；校验不通过或保存失败均整体回滚，
 *   保证不会出现"部分任务交接成功、部分没改"的中间状态
 */
function exitMember(projectId, memberId, handovers = []) {
  const project = findProject(projectId)
  if (!project) return false
  const member = project.members.find((item) => item.id === memberId)
  if (!member) return false

  const unfinished = project.tasks.filter(
    (task) => task.assigneeId === memberId && task.status !== 'done'
  )

  // 校验交接数据：新负责人必须是本项目其他在册成员，且每项未完成任务都有交接对象
  const validAssigneeIds = new Set(
    project.members.filter((item) => item.id !== memberId).map((item) => item.id)
  )
  // reason 为选填的交接原因，同一批交接共用
  const handoverMap = new Map()
  for (const item of handovers) {
    if (!validAssigneeIds.has(item.newAssigneeId)) return false
    handoverMap.set(item.taskId, {
      toId: item.newAssigneeId,
      reason: (item.reason || '').trim(),
    })
  }
  for (const task of unfinished) {
    if (!handoverMap.has(task.id)) return false // 有未完成任务未指定交接对象 → 拒绝
  }

  const now = Date.now()
  // 备份所有将被修改的任务，保存失败时用于整体回滚
  const taskBackups = unfinished.map((task) => ({
    id: task.id,
    assigneeId: task.assigneeId,
    updatedAt: task.updatedAt,
    handovers: task.handovers ? [...task.handovers] : [],
  }))

  // 1. 执行交接：更新负责人并写入交接记录（原负责人 / 新负责人 / 时间 / 原因）
  unfinished.forEach((task) => {
    const entry = handoverMap.get(task.id)
    task.handovers = [
      ...(task.handovers || []),
      { fromId: memberId, toId: entry.toId, at: now, reason: entry.reason },
    ]
    task.assigneeId = entry.toId
    task.updatedAt = now
  })

  // 2. 成员移入历史名单，保留全部信息与贡献记录
  const memberIndex = project.members.findIndex((item) => item.id === memberId)
  const [removed] = project.members.splice(memberIndex, 1)
  project.formerMembers = [...(project.formerMembers || []), { ...removed, exitedAt: now }]
  project.updatedAt = now

  // 3. 一次性保存；失败则整体回滚
  if (!save()) {
    unfinished.forEach((task) => {
      const backup = taskBackups.find((item) => item.id === task.id)
      task.assigneeId = backup.assigneeId
      task.updatedAt = backup.updatedAt
      task.handovers = backup.handovers
    })
    project.members.splice(memberIndex, 0, removed)
    project.formerMembers = (project.formerMembers || []).filter((item) => item.id !== memberId)
    return false
  }
  return true
}

/* ================= 任务 ================= */

function addTask(projectId, { name, description = '', assigneeId = null, dueDate = '', priority = 'medium' }) {
  const project = findProject(projectId)
  if (!project) return null
  const task = {
    id: genId('t'),
    name,
    description,
    assigneeId,
    dueDate,
    priority,
    status: 'todo', // 任务看板使用的状态字段
    handovers: [], // 成员退出交接记录：{ fromId, toId, at }
    createdAt: Date.now(),
    updatedAt: Date.now(),
  }
  project.tasks.push(task)
  if (!save()) {
    project.tasks.pop()
    return null
  }
  return task
}

function updateTask(projectId, taskId, patch) {
  const project = findProject(projectId)
  const task = project?.tasks.find((item) => item.id === taskId)
  if (!task) return null
  const backup = {}
  for (const key of Object.keys(patch)) backup[key] = task[key]
  const prevUpdatedAt = task.updatedAt
  const prevAssigneeId = task.assigneeId
  const prevHandovers = task.handovers ? [...task.handovers] : []

  Object.assign(task, patch)
  // 负责人实际变化时自动追加交接记录：
  // - 只改名称/描述等不涉及负责人的编辑不生成记录
  // - 从"未分配"指派负责人、清空负责人不属于"交接"，也不生成记录
  // - 记录按时间追加，保留完整交接历史
  if (prevAssigneeId && task.assigneeId && task.assigneeId !== prevAssigneeId) {
    task.handovers = [
      ...prevHandovers,
      {
        fromId: prevAssigneeId,
        toId: task.assigneeId,
        at: Date.now(),
        reason: '编辑任务更换负责人',
      },
    ]
  }
  task.updatedAt = Date.now()
  if (!save()) {
    Object.assign(task, backup)
    task.handovers = prevHandovers // 回滚时不残留交接记录
    task.updatedAt = prevUpdatedAt
    return null
  }
  return task
}

function removeTask(projectId, taskId) {
  const project = findProject(projectId)
  if (!project) return false
  const index = project.tasks.findIndex((item) => item.id === taskId)
  if (index === -1) return false
  const [removed] = project.tasks.splice(index, 1)
  if (!save()) {
    project.tasks.splice(index, 0, removed)
    return false
  }
  return true
}

// 启动即恢复本地数据（只读取，不写入；localStorage 里没有数据则保持空白）
loadFromStorage()

/**
 * 提交成果（核心功能 4）：在任务下新增一条成果记录
 * 每条成果的 revisions 数组保存全部版本（首次提交与每次修改各一条），
 * 记录提交人 submitterId 与系统时间 at，成员退出后仍可通过 getMemberById 查到姓名
 */
function addDeliverable(projectId, taskId, { url, note = '', submitterId = null }) {
  const project = findProject(projectId)
  const task = project?.tasks.find((item) => item.id === taskId)
  if (!task) return null
  if (!task.deliverables) task.deliverables = [] // 兼容旧数据：首次使用时补建字段

  const deliverable = {
    id: genId('d'),
    revisions: [
      {
        url: url.trim(),
        note: (note || '').trim(),
        submitterId,
        at: Date.now(),
      },
    ],
  }
  task.deliverables.push(deliverable)
  task.updatedAt = Date.now()
  if (!save()) {
    task.deliverables.pop() // 写入失败回滚，不残留错误记录
    return null
  }
  return deliverable
}

/** 修改成果：不覆盖原版本，追加新版本记录（修改人也记入 submitterId） */
function updateDeliverable(projectId, taskId, deliverableId, { url, note = '', submitterId = null }) {
  const project = findProject(projectId)
  const task = project?.tasks.find((item) => item.id === taskId)
  const deliverable = task?.deliverables?.find((item) => item.id === deliverableId)
  if (!deliverable) return null

  deliverable.revisions.push({
    url: url.trim(),
    note: (note || '').trim(),
    submitterId,
    at: Date.now(),
  })
  task.updatedAt = Date.now()
  if (!save()) {
    deliverable.revisions.pop()
    return null
  }
  return deliverable
}

/** 删除成果：整条移除（含全部版本历史），保存失败时回插恢复 */
function removeDeliverable(projectId, taskId, deliverableId) {
  const project = findProject(projectId)
  const task = project?.tasks.find((item) => item.id === taskId)
  const list = task?.deliverables
  if (!list) return false
  const index = list.findIndex((item) => item.id === deliverableId)
  if (index === -1) return false

  const [removed] = list.splice(index, 1)
  task.updatedAt = Date.now()
  if (!save()) {
    list.splice(index, 0, removed) // 回滚：恢复到原位置
    return false
  }
  return true
}

export const projectStore = {
  state,
  createProject,
  updateProject,
  removeProject,
  getProject,
  getMemberById,
  addMember,
  updateMember,
  exitMember,
  addTask,
  updateTask,
  removeTask,
  addDeliverable,
  updateDeliverable,
  removeDeliverable,
  ensureDemoProject,
  recreateDemoProject,
  exportData,
  parseBackup,
  importData,
  DEMO_FLAG_KEY,
  DATA_VERSION,
  resetStorage,
}
