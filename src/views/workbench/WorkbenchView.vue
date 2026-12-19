<script setup>
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import BrandLogo from '../../components/BrandLogo.vue'
import ProjectCard from '../../components/workbench/ProjectCard.vue'
import ProjectFormDialog from '../../components/workbench/ProjectFormDialog.vue'
import { projectStore, STORAGE_KEY } from '../../store/projectStore.js'
import { authStore } from '../../store/authStore.js'
import { listTaskRisks, RISK_LEVELS } from '../../utils/riskAssess.js'
import { useTodayKey } from '../../composables/useTodayKey.js'

const router = useRouter()
const { state } = projectStore

/* ---- 数据备份与恢复 ---- */
const importing = ref(false)
const fileInputRef = ref(null)

/** 导出：生成 JSON 文件下载到本地 */
function handleExport() {
  const json = projectStore.exportData()
  const blob = new Blob([json], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  const pad = (value) => String(value).padStart(2, '0')
  const now = new Date()
  link.download = `teamsign-backup-${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}.json`
  link.href = url
  link.click()
  URL.revokeObjectURL(url)
  ElMessage.success('备份文件已导出，请妥善保存')
}

/** 导入：选择文件 → 校验 → 确认覆盖 → 恢复 */
function handleImportClick() {
  fileInputRef.value?.click()
}

async function handleImportFile(event) {
  const file = event.target.files?.[0]
  event.target.value = '' // 允许重复选择同一文件
  if (!file) return

  importing.value = true
  let text
  try {
    text = await file.text()
  } catch {
    importing.value = false
    ElMessage.error('文件读取失败，请重试')
    return
  }

  const parsed = projectStore.parseBackup(text)
  importing.value = false
  if (!parsed.ok) {
    ElMessage.error(parsed.error)
    return
  }

  try {
    await ElMessageBox.confirm(
      `备份文件包含 ${parsed.count} 个项目。导入将覆盖当前的全部 ${state.projects.length} 个项目（含成员、任务、交接与成果记录），此操作无法撤销。确定继续吗？`,
      '恢复数据',
      {
        type: 'warning',
        confirmButtonText: '覆盖并恢复',
        cancelButtonText: '取消',
      }
    )
  } catch {
    return // 用户取消：不改动任何数据
  }

  if (projectStore.importData(parsed.data)) {
    ElMessage.success(`数据恢复成功，已载入 ${parsed.count} 个项目`)
  } else {
    ElMessage.error('恢复失败：本地存储写入未成功，原有数据保持不变')
  }
}

/** 重建演示项目：不影响其他项目 */
async function handleRecreateDemo() {
  try {
    await ElMessageBox.confirm(
      '将新建一份完整的演示项目（含成员、任务、风险与成果示例），不影响你已创建的其他项目。继续吗？',
      '重新创建演示项目',
      { type: 'info', confirmButtonText: '创建演示项目', cancelButtonText: '取消' }
    )
  } catch {
    return
  }
  const demo = projectStore.recreateDemoProject()
  if (demo) {
    ElMessage.success('演示项目已创建')
    router.push({ name: 'project-detail', params: { id: demo.id } })
  }
}

const projects = computed(() => state.projects)

/* ---- 风险概览（核心功能 3）：汇总全部项目的逾期/今日/临期任务 ---- */
const { getToday } = useTodayKey()

const riskOverview = computed(() => {
  const rows = state.projects
    .map((project) => {
      const risks = listTaskRisks(project.tasks, getToday())
      const counts = { overdue: 0, today: 0, soon: 0 }
      risks.forEach((item) => {
        counts[item.level] += 1
      })
      const total = risks.length
      return { project, counts, total }
    })
    .filter((row) => row.total > 0)
  // 有逾期的项目排最前，再按风险总数从多到少
  return rows.sort((a, b) => {
    if (a.counts.overdue !== b.counts.overdue) return b.counts.overdue - a.counts.overdue
    return b.total - a.total
  })
})

const totalRisks = computed(() => {
  const totals = { overdue: 0, today: 0, soon: 0 }
  riskOverview.value.forEach((row) => {
    totals.overdue += row.counts.overdue
    totals.today += row.counts.today
    totals.soon += row.counts.soon
  })
  return totals
})

const totalRiskCount = computed(
  () => totalRisks.value.overdue + totalRisks.value.today + totalRisks.value.soon
)

function openRiskProject(project) {
  router.push({ name: 'project-detail', params: { id: project.id } })
}

/* ---- 新建 / 编辑弹窗 ---- */
const dialogVisible = ref(false)
const editingProject = ref(null)

function openCreate() {
  editingProject.value = null
  dialogVisible.value = true
}

function openEdit(project) {
  editingProject.value = project
  dialogVisible.value = true
}

/* 点击卡片进入项目详情页 */
function openProject(project) {
  router.push({ name: 'project-detail', params: { id: project.id } })
}

/* ---- 删除项目（二次确认，防止误操作） ---- */
async function handleRemove(project) {
  try {
    await ElMessageBox.confirm(
      `确定删除项目「${project.name}」吗？将同时删除其 ${project.members.length} 名成员、${project.tasks.length} 项任务，删除后无法恢复。`,
      '删除项目',
      {
        type: 'warning',
        confirmButtonText: '确认删除',
        cancelButtonText: '取消',
        confirmButtonClass: 'el-button--danger',
      }
    )
  } catch {
    return // 用户点击了取消，不做任何操作
  }

  if (projectStore.removeProject(project.id)) {
    ElMessage.success('项目已删除')
  } else {
    ElMessage.error('删除失败，数据未能保存')
  }
}

/* ---- 退出演示登录：只清除登录标记，项目数据保留 ---- */
function handleDemoLogout() {
  authStore.logout()
  ElMessage.success('已退出演示登录（项目数据保留在本浏览器）')
  router.push({ name: 'home' })
}

/* ---- 本地数据损坏后的手动恢复 ---- */
function resetStorage() {
  ElMessageBox.confirm(
    '将清空浏览器中保存的全部组迹数据，且无法恢复。确定继续吗？',
    '清空本地数据',
    {
      type: 'warning',
      confirmButtonText: '清空并重置',
      cancelButtonText: '取消',
    }
  )
    .then(() => {
      projectStore.resetStorage()
      ElMessage.success('本地数据已重置')
    })
    .catch(() => {})
}
</script>

<template>
  <div class="workbench">
    <!-- 顶栏：与首页同款毛玻璃风格，可返回首页 -->
    <header class="wb-header">
      <div class="container wb-header__inner">
        <BrandLogo :size="34" />
        <div class="wb-header__actions">
          <span v-if="authStore.state.loggedIn" class="wb-header__user">
            演示登录 · {{ authStore.state.username }}
          </span>
          <el-button
            v-if="authStore.state.loggedIn"
            round
            @click="handleDemoLogout"
          >
            退出演示登录
          </el-button>
          <el-button round @click="router.push({ name: 'home' })">
            ← 返回首页
          </el-button>
        </div>
      </div>
    </header>

    <main class="container wb-main">
      <!-- 页面标题 -->
      <div class="wb-hero">
        <h1 class="wb-title">工作台</h1>
        <p class="wb-desc">
          创建小组项目、管理成员、分配任务并跟踪进度与风险，数据保存在浏览器本地，刷新页面不会丢失。
        </p>
      </div>

      <!-- 风险概览：汇总全部项目的逾期/今日/临期任务，点击进入项目处理 -->
      <section v-if="projects.length" class="wb-card wb-risk">
        <div class="wb-risk__head">
          <h2 class="wb-card__title">风险概览</h2>
          <p class="wb-risk__sub">根据任务状态与截止日期自动计算，以本地日期为准。</p>
        </div>

        <template v-if="totalRiskCount > 0">
          <div class="wb-risk__totals">
            <div class="wb-risk__total wb-risk__total--overdue">
              <span class="wb-risk__num">{{ totalRisks.overdue }}</span>
              <span class="wb-risk__label">已逾期</span>
            </div>
            <div class="wb-risk__total wb-risk__total--today">
              <span class="wb-risk__num">{{ totalRisks.today }}</span>
              <span class="wb-risk__label">今日截止</span>
            </div>
            <div class="wb-risk__total wb-risk__total--soon">
              <span class="wb-risk__num">{{ totalRisks.soon }}</span>
              <span class="wb-risk__label">临期</span>
            </div>
          </div>

          <div class="wb-risk__list">
            <button
              v-for="row in riskOverview"
              :key="row.project.id"
              type="button"
              class="wb-risk__row"
              :title="`进入「${row.project.name}」查看详情`"
              @click="openRiskProject(row.project)"
            >
              <span class="wb-risk__project">{{ row.project.name }}</span>
              <span class="wb-risk__tags">
                <el-tag v-if="row.counts.overdue" type="danger" size="small" effect="dark" round>
                  逾期 {{ row.counts.overdue }}
                </el-tag>
                <el-tag v-if="row.counts.today" type="warning" size="small" effect="dark" round>
                  今日 {{ row.counts.today }}
                </el-tag>
                <el-tag v-if="row.counts.soon" type="warning" size="small" effect="light" round>
                  临期 {{ row.counts.soon }}
                </el-tag>
              </span>
              <span class="wb-risk__go">查看 →</span>
            </button>
          </div>
        </template>

        <p v-else class="wb-risk__safe">全部项目均无逾期或临期任务，节奏健康。</p>
      </section>
      <div v-else class="wb-risk-placeholder"></div>

      <!-- 数据管理：导出备份 / 导入恢复 / 重建演示项目 -->
      <section class="wb-card wb-data">
        <div class="wb-data__info">
          <h2 class="wb-card__title">数据管理</h2>
          <p class="wb-data__sub">
            数据保存在当前浏览器本地。换电脑或换浏览器时，可先导出备份文件，再到新环境中恢复。
          </p>
        </div>
        <div class="wb-data__actions">
          <el-button size="small" round @click="handleExport">导出备份</el-button>
          <el-button size="small" round :loading="importing" @click="handleImportClick">
            导入恢复
          </el-button>
          <el-button size="small" round plain @click="handleRecreateDemo">重建演示项目</el-button>
          <input
            ref="fileInputRef"
            type="file"
            accept=".json,application/json"
            class="wb-data__file"
            @change="handleImportFile"
          />
        </div>
      </section>

      <!-- 数据异常警告（仅在实际出错时显示） -->
      <el-alert
        v-if="state.storageError"
        class="wb-alert"
        type="warning"
        :title="state.storageError"
        show-icon
        :closable="false"
      />
      <div v-if="state.storageLocked" class="wb-alert-actions">
        <el-button size="small" type="warning" plain round @click="resetStorage">
          清空本地数据并重置
        </el-button>
      </div>

      <!-- 项目列表 -->
      <section class="wb-card wb-projects">
        <div class="wb-projects__head">
          <div>
            <h2 class="wb-card__title">我的项目</h2>
            <p class="wb-card__sub">共 {{ projects.length }} 个项目，点击卡片上的按钮可以编辑或删除。</p>
          </div>
          <el-button type="primary" round @click="openCreate">＋ 新建项目</el-button>
        </div>

        <div v-if="projects.length" class="project-grid">
          <ProjectCard
            v-for="project in projects"
            :key="project.id"
            :project="project"
            @open="openProject"
            @edit="openEdit"
            @remove="handleRemove"
          />
        </div>
        <el-empty v-else description="还没有小组项目" :image-size="110">
          <p class="wb-empty-tip">点击「新建项目」，创建第一个小组项目吧</p>
          <el-button type="primary" round @click="openCreate">新建项目</el-button>
        </el-empty>
      </section>

      <!-- 存储状态卡片：验证 localStorage 数据层 -->
      <section class="wb-card">
        <h2 class="wb-card__title">本地存储状态</h2>
        <p class="wb-card__sub">项目、成员与任务数据统一保存在浏览器 localStorage 中。</p>
        <ul class="wb-status">
          <li>
            <span class="wb-status__label">存储标识</span>
            <code class="wb-status__value">{{ STORAGE_KEY }}</code>
          </li>
          <li>
            <span class="wb-status__label">数据版本</span>
            <span class="wb-status__value">v{{ state.version }}</span>
          </li>
          <li>
            <span class="wb-status__label">项目数量</span>
            <span class="wb-status__value">{{ projects.length }}</span>
          </li>
          <li>
            <span class="wb-status__label">存储状态</span>
            <span
              class="wb-status__value"
              :class="state.storageError ? 'wb-status__value--error' : 'wb-status__value--ok'"
            >
              {{ state.storageError ? '异常' : '正常' }}
            </span>
          </li>
        </ul>
      </section>
    </main>

    <footer class="wb-footer">
      <div class="container">
        <span>© {{ new Date().getFullYear() }} 组迹 TeamSign</span>
      </div>
    </footer>

    <!-- 新建 / 编辑项目弹窗 -->
    <ProjectFormDialog
      v-model="dialogVisible"
      :project="editingProject"
    />
  </div>
</template>

<style scoped>
.workbench {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  background:
    radial-gradient(900px 420px at 90% -10%, rgba(124, 58, 237, 0.08), transparent 60%),
    var(--bg-page);
}

/* ---- 顶栏（复用首页样式变量） ---- */
.wb-header {
  background: rgba(255, 255, 255, 0.82);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  border-bottom: 1px solid var(--border-base);
}

.wb-header__inner {
  height: var(--header-height);
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.wb-header__actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

.wb-header__user {
  font-size: 13px;
  color: var(--ink-500);
  white-space: nowrap;
}

@media (max-width: 640px) {
  .wb-header__user {
    display: none;
  }

  .wb-header__actions :deep(.el-button + .el-button) {
    margin-left: 0;
  }
}

.wb-main {
  flex: 1;
  padding: 48px 24px 72px;
}

/* ---- 页面标题 ---- */
.wb-title {
  font-size: 32px;
  font-weight: 800;
  margin-bottom: 10px;
}

.wb-desc {
  max-width: 620px;
  font-size: 16px;
  color: var(--ink-500);
  margin-bottom: 32px;
}

.wb-alert {
  margin-bottom: 12px;
}

.wb-alert-actions {
  margin-bottom: 24px;
}

/* ---- 卡片 ---- */
.wb-card {
  background: var(--surface);
  border: 1px solid var(--border-base);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  padding: 28px 24px;
}

.wb-projects {
  margin-bottom: 20px;
}

.wb-card__title {
  font-size: 18px;
  font-weight: 700;
  margin-bottom: 6px;
}

.wb-card__sub {
  font-size: 14px;
  color: var(--ink-500);
  margin-bottom: 20px;
}

.wb-projects__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 8px;
}

.wb-projects__head .wb-card__sub {
  margin-bottom: 0;
}

/* ---- 项目卡片网格 ---- */
.project-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: 20px;
  margin-top: 16px;
}

