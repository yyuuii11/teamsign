<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Loading, CopyDocument, Refresh } from '@element-plus/icons-vue'
import {
  analyzeProject,
  buildProjectSummary,
  buildReportText,
  getCooldownRemainingMs,
} from '../../utils/aiClient.js'
import { listTaskRisks } from '../../utils/riskAssess.js'
import { useTodayKey } from '../../composables/useTodayKey.js'

/**
 * AI 智能分析弹窗：四态（idle / loading / result / error）
 * - 分析由用户点击「开始分析」主动触发，不自动请求
 * - 只上传任务清单摘要（不含简介 / 成果链接 / 交接原因），AI 不修改任何项目数据
 * - 结果为服务端清洗过的结构化报告（引用真实任务 ID，编造引用会被服务端丢弃）；
 *   模型未返回有效结构时降级为文本视图并明确提示
 * - 数据概览 / 成员负荷分布由前端根据项目数据实时计算（确定性指标），不依赖 AI 生成
 */
const props = defineProps({
  modelValue: Boolean,
  projectId: { type: String, default: '' },
  project: { type: Object, default: null },
})
const emit = defineEmits(['update:modelValue'])

const { getToday } = useTodayKey()

const visible = computed({
  get: () => props.modelValue,
  set: (value) => emit('update:modelValue', value),
})

const phase = ref('idle') // idle | loading | result | error
const analysis = ref(null) // analyzeProject 的成功返回（结构化报告或降级文本）
const analyzedAt = ref('')
const errorMessage = ref('')

/* ---- 冷却倒计时（60s，重新分析同样受冷却约束） ---- */
const cooldownSeconds = ref(0)
let cooldownTimer = null

function stopCooldownTick() {
  if (cooldownTimer) {
    clearInterval(cooldownTimer)
    cooldownTimer = null
  }
}

function startCooldownTick() {
  stopCooldownTick()
  cooldownSeconds.value = Math.ceil(getCooldownRemainingMs(props.projectId) / 1000)
  cooldownTimer = setInterval(() => {
    cooldownSeconds.value = Math.ceil(getCooldownRemainingMs(props.projectId) / 1000)
    if (cooldownSeconds.value <= 0) stopCooldownTick()
  }, 1000)
}

watch(visible, (open) => {
  if (open) {
    // 每次打开都回到初始态，展示上一轮结果会让人误以为是新分析
    phase.value = 'idle'
    analysis.value = null
    errorMessage.value = ''
    startCooldownTick()
  } else {
    stopCooldownTick()
  }
})

onBeforeUnmount(stopCooldownTick)

/* ---- 确定性数据概览：由项目真实数据实时计算，AI 不参与 ---- */
const overview = computed(() => {
  const tasks = props.project?.tasks ?? []
  const total = tasks.length
  const done = tasks.filter((task) => task.status === 'done').length
  const doing = tasks.filter((task) => task.status === 'doing').length
  const todo = tasks.filter((task) => task.status === 'todo').length
  const risks = listTaskRisks(tasks, getToday())
  return {
    total,
    done,
    doing,
    todo,
    rate: total === 0 ? 0 : Math.round((done / total) * 100),
    overdue: risks.filter((item) => item.level === 'overdue').length,
    dueToday: risks.filter((item) => item.level === 'today').length,
    soon: risks.filter((item) => item.level === 'soon').length,
  }
})

const statCards = computed(() => [
  { label: '任务总数', value: overview.value.total },
  { label: '已完成', value: overview.value.done, tone: 'done' },
  { label: '进行中', value: overview.value.doing, tone: 'doing' },
  { label: '完成率', value: `${overview.value.rate}%`, tone: 'brand' },
  {
    label: '逾期',
    value: overview.value.overdue,
    tone: overview.value.overdue > 0 ? 'danger' : 'normal',
  },
])

/* ---- 成员负荷分布（真实数据 + 前端计算，AI 只做文字解读） ---- */
const memberLoad = computed(() => {
  const members = props.project?.members ?? []
  const tasks = props.project?.tasks ?? []
  return members.map((member) => {
    const own = tasks.filter((task) => task.assigneeId === member.id)
    return {
      name: member.name,
      taskCount: own.length,
      activeCount: own.filter((task) => task.status !== 'done').length,
    }
  })
})
const maxLoad = computed(() => Math.max(1, ...memberLoad.value.map((item) => item.taskCount)))

