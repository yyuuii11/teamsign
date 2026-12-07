<script setup>
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import BrandLogo from '../../components/BrandLogo.vue'
import MemberCard from '../../components/workbench/MemberCard.vue'
import MemberFormDialog from '../../components/workbench/MemberFormDialog.vue'
import FormerMemberCard from '../../components/workbench/FormerMemberCard.vue'
import TaskCard from '../../components/workbench/TaskCard.vue'
import TaskBoard from '../../components/workbench/TaskBoard.vue'
import RiskPanel from '../../components/workbench/RiskPanel.vue'
import ContributionReport from '../../components/workbench/ContributionReport.vue'
import AiAnalysisDialog from '../../components/workbench/AiAnalysisDialog.vue'
import TaskFormDialog from '../../components/workbench/TaskFormDialog.vue'
import HandoverDialog from '../../components/workbench/HandoverDialog.vue'
import { projectStore, STORAGE_KEY } from '../../store/projectStore.js'
import { PROJECT_TYPE_TAGS, TASK_STATUS } from '../../constants/index.js'
import { formatDate } from '../../utils/format.js'
import { sortTasks, TASK_SORT_MODES, TASK_SORT_HINTS } from '../../utils/taskSort.js'
import { listTaskRisks } from '../../utils/riskAssess.js'
import { useTodayKey } from '../../composables/useTodayKey.js'

const route = useRoute()
const router = useRouter()
const { state } = projectStore

/**
 * 根据路由参数查找项目。
 * 找不到（ID 非法或项目已被删除）时显示"项目不存在"空态，避免白屏。
 */
const project = computed(() => projectStore.getProject(route.params.id))
const members = computed(() => project.value?.members ?? [])
const formerMembers = computed(() => project.value?.formerMembers ?? [])
const tasks = computed(() => project.value?.tasks ?? [])

/* ---- 任务列表排序（纯展示，不修改任务数据） ---- */
const sortMode = ref('priority')
const sortedTasks = computed(() => sortTasks(tasks.value, sortMode.value))
const sortHint = computed(() => TASK_SORT_HINTS[sortMode.value])

/* ---- 任务视图：列表 / 看板 ---- */
const taskView = ref('list')

/* ---- 进度统计（根据真实任务数据计算，未完成任务一律不计入完成率） ---- */
const progressStats = computed(() => {
  const all = tasks.value
  const total = all.length
  const done = all.filter((task) => task.status === 'done').length
  const doing = all.filter((task) => task.status === 'doing').length
  const todo = all.filter((task) => task.status === 'todo').length
  return {
    total,
    todo,
    doing,
    done,
    rate: total === 0 ? 0 : Math.round((done / total) * 100),
  }
})

/* ---- 风险提醒（核心功能 3）：逾期 / 今日截止 / 临期任务清单 ---- */
/* getToday 响应式跟随本地日期，页面跨午夜打开时风险自动重算 */
const { getToday } = useTodayKey()
const taskRisks = computed(() => listTaskRisks(tasks.value, getToday()))
const overdueCount = computed(() => taskRisks.value.filter((item) => item.level === 'overdue').length)

/**
 * 看板/编辑弹窗提交状态变化：
 * - 数据层 updateTask 失败时返回 null 并已自动回滚，这里只需提示
 * - 状态变化不会触碰交接历史（handovers 字段不受影响）
 */
function handleStatusChange(task, status) {
  const result = projectStore.updateTask(project.value.id, task.id, { status })
  if (result) {
    ElMessage.success(`任务已更新为「${TASK_STATUS[status].label}」`)
  } else {
    ElMessage.error('状态保存失败，已恢复原状态')
  }
}

const typeInfo = computed(
  () => PROJECT_TYPE_TAGS[project.value?.type] || { label: '其他', tag: 'info' }
)

/* ---- 添加 / 编辑成员弹窗 ---- */
const memberDialogVisible = ref(false)
const editingMember = ref(null)

function openMemberCreate() {
  editingMember.value = null
  memberDialogVisible.value = true
}

function openMemberEdit(member) {
  editingMember.value = member
  memberDialogVisible.value = true
}

/* ---- 成员退出：无未完成任务直接确认；有则进入交接流程 ---- */
const handoverVisible = ref(false)
const exitingMember = ref(null)

function handleExit(member) {
  const unfinished = tasks.value.filter(
    (task) => task.assigneeId === member.id && task.status !== 'done'
  )
  if (unfinished.length === 0) {
    ElMessageBox.confirm(
      `确定将「${member.name}」移出项目吗？其历史贡献将保留在历史成员记录中。`,
      '移出成员',
      {
        type: 'warning',
        confirmButtonText: '确认移出',
        cancelButtonText: '取消',
        confirmButtonClass: 'el-button--danger',
      }
    )
      .then(() => {
        // 没有未完成任务，无需交接；成员转入历史名单
        if (projectStore.exitMember(project.value.id, member.id, [])) {
          ElMessage.success(`「${member.name}」已移出项目`)
        } else {
          ElMessage.error('操作失败，数据未能保存')
        }
      })
      .catch(() => {}) // 用户取消，不做任何操作
    return
  }
  exitingMember.value = member
  handoverVisible.value = true
}