.wb-empty-tip {
  font-size: 13px;
  color: var(--ink-300);
  margin-bottom: 12px;
}

/* ---- 风险概览 ---- */
.wb-risk {
  margin-bottom: 20px;
}

.wb-risk__head {
  display: flex;
  align-items: baseline;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}

.wb-risk__head .wb-card__title {
  margin-bottom: 0;
}

.wb-risk__sub {
  font-size: 12px;
  color: var(--ink-300);
}

.wb-risk__totals {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 12px;
  margin-bottom: 14px;
}

.wb-risk__total {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 10px 16px;
  border-radius: var(--radius-lg);
  border: 1px solid var(--border-base);
  background: var(--bg-page, #f7f8fc);
}

.wb-risk__num {
  font-size: 22px;
  font-weight: 800;
}

.wb-risk__total--overdue .wb-risk__num {
  color: #f56c6c; /* 红：逾期 */
}

.wb-risk__total--today .wb-risk__num {
  color: #e6a23c; /* 橙：今日截止 */
}

.wb-risk__total--soon .wb-risk__num {
  color: #c99a17; /* 黄：临期（加深保证文字可读） */
}

.wb-risk__label {
  font-size: 13px;
  color: var(--ink-500);
}

.wb-risk__list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.wb-risk__row {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  width: 100%;
  text-align: left;
  padding: 10px 14px;
  background: var(--bg-page, #f7f8fc);
  border: 1px solid var(--border-base);
  border-radius: var(--radius-lg);
  cursor: pointer;
  transition: border-color 0.2s ease, background 0.2s ease;
}

.wb-risk__row:hover {
  background: var(--surface);
  border-color: var(--brand-primary, #4f46e5);
}

.wb-risk__project {
  font-size: 14px;
  font-weight: 600;
  color: var(--ink-900);
  min-width: 0;
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.wb-risk__tags {
  display: inline-flex;
  gap: 6px;
  flex-shrink: 0;
}

.wb-risk__go {
  font-size: 12px;
  color: var(--brand-primary, #4f46e5);
  flex-shrink: 0;
}

.wb-risk__safe {
  padding: 12px 16px;
  background: #f0f9eb;
  border: 1px solid #e1f3d8;
  border-radius: var(--radius-lg);
  color: #67c23a;
  font-size: 13px;
  font-weight: 500;
}

.wb-risk-placeholder {
  margin-bottom: 20px;
}

/* ---- 数据管理 ---- */
.wb-data {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  flex-wrap: wrap;
  margin-bottom: 20px;
}

.wb-data .wb-card__title {
  margin-bottom: 4px;
}

.wb-data__sub {
  font-size: 12px;
  color: var(--ink-300);
  max-width: 460px;
}

.wb-data__actions {
  display: flex;
  gap: 8px;
  flex-shrink: 0;
  flex-wrap: wrap;
}

.wb-data__file {
  display: none;
}

/* ---- 存储状态列表 ---- */
.wb-status {
  display: grid;
  grid-template-columns: 1fr 1fr;
  column-gap: 32px;
}

.wb-status li {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 12px 0;
  border-bottom: 1px solid var(--border-base);
}

.wb-status li:nth-last-child(-n + 2) {
  border-bottom: none;
}

.wb-status__label {
  font-size: 14px;
  color: var(--ink-500);
}

.wb-status__value {
  font-size: 14px;
  font-weight: 600;
  color: var(--ink-900);
}

.wb-status__value--ok {
  color: var(--color-success);
}

.wb-status__value--error {
  color: var(--color-danger);
}

code.wb-status__value {
  font-family: Consolas, Monaco, monospace;
  font-size: 13px;
  font-weight: 500;
  background: #f2f3f7;
  border-radius: var(--radius-sm);
  padding: 2px 10px;
}

/* ---- 页脚 ---- */
.wb-footer {
  border-top: 1px solid var(--border-base);
  background: var(--surface);
}

.wb-footer .container {
  height: 56px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 13px;
  color: var(--ink-300);
}

/* ---- 响应式 ---- */
@media (max-width: 768px) {
  .wb-main {
    padding: 32px 20px 48px;
  }

  .wb-title {
    font-size: 26px;
  }

  .wb-projects__head {
    flex-direction: column;
    align-items: stretch;
  }

  .wb-status {
    grid-template-columns: 1fr;
  }

  .wb-status li:nth-last-child(-n + 2) {
    border-bottom: 1px solid var(--border-base);
  }

  .wb-status li:last-child {
    border-bottom: none;
  }

  .wb-risk__row {
    align-items: flex-start;
  }

  .wb-risk__go {
    display: none;
  }
}

@media (max-width: 480px) {
  .wb-risk__totals {
    gap: 8px;
  }

  .wb-risk__num {
    font-size: 18px;
  }
}
</style>