/* ---- 结构化报告渲染 ---- */
const report = computed(() => analysis.value?.report ?? null)

const SEVERITY_META = {
  high: { label: '严重', type: 'danger' },
  medium: { label: '关注', type: 'warning' },
  low: { label: '留意', type: 'info' },
}

const BALANCE_META = {
  balanced: { label: '负荷均衡', type: 'success' },
  uneven: { label: '负荷不均', type: 'warning' },
  unknown: { label: '待评估', type: 'info' },
}

/** 风险条目：把服务端清洗过的 taskId 解析回真实任务名（再防御一次，未知引用不展示） */
const riskEntries = computed(() => {
  if (!report.value) return []
  const tasks = props.project?.tasks ?? []
  return report.value.risks
    .map((item) => {
      const task = tasks.find((item2) => item2.id === item.taskId)
      if (!task) return null
      return {
        name: task.name,
        status: task.status,
        reason: item.reason,
        severity: item.severity || 'medium',
      }
    })
    .filter(Boolean)
})

const priorityEntries = computed(() => {
  if (!report.value) return []
  const tasks = props.project?.tasks ?? []
  return report.value.priorities
    .map((item) => {
      const task = tasks.find((item2) => item2.id === item.taskId)
      if (!task) return null
      return { name: task.name, reason: item.reason }
    })
    .filter(Boolean)
})

const balanceMeta = computed(() => {
  if (!report.value) return BALANCE_META.unknown
  // 单成员/无成员项目不存在成员间均衡问题，由前端直接给出结论，不采信模型判断
  if (memberLoad.value.length < 2) return BALANCE_META.unknown
  return BALANCE_META[report.value.workload.balance] || BALANCE_META.unknown
})

/* ---- 发起分析 ---- */
let lastSummary = null

async function handleAnalyze() {
  if (!props.project || phase.value === 'loading') return
  phase.value = 'loading'

  const risks = listTaskRisks(props.project.tasks ?? [], getToday())
  const summary = buildProjectSummary(props.project, risks)
  lastSummary = summary
  const response = await analyzeProject(props.projectId, summary)

  if (response.ok) {
    analysis.value = response
    analyzedAt.value = new Date().toLocaleString('zh-CN', { hour12: false })
    phase.value = 'result'
    startCooldownTick() // 成功后立即进入冷却
  } else {
    errorMessage.value = response.message
    phase.value = 'error'
  }
}

function handleReanalyze() {
  if (cooldownSeconds.value > 0) return
  handleAnalyze()
}

/* ---- 复制报告 ---- */
async function handleCopy() {
  if (!lastSummary || !analysis.value) return
  const text = buildReportText(lastSummary, analysis.value)
  try {
    await navigator.clipboard.writeText(text)
    ElMessage.success('分析报告已复制到剪贴板')
  } catch {
    // 剪贴板 API 不可用（如非安全上下文）时退回 execCommand
    const textarea = document.createElement('textarea')
    textarea.value = text
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    document.body.appendChild(textarea)
    textarea.select()
    const copied = document.execCommand('copy')
    document.body.removeChild(textarea)
    if (copied) {
      ElMessage.success('分析报告已复制到剪贴板')
    } else {
      ElMessage.error('复制失败，请手动选择文本复制')
    }
  }
}

/* ---- 加载中阻止误关：确认后才关闭 ---- */
async function handleBeforeClose(done) {
  if (phase.value === 'loading') {
    try {
      await ElMessageBox.confirm(
        '分析仍在进行中，关闭后本次结果将不会显示。确定关闭吗？',
        '关闭弹窗',
        { confirmButtonText: '确定关闭', cancelButtonText: '继续等待', type: 'warning' }
      )
      done()
    } catch {
      // 用户选择继续等待
    }
    return
  }
  done()
}
</script>

