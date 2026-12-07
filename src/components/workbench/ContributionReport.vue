<script setup>
import { computed, ref } from 'vue'
import { ElMessage } from 'element-plus'
import { getAllMembers, getMemberStats, buildReport } from '../../utils/stats.js'

/**
 * 贡献与报告区（核心功能 4 第二阶段）
 * - 成员统计卡片：负责/完成/成果/交接客观数字，不做评分
 * - 项目进度报告：自动生成纯文本，支持复制与打印
 */
const props = defineProps({
  project: { type: Object, required: true },
  /* 风险清单（复用风险区同一份 computed，保证口径一致） */
  risks: { type: Array, default: () => [] },
})

/* ---- 成员统计（实时 computed，数据变化自动更新） ---- */
const members = computed(() => getAllMembers(props.project))
const memberStats = computed(() => getMemberStats(props.project))
const hasAnyRecord = computed(() =>
  members.value.some((member) => {
    const own = memberStats.value.get(member.id)
    return own && (own.tasksTotal > 0 || own.deliverableCount > 0 || own.handoverOut > 0 || own.handoverIn > 0)
  })
)

/* ---- 报告生成 ---- */
const reportText = computed(() => buildReport(props.project, { risks: props.risks }))

const reportVisible = ref(false)
function toggleReport() {
  reportVisible.value = !reportVisible.value
}

async function copyReport() {
  const text = reportText.value
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
    } else {
      // 非安全上下文（如 http 部署）时的兼容方案
      const textarea = document.createElement('textarea')
      textarea.value = text
      textarea.style.position = 'fixed'
      textarea.style.opacity = '0'
      document.body.appendChild(textarea)
      textarea.select()
      document.execCommand('copy')
      document.body.removeChild(textarea)
    }
    ElMessage.success('报告已复制到剪贴板')
  } catch {
    ElMessage.error('复制失败，请手动选择报告文本复制')
  }
}

/** 打印：新窗口只包含报告文本，不打印整个页面 */
function printReport() {
  const win = window.open('', '_blank', 'width=720,height=840')
  if (!win) {
    ElMessage.warning('浏览器拦截了打印窗口，请允许弹出窗口后重试')
    return
  }
  win.document.write(
    `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><title>项目进度报告 · ${props.project.name}</title>` +
      `<style>body{font-family:"PingFang SC","Microsoft YaHei",monospace,sans-serif;padding:32px;line-height:1.8;color:#1f2937}` +
      `pre{white-space:pre-wrap;word-break:break-all;font-size:14px}</style></head>` +
      `<body><pre>${reportText.value.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</pre></body></html>`
  )
  win.document.close()
  win.focus()
  win.print()
}
</script>