function handleHandoverSaved() {
  handoverVisible.value = false
  exitingMember.value = null
}

/* ---- 新建 / 编辑任务弹窗 ---- */
const taskDialogVisible = ref(false)
const editingTask = ref(null)

function openTaskCreate() {
  editingTask.value = null
  taskDialogVisible.value = true
}

function openTaskEdit(task) {
  editingTask.value = task
  taskDialogVisible.value = true
}

/* ---- 删除任务（二次确认） ---- */
async function handleRemoveTask(task) {
  try {
    await ElMessageBox.confirm(
      `确定删除任务「${task.name}」吗？删除后无法恢复。`,
      '删除任务',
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

  if (projectStore.removeTask(project.value.id, task.id)) {
    ElMessage.success('任务已删除')
  } else {
    ElMessage.error('删除失败，数据未能保存')
  }
}

/* ---- AI 智能分析弹窗 ---- */
const aiDialogVisible = ref(false)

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
  <div class="project-detail">
    <!-- 顶栏 -->
    <header class="pd-header">
      <div class="container pd-header__inner">
        <BrandLogo :size="34" />
        <div class="pd-header__actions">
          <el-button round @click="router.push({ name: 'workbench' })">
            ← 返回项目列表
          </el-button>
        </div>
      </div>
    </header>

    <main class="container pd-main">
      <!-- 项目不存在：ID 非法或项目已被删除 -->
      <el-empty v-if="!project" description="项目不存在或已被删除" :image-size="120">
        <el-button type="primary" round @click="router.push({ name: 'workbench' })">
          返回项目列表
        </el-button>
      </el-empty>

      <template v-else>
        <!-- 项目基本信息 -->
        <div class="pd-hero">
          <div class="pd-hero__head">
            <h1 class="pd-title">
              {{ project.name }}
              <el-tag v-if="project.isDemo" type="warning" effect="light" round>演示项目</el-tag>
            </h1>
            <el-tag :type="typeInfo.tag" effect="light" round>{{ typeInfo.label }}</el-tag>
          </div>
          <p class="pd-desc">{{ project.description || '暂无简介' }}</p>
          <div class="pd-meta">
            <span>创建于 {{ formatDate(project.createdAt) }}</span>
            <span class="pd-meta__divider"></span>
            <span>{{ members.length }} 名成员</span>
            <span class="pd-meta__divider"></span>
            <span>{{ tasks.length }} 项任务</span>
          </div>
        </div>

        <!-- 数据异常警告（仅在实际出错时显示） -->
        <el-alert
          v-if="state.storageError"
          class="pd-alert"
          type="warning"
          :title="state.storageError"
          show-icon
          :closable="false"
        />
        <div v-if="state.storageLocked" class="pd-alert-actions">
          <el-button size="small" type="warning" plain round @click="resetStorage">
            清空本地数据并重置
          </el-button>
        </div>

        <!-- 项目进度统计（根据任务数据实时计算） -->
        <section class="wb-card pd-section pd-progress">
          <h2 class="wb-card__title">项目进度</h2>
          <div class="pd-progress__stats">
            <div class="pd-progress__stat">
              <span class="pd-progress__num">{{ progressStats.total }}</span>
              <span class="pd-progress__label">任务总数</span>
            </div>
            <div class="pd-progress__stat">
              <span class="pd-progress__num pd-progress__num--todo">{{ progressStats.todo }}</span>
              <span class="pd-progress__label">待办</span>
            </div>
            <div class="pd-progress__stat">
              <span class="pd-progress__num pd-progress__num--doing">{{ progressStats.doing }}</span>
              <span class="pd-progress__label">进行中</span>
            </div>
            <div class="pd-progress__stat">
              <span class="pd-progress__num pd-progress__num--done">{{ progressStats.done }}</span>
              <span class="pd-progress__label">已完成</span>
            </div>
            <div class="pd-progress__stat pd-progress__stat--rate">
              <span class="pd-progress__num pd-progress__num--rate">{{ progressStats.rate }}%</span>
              <span class="pd-progress__label">完成率</span>
            </div>
          </div>
          <el-progress
            class="pd-progress__bar"
            :percentage="progressStats.rate"
            :stroke-width="10"
            :show-text="false"
          />
        </section>

        <!-- 风险提醒（核心功能 3）：逾期 / 今日截止 / 临期任务清单 -->
        <section class="wb-card pd-section">
          <div class="pd-section__head">
            <div>
              <h2 class="wb-card__title">
                风险提醒
                <el-badge
                  v-if="taskRisks.length"
                  :value="taskRisks.length"
                  :type="overdueCount > 0 ? 'danger' : 'warning'"
                  class="risk-badge"
                />
              </h2>
              <p class="wb-card__sub">
                根据任务状态与截止日期自动识别需要关注的任务。
              </p>
            </div>
          </div>
          <RiskPanel :risks="taskRisks" :project="project" @edit="openTaskEdit" />
        </section>

        <!-- 贡献与报告（核心功能 4）：成员参与统计 + 自动生成进度报告 -->
        <section class="wb-card pd-section">
          <div class="pd-section__head">
            <div>
              <h2 class="wb-card__title">贡献与报告</h2>
              <p class="wb-card__sub">
                从任务、成果与交接记录实时统计每位成员的参与情况，并生成项目进度报告。
              </p>
            </div>
            <div class="pd-section__controls">
              <el-button type="primary" plain round @click="aiDialogVisible = true">
                AI 智能分析
              </el-button>
            </div>
          </div>
          <ContributionReport :project="project" :risks="taskRisks" />
        </section>

        <!-- 任务分配 -->
        <section class="wb-card pd-section">
          <div class="pd-section__head">
            <div>
              <h2 class="wb-card__title">任务分配</h2>
              <p class="wb-card__sub">
                共 {{ tasks.length }} 项任务，创建任务时可以从项目成员中选择负责人。
              </p>
            </div>
            <div class="pd-section__controls">
              <el-radio-group v-model="taskView" size="small">
                <el-radio-button value="list">列表</el-radio-button>
                <el-radio-button value="board">看板</el-radio-button>
              </el-radio-group>
              <el-button type="primary" round @click="openTaskCreate">＋ 新建任务</el-button>
            </div>
          </div>

          <!-- 排序控件：只影响显示顺序，不改动任务数据 -->
          <div class="task-sortbar">
            <el-radio-group v-model="sortMode" size="small">
              <el-radio-button
                v-for="mode in TASK_SORT_MODES"
                :key="mode.value"
                :value="mode.value"
              >
                {{ mode.label }}
              </el-radio-button>
            </el-radio-group>
            <span class="task-sortbar__hint">{{ sortHint }}</span>
          </div>

          <!-- 看板视图 -->
          <TaskBoard
            v-if="taskView === 'board' && tasks.length"
            :tasks="sortedTasks"
            :project="project"
            @status-change="handleStatusChange"
            @edit="openTaskEdit"
          />

          <!-- 列表视图 -->
          <div v-else-if="tasks.length" class="task-list">
            <TaskCard
              v-for="task in sortedTasks"
              :key="task.id"
              :task="task"
              :project="project"
              @edit="openTaskEdit"
              @remove="handleRemoveTask"
            />
          </div>
          <el-empty v-else description="还没有任务" :image-size="100">
            <p class="pd-empty-tip">
              {{ members.length > 0 ? '点击「新建任务」，把工作拆分给小组伙伴吧' : '先在下方添加成员，再创建任务并分配负责人' }}
            </p>
            <el-button type="primary" round @click="openTaskCreate">新建任务</el-button>
          </el-empty>
        </section>

        <!-- 成员管理 -->
        <section class="wb-card pd-section">
          <div class="pd-section__head">
            <div>
              <h2 class="wb-card__title">成员管理</h2>
              <p class="wb-card__sub">
                共 {{ members.length }} 名成员，每个项目的成员相互独立、互不混杂。
              </p>
            </div>
            <el-button type="primary" round @click="openMemberCreate">＋ 添加成员</el-button>
          </div>

          <div v-if="members.length" class="member-grid">
            <MemberCard
              v-for="member in members"
              :key="member.id"
              :member="member"
              @edit="openMemberEdit"
              @exit="handleExit"
            />
          </div>
          <el-empty v-else description="还没有成员" :image-size="100">
            <p class="pd-empty-tip">点击「添加成员」，把小组伙伴加进来吧</p>
            <el-button type="primary" round @click="openMemberCreate">添加成员</el-button>
          </el-empty>

          <!-- 历史成员：退出项目的成员及其贡献记录 -->
          <template v-if="formerMembers.length > 0">
            <h2 class="wb-card__title pd-former__title">历史成员</h2>
            <p class="wb-card__sub">已退出项目的成员，其贡献记录与交接历史保留在此。</p>
            <div class="member-grid">
              <FormerMemberCard
                v-for="member in formerMembers"
                :key="member.id"
                :member="member"
                :project="project"
              />
            </div>
          </template>
        </section>
      </template>
    </main>

    <footer class="pd-footer">
      <div class="container">
        <span>© {{ new Date().getFullYear() }} 组迹 TeamSign</span>
        <span>存储标识 {{ STORAGE_KEY }}</span>
      </div>
    </footer>

    <!-- 添加 / 编辑成员弹窗 -->
    <MemberFormDialog
      v-model="memberDialogVisible"
      :project-id="project?.id ?? ''"
      :member="editingMember"
    />

    <!-- 新建 / 编辑任务弹窗 -->
    <TaskFormDialog
      v-model="taskDialogVisible"
      :project-id="project?.id ?? ''"
      :task="editingTask"
    />

    <!-- 成员退出交接弹窗 -->
    <HandoverDialog
      v-model="handoverVisible"
      :project-id="project?.id ?? ''"
      :member="exitingMember"
      @saved="handleHandoverSaved"
    />

    <!-- AI 智能分析弹窗 -->
    <AiAnalysisDialog
      v-model="aiDialogVisible"
      :project-id="project?.id ?? ''"
      :project="project"
    />
  </div>
</template>

<style scoped>
.project-detail {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  background:
    radial-gradient(900px 420px at 90% -10%, rgba(124, 58, 237, 0.08), transparent 60%),
    var(--bg-page);
}

/* ---- 顶栏 ---- */
.pd-header {
  background: rgba(255, 255, 255, 0.82);
  backdrop-filter: blur(14px);
  -webkit-backdrop-filter: blur(14px);
  border-bottom: 1px solid var(--border-base);
}

.pd-header__inner {
  height: var(--header-height);
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.pd-main {
  flex: 1;
  padding: 40px 24px 64px;
}

/* ---- 项目基本信息 ---- */
.pd-hero {
  margin-bottom: 28px;
}

.pd-hero__head {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
  margin-bottom: 10px;
}

.pd-title {
  font-size: 28px;
  font-weight: 800;
}

.pd-desc {
  max-width: 620px;
  font-size: 15px;
  color: var(--ink-500);
  margin-bottom: 12px;
}

.pd-meta {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 13px;
  color: var(--ink-300);
}

.pd-meta__divider {
  width: 1px;
  height: 12px;
  background: var(--border-base);
}

.pd-alert {
  margin-bottom: 12px;
}

.pd-alert-actions {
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

.pd-section {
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
}

.pd-section__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
}

.pd-section__controls {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}

/* ---- 进度统计 ---- */
.pd-progress__stats {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 12px;
  margin: 14px 0 16px;
}

.pd-progress__stat {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 12px 8px;
  background: var(--bg-page, #f7f8fc);
  border: 1px solid var(--border-base);
  border-radius: var(--radius-lg);
}

.pd-progress__num {
  font-size: 22px;
  font-weight: 800;
  color: var(--ink-900, #1f2937);
}

.pd-progress__num--todo {
  color: #909399;
}

.pd-progress__num--doing {
  color: var(--brand-primary, #4f46e5);
}

.pd-progress__num--done {
  color: #67c23a;
}

.pd-progress__num--rate {
  color: var(--brand-primary, #4f46e5);
}

.pd-progress__label {
  font-size: 12px;
  color: var(--ink-300);
}

.pd-progress__bar {
  width: 100%;
}

@media (max-width: 768px) {
  .pd-progress__stats {
    grid-template-columns: repeat(2, 1fr);
  }

  /* 完成率单独占满一行，视觉上作为汇总 */
  .pd-progress__stat--rate {
    grid-column: 1 / -1;
  }

  .pd-section__controls {
    width: 100%;
    justify-content: space-between;
  }
}

/* ---- 任务列表 ---- */
.task-list {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

/* ---- 排序控件 ---- */
.task-sortbar {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}

.task-sortbar__hint {
  font-size: 12px;
  color: var(--ink-300);
}

/* ---- 风险提醒 ---- */
.risk-badge {
  margin-left: 8px;
  vertical-align: middle;
}

/* ---- 成员卡片网格 ---- */
.member-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 16px;
}

.pd-former__title {
  margin-top: 28px;
}

.pd-empty-tip {
  font-size: 13px;
  color: var(--ink-300);
  margin-bottom: 12px;
}

/* ---- 页脚 ---- */
.pd-footer {
  border-top: 1px solid var(--border-base);
  background: var(--surface);
}

.pd-footer .container {
  height: 56px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 13px;
  color: var(--ink-300);
}

/* ---- 响应式 ---- */
@media (max-width: 768px) {
  .pd-main {
    padding: 28px 20px 48px;
  }

  .pd-title {
    font-size: 24px;
  }

  .pd-section__head {
    flex-direction: column;
    align-items: stretch;
  }
}
</style>