<template>
  <el-dialog
    v-model="visible"
    title="AI 项目智能分析"
    width="min(92vw, 680px)"
    append-to-body
    :close-on-click-modal="false"
    :before-close="handleBeforeClose"
  >
    <!-- 待开始：说明上传范围与分析方式 -->
    <div v-if="phase === 'idle'" class="ai-idle">
      <p class="ai-idle__desc">
        基于当前项目的任务、成员与进度数据，由 AI 模型生成结构化分析报告：
        整体概况、关键风险、成员负荷、优先处理建议与可执行的调整建议。
      </p>
      <ul class="ai-idle__notes">
        <li>仅上传任务清单摘要（任务名、状态、优先级、截止日期、负责人与成员名），不上传项目简介、成果链接等信息。</li>
        <li>数据概览与成员负荷由系统根据项目数据实时计算；AI 只负责解释风险并提出建议。</li>
        <li>AI 只读取数据，不会修改项目内容；分析结果仅供参考，请结合实际情况判断。</li>
      </ul>
      <el-button
        type="primary"
        round
        :disabled="cooldownSeconds > 0"
        @click="handleAnalyze"
      >
        {{ cooldownSeconds > 0 ? `一分钟内仅可分析一次（${cooldownSeconds}s）` : '开始分析' }}
      </el-button>
    </div>

    <!-- 分析中：加载状态 -->
    <div v-else-if="phase === 'loading'" class="ai-loading">
      <el-icon class="ai-loading__icon is-loading"><Loading /></el-icon>
      <p class="ai-loading__text">正在读取项目数据并生成结构化分析报告…</p>
      <el-skeleton :rows="5" animated class="ai-loading__skeleton" />
    </div>

    <!-- 结果：结构化报告（降级时为文本视图） -->
    <div v-else-if="phase === 'result' && analysis" class="ai-report">
      <div class="ai-report__meta">
        <span class="ai-report__project">{{ project.name }}</span>
        <el-tag v-if="analysis.mock" type="warning" effect="light" size="small" round>
          模拟数据
        </el-tag>
        <el-tag v-else type="primary" effect="light" size="small" round>
          {{ analysis.model }}
        </el-tag>
        <span class="ai-report__time">{{ analyzedAt }} 生成</span>
      </div>

      <!-- 降级视图：模型未返回有效结构，展示原始文本并明确提示 -->
      <template v-if="analysis.degraded || !report">
        <el-alert
          class="ai-report__degraded"
          type="warning"
          title="模型未按要求返回结构化数据，以下为原始文本结果，仅供参考"
          show-icon
          :closable="false"
        />
        <pre class="ai-report__raw">{{ analysis.content || '（模型未返回内容）' }}</pre>
      </template>

      <!-- 结构化报告视图 -->
      <div v-else class="ai-report__scroll">
        <!-- 整体概况 -->
        <section class="ai-section">
          <h3 class="ai-section__title">整体概况</h3>
          <p class="ai-section__summary">{{ report.summary }}</p>
        </section>

        <!-- 数据概览：确定性指标，前端实时计算 -->
        <section class="ai-section">
          <h3 class="ai-section__title">
            数据概览
            <span class="ai-section__note">由项目数据实时计算</span>
          </h3>
          <div class="ai-stats">
            <div
              v-for="card in statCards"
              :key="card.label"
              class="ai-stat"
              :class="card.tone ? `ai-stat--${card.tone}` : ''"
            >
              <span class="ai-stat__value">{{ card.value }}</span>
              <span class="ai-stat__label">{{ card.label }}</span>
            </div>
          </div>
        </section>

        <!-- 关键风险 -->
        <section class="ai-section">
          <h3 class="ai-section__title">关键风险</h3>
          <ul v-if="riskEntries.length" class="ai-risk-list">
            <li v-for="(item, index) in riskEntries" :key="index" class="ai-risk">
              <span
                class="ai-risk__dot"
                :class="`ai-risk__dot--${item.severity}`"
                aria-hidden="true"
              ></span>
              <div class="ai-risk__body">
                <p class="ai-risk__task">
                  {{ item.name }}
                  <el-tag size="small" :type="SEVERITY_META[item.severity]?.type || 'info'" effect="light" round>
                    {{ SEVERITY_META[item.severity]?.label || '关注' }}
                  </el-tag>
                </p>
                <p class="ai-risk__reason">{{ item.reason }}</p>
              </div>
            </li>
          </ul>
          <p v-else class="ai-section__empty">未发现需要重点关注的风险任务。</p>
        </section>

        <!-- 成员负荷：分布由前端计算，解读来自 AI -->
        <section class="ai-section">
          <h3 class="ai-section__title">
            成员负荷
            <el-tag :type="balanceMeta.type" effect="light" size="small" round>
              {{ balanceMeta.label }}
            </el-tag>
          </h3>
          <div v-if="memberLoad.length" class="ai-load">
            <div v-for="member in memberLoad" :key="member.name" class="ai-load__row">
              <span class="ai-load__name">{{ member.name }}</span>
              <div class="ai-load__bar">
                <span
                  class="ai-load__bar-fill"
                  :style="{ width: `${Math.round((member.taskCount / maxLoad) * 100)}%` }"
                ></span>
              </div>
              <span class="ai-load__num">
                {{ member.taskCount }} 项<template v-if="member.activeCount">（未完成 {{ member.activeCount }}）</template>
              </span>
            </div>
          </div>
          <p v-else class="ai-section__empty">暂无在册成员，无法分析负荷分布。</p>
          <p v-if="memberLoad.length === 1" class="ai-load__hint">
            当前仅 1 名成员，不存在成员间负荷均衡问题。
          </p>
          <p v-if="report.workload.analysis" class="ai-load__analysis">
            {{ report.workload.analysis }}
          </p>
        </section>

        <!-- 优先处理建议 -->
        <section class="ai-section">
          <h3 class="ai-section__title">优先处理建议</h3>
          <ol v-if="priorityEntries.length" class="ai-priority-list">
            <li v-for="(item, index) in priorityEntries" :key="index" class="ai-priority">
              <span class="ai-priority__index">{{ index + 1 }}</span>
              <div class="ai-priority__body">
                <p class="ai-priority__task">{{ item.name }}</p>
                <p class="ai-priority__reason">{{ item.reason }}</p>
              </div>
            </li>
          </ol>
          <p v-else class="ai-section__empty">暂无明确的优先处理项。</p>
        </section>

        <!-- 优化建议 -->
        <section class="ai-section">
          <h3 class="ai-section__title">优化建议</h3>
          <ol v-if="report.suggestions.length" class="ai-suggestion-list">
            <li v-for="(item, index) in report.suggestions" :key="index">{{ item }}</li>
          </ol>
          <p v-else class="ai-section__empty">暂无具体建议。</p>
        </section>
      </div>
    </div>

    <!-- 失败：明确错误信息 + 重试 -->
    <div v-else-if="phase === 'error'" class="ai-error">
      <el-alert type="error" :title="errorMessage" show-icon :closable="false" />
      <div class="ai-error__actions">
        <el-button type="primary" round @click="handleAnalyze">重试</el-button>
        <el-button round @click="phase = 'idle'">返回</el-button>
      </div>
    </div>

    <!-- 底部操作：重新分析 / 复制报告 / 关闭 -->
    <template #footer>
      <div class="ai-footer">
        <el-button
          round
          :icon="Refresh"
          :disabled="phase !== 'result' || cooldownSeconds > 0"
          @click="handleReanalyze"
        >
          重新分析{{ cooldownSeconds > 0 && phase === 'result' ? `（${cooldownSeconds}s）` : '' }}
        </el-button>
        <el-button
          round
          :icon="CopyDocument"
          :disabled="phase !== 'result'"
          @click="handleCopy"
        >
          复制报告
        </el-button>
        <el-button round @click="visible = false">关闭</el-button>
      </div>
    </template>
  </el-dialog>