<template>
  <div class="contrib">
    <!-- 成员统计卡片 -->
    <div v-if="members.length" class="contrib__grid">
      <article
        v-for="member in members"
        :key="member.id"
        class="contrib-card"
        :class="{ 'contrib-card--exited': member.exited }"
      >
        <header class="contrib-card__head">
          <span class="contrib-card__ava" :style="{ background: member.color || '#8b5cf6' }">
            {{ member.name.slice(0, 1) }}
          </span>
          <div class="contrib-card__who">
            <span class="contrib-card__name">
              {{ member.name }}
              <el-tag v-if="member.exited" size="small" type="info" effect="plain" round>已退出</el-tag>
            </span>
            <span class="contrib-card__role">{{ member.role || '组员' }}</span>
          </div>
        </header>
        <div class="contrib-card__nums">
          <div class="contrib-num">
            <span class="contrib-num__value">{{ memberStats.get(member.id).tasksTotal }}</span>
            <span class="contrib-num__label">负责任务</span>
          </div>
          <div class="contrib-num">
            <span class="contrib-num__value contrib-num__value--done">{{ memberStats.get(member.id).tasksDone }}</span>
            <span class="contrib-num__label">已完成</span>
          </div>
          <div class="contrib-num">
            <span class="contrib-num__value contrib-num__value--dlv">{{ memberStats.get(member.id).deliverableCount }}</span>
            <span class="contrib-num__label">提交成果</span>
          </div>
          <div class="contrib-num">
            <span class="contrib-num__value contrib-num__value--hand">
              {{ memberStats.get(member.id).handoverOut + memberStats.get(member.id).handoverIn }}
            </span>
            <span class="contrib-num__label">参与交接</span>
          </div>
        </div>
        <!-- 该成员任务的完成进度条（无任务时不显示） -->
        <el-progress
          v-if="memberStats.get(member.id).tasksTotal > 0"
          class="contrib-card__bar"
          :percentage="Math.round((memberStats.get(member.id).tasksDone / memberStats.get(member.id).tasksTotal) * 100)"
          :stroke-width="6"
          :show-text="false"
        />
      </article>
    </div>
    <p v-else class="contrib__empty">项目还没有成员，添加成员后将在这里显示参与统计。</p>
    <p v-if="members.length && !hasAnyRecord" class="contrib__empty contrib__empty--hint">
      暂无任务与成果记录，分配任务或提交成果后会自动统计。
    </p>

    <!-- 报告 -->
    <div class="contrib-report">
      <div class="contrib-report__head">
        <div>
          <h3 class="contrib-report__title">项目进度报告</h3>
          <p class="contrib-report__sub">
            自动汇总任务进度、成员参与、成果提交与交接记录，适合小组开会与汇报使用。
          </p>
        </div>
        <div class="contrib-report__actions">
          <el-button size="small" round @click="toggleReport">
            {{ reportVisible ? '收起报告' : '查看报告' }}
          </el-button>
          <template v-if="reportVisible">
            <el-button size="small" type="primary" round @click="copyReport">复制报告</el-button>
            <el-button size="small" round @click="printReport">打印</el-button>
          </template>
        </div>
      </div>
      <pre v-if="reportVisible" class="contrib-report__body">{{ reportText }}</pre>
    </div>
  </div>
</template>

<style scoped>
.contrib__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 12px;
}

.contrib-card {
  border: 1px solid var(--border-base);
  border-radius: var(--radius-lg);
  background: var(--bg-page, #f7f8fc);
  padding: 14px;
}

.contrib-card--exited {
  opacity: 0.72;
}

.contrib-card__head {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 12px;
}

.contrib-card__ava {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  color: #fff;
  font-size: 15px;
  font-weight: 700;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.contrib-card__who {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.contrib-card__name {
  font-size: 14px;
  font-weight: 600;
  color: var(--ink-900, #1f2937);
  display: flex;
  align-items: center;
  gap: 6px;
}

.contrib-card__role {
  font-size: 12px;
  color: var(--ink-300);
}

.contrib-card__nums {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
}

.contrib-num {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
}

.contrib-num__value {
  font-size: 18px;
  font-weight: 800;
  color: var(--ink-900, #1f2937);
}

.contrib-num__value--done {
  color: #67c23a;
}

.contrib-num__value--dlv {
  color: var(--brand-primary, #4f46e5);
}

.contrib-num__value--hand {
  color: #e6a23c;
}

.contrib-num__label {
  font-size: 11px;
  color: var(--ink-300);
}

.contrib-card__bar {
  margin-top: 10px;
}

.contrib__empty {
  font-size: 13px;
  color: var(--ink-300);
  padding: 10px 14px;
  background: var(--bg-page, #f7f8fc);
  border: 1px dashed var(--border-base);
  border-radius: var(--radius-lg);
}

.contrib__empty--hint {
  margin-top: 10px;
}

.contrib-report {
  margin-top: 18px;
}

.contrib-report__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.contrib-report__title {
  font-size: 15px;
  font-weight: 700;
  color: var(--ink-900, #1f2937);
  margin-bottom: 4px;
}

.contrib-report__sub {
  font-size: 12px;
  color: var(--ink-300);
}

.contrib-report__actions {
  display: flex;
  gap: 8px;
  flex-shrink: 0;
}

.contrib-report__body {
  margin-top: 12px;
  padding: 16px;
  background: var(--surface);
  border: 1px solid var(--border-base);
  border-radius: var(--radius-lg);
  font-family: 'JetBrains Mono', ui-monospace, Consolas, monospace;
  font-size: 12.5px;
  line-height: 1.9;
  color: var(--ink-500);
  white-space: pre-wrap;
  word-break: break-all;
  max-height: 420px;
  overflow-y: auto;
}

@media (max-width: 640px) {
  .contrib__grid {
    grid-template-columns: 1fr;
  }
}
</style>