</template>

<style scoped>
/* ---- 待开始 ---- */
.ai-idle__desc {
  font-size: 14px;
  color: var(--ink-700, #374151);
  line-height: 1.7;
  margin-bottom: 12px;
}

.ai-idle__notes {
  list-style: none;
  padding: 12px 14px;
  margin: 0 0 20px;
  background: var(--bg-page, #f7f8fc);
  border: 1px solid var(--border-base);
  border-radius: var(--radius-md, 10px);
}

.ai-idle__notes li {
  font-size: 12px;
  color: var(--ink-500, #6b7280);
  line-height: 1.9;
  position: relative;
  padding-left: 14px;
}

.ai-idle__notes li::before {
  content: '';
  position: absolute;
  left: 2px;
  top: 11px;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--brand-primary, #4f46e5);
}

/* ---- 分析中 ---- */
.ai-loading {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  padding: 8px 0 4px;
}

.ai-loading__icon {
  font-size: 28px;
  color: var(--brand-primary, #4f46e5);
}

.ai-loading__text {
  font-size: 14px;
  color: var(--ink-500, #6b7280);
}

.ai-loading__skeleton {
  width: 100%;
}

/* ---- 报告整体 ---- */
.ai-report__meta {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding-bottom: 12px;
  margin-bottom: 14px;
  border-bottom: 1px solid var(--border-base);
}

.ai-report__project {
  font-size: 15px;
  font-weight: 700;
  color: var(--ink-900, #1f2937);
}

.ai-report__time {
  margin-left: auto;
  font-size: 12px;
  color: var(--ink-300, #9ca3af);
}

.ai-report__scroll {
  max-height: min(54vh, 520px);
  overflow-y: auto;
  padding-right: 4px;
}

.ai-report__degraded {
  margin-bottom: 12px;
}

.ai-report__raw {
  white-space: pre-wrap;
  word-break: break-word;
  font-family: inherit;
  font-size: 14px;
  line-height: 1.8;
  color: var(--ink-700, #374151);
  background: var(--bg-page, #f7f8fc);
  border: 1px solid var(--border-base);
  border-radius: var(--radius-md, 10px);
  padding: 16px;
  margin: 0;
  max-height: min(50vh, 480px);
  overflow-y: auto;
}

/* ---- 报告章节 ---- */
.ai-section {
  margin-bottom: 20px;
}

.ai-section__title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  font-weight: 700;
  color: var(--ink-900, #1f2937);
  margin-bottom: 10px;
  padding-left: 10px;
  border-left: 3px solid var(--brand-primary, #4f46e5);
  line-height: 1.3;
}

.ai-section__note {
  font-size: 11px;
  font-weight: 400;
  color: var(--ink-300, #9ca3af);
}

.ai-section__summary {
  font-size: 14px;
  line-height: 1.8;
  color: var(--ink-700, #374151);
  background: var(--bg-page, #f7f8fc);
  border-radius: var(--radius-md, 10px);
  padding: 12px 14px;
  margin: 0;
}

.ai-section__empty {
  font-size: 13px;
  color: var(--ink-300, #9ca3af);
  margin: 0;
}

/* ---- 数据概览卡片 ---- */
.ai-stats {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 8px;
}

.ai-stat {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  padding: 10px 4px;
  background: var(--bg-page, #f7f8fc);
  border: 1px solid var(--border-base);
  border-radius: var(--radius-md, 10px);
}

.ai-stat__value {
  font-size: 18px;
  font-weight: 800;
  color: var(--ink-900, #1f2937);
  line-height: 1.2;
}

.ai-stat__label {
  font-size: 11px;
  color: var(--ink-300, #9ca3af);
}

.ai-stat--done .ai-stat__value {
  color: #67c23a;
}

.ai-stat--doing .ai-stat__value {
  color: var(--brand-primary, #4f46e5);
}

.ai-stat--brand .ai-stat__value {
  color: var(--brand-primary, #4f46e5);
}

.ai-stat--danger .ai-stat__value {
  color: var(--color-danger, #ef4444);
}

/* ---- 关键风险 ---- */
.ai-risk-list {
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
  padding: 0;
}

.ai-risk {
  display: flex;
  gap: 10px;
  background: var(--bg-page, #f7f8fc);
  border: 1px solid var(--border-base);
  border-radius: var(--radius-md, 10px);
  padding: 10px 12px;
}

.ai-risk__dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  margin-top: 6px;
  flex-shrink: 0;
}

.ai-risk__dot--high {
  background: var(--color-danger, #ef4444);
}

.ai-risk__dot--medium {
  background: var(--color-warning, #f59e0b);
}

.ai-risk__dot--low {
  background: var(--ink-300, #9ca3af);
}

.ai-risk__body {
  min-width: 0;
}

.ai-risk__task {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  font-size: 13px;
  font-weight: 700;
  color: var(--ink-900, #1f2937);
  margin: 0 0 4px;
}

.ai-risk__reason {
  font-size: 12px;
  line-height: 1.7;
  color: var(--ink-500, #6b7280);
  margin: 0;
}

/* ---- 成员负荷 ---- */
.ai-load {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 10px;
}

.ai-load__row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.ai-load__name {
  width: 72px;
  font-size: 13px;
  color: var(--ink-700, #374151);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  flex-shrink: 0;
}

.ai-load__bar {
  flex: 1;
  height: 8px;
  background: #eef0f6;
  border-radius: var(--radius-pill, 999px);
  overflow: hidden;
}

.ai-load__bar-fill {
  display: block;
  height: 100%;
  border-radius: var(--radius-pill, 999px);
  background: var(--brand-gradient, linear-gradient(90deg, #4f46e5, #7c3aed));
}

.ai-load__num {
  font-size: 12px;
  color: var(--ink-500, #6b7280);
  white-space: nowrap;
  flex-shrink: 0;
}

.ai-load__hint {
  font-size: 12px;
  color: var(--ink-300, #9ca3af);
  margin: 0 0 8px;
}

.ai-load__analysis {
  font-size: 13px;
  line-height: 1.8;
  color: var(--ink-500, #6b7280);
  margin: 0;
}

/* ---- 优先处理 / 建议 ---- */
.ai-priority-list,
.ai-suggestion-list {
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin: 0;
  padding: 0;
  counter-reset: ai-item;
}

.ai-priority {
  display: flex;
  gap: 10px;
}

.ai-priority__index {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: rgba(79, 70, 229, 0.1);
  color: var(--brand-primary, #4f46e5);
  font-size: 12px;
  font-weight: 700;
  display: grid;
  place-items: center;
  flex-shrink: 0;
  margin-top: 1px;
}

.ai-priority__body {
  min-width: 0;
}

.ai-priority__task {
  font-size: 13px;
  font-weight: 700;
  color: var(--ink-900, #1f2937);
  margin: 0 0 2px;
}

.ai-priority__reason {
  font-size: 12px;
  line-height: 1.7;
  color: var(--ink-500, #6b7280);
  margin: 0;
}

.ai-suggestion-list li {
  counter-increment: ai-item;
  font-size: 13px;
  line-height: 1.7;
  color: var(--ink-700, #374151);
  background: var(--bg-page, #f7f8fc);
  border: 1px solid var(--border-base);
  border-radius: var(--radius-md, 10px);
  padding: 10px 12px 10px 34px;
  position: relative;
}

.ai-suggestion-list li::before {
  content: counter(ai-item);
  position: absolute;
  left: 12px;
  top: 12px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: rgba(79, 70, 229, 0.1);
  color: var(--brand-primary, #4f46e5);
  font-size: 11px;
  font-weight: 700;
  display: grid;
  place-items: center;
}

/* ---- 失败 ---- */
.ai-error {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
  padding: 8px 0 4px;
}

.ai-error__actions {
  display: flex;
  gap: 4px;
}

/* ---- 底部操作 ---- */
.ai-footer {
  display: flex;
  justify-content: flex-end;
  gap: 4px;
  flex-wrap: wrap;
}

/* ---- 移动端适配 ---- */
@media (max-width: 640px) {
  .ai-stats {
    grid-template-columns: repeat(3, 1fr);
  }

  .ai-report__time {
    width: 100%;
    margin-left: 0;
  }

  .ai-footer :deep(.el-button) {
    margin-left: 0;
    flex: 1;
    min-width: 0;
  }

  .ai-report__scroll {
    max-height: 56vh;
  }
}
</style>
