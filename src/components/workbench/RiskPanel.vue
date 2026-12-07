<script setup>
import { computed } from 'vue'
import { projectStore } from '../../store/projectStore.js'
import { RISK_LEVELS } from '../../utils/riskAssess.js'
import { getPriorityInfo } from '../../constants/index.js'

/**
 * 风险提醒面板（核心功能 3）：展示逾期 / 今日截止 / 临期任务清单
 * - 点击条目打开对应任务的编辑弹窗，快速调整截止日期或状态
 * - 无风险任务时显示安全提示
 */
const props = defineProps({
  /* 已排序的风险条目：{ level, days, note, task } */
  risks: { type: Array, required: true },
  project: { type: Object, required: true },
})
const emit = defineEmits(['edit'])

const countByLevel = computed(() => {
  const map = { overdue: 0, today: 0, soon: 0 }
  props.risks.forEach((item) => {
    map[item.level] += 1
  })
  return map
})

const hasOverdue = computed(() => countByLevel.value.overdue > 0)

/** 负责人姓名（含已退出成员，避免显示内部 ID） */
function assigneeLabel(task) {
  if (!task.assigneeId) return '未分配'
  const member = projectStore.getMemberById(props.project.id, task.assigneeId)
  if (!member) return '未分配'
  const exited = !props.project.members.some((item) => item.id === member.id)
  return exited ? `${member.name}（已退出）` : member.name
}

function priorityLabel(task) {
  return getPriorityInfo(task.priority).label
}
</script>

<template>
  <div class="risk-panel">
    <div v-if="risks.length" class="risk-panel__list">
      <button
        v-for="item in risks"
        :key="item.task.id"
        type="button"
        class="risk-panel__item"
        :class="`risk-panel__item--${item.level}`"
        :title="`点击编辑「${item.task.name}」`"
        @click="emit('edit', item.task)"
      >
        <el-tag
          :type="RISK_LEVELS[item.level].tag"
          :effect="item.level === 'soon' ? 'light' : 'dark'"
          size="small"
          round
        >
          {{ RISK_LEVELS[item.level].label }}
        </el-tag>
        <span class="risk-panel__name">{{ item.task.name }}</span>
        <el-tag
          :type="getPriorityInfo(item.task.priority).tag"
          size="small"
          effect="light"
          round
        >
          {{ priorityLabel(item.task) }}
        </el-tag>
        <span class="risk-panel__assignee">{{ assigneeLabel(item.task) }}</span>
        <span class="risk-panel__due">{{ item.task.dueDate }}</span>
        <span class="risk-panel__note">{{ item.note }}</span>
        <span class="risk-panel__edit">编辑 →</span>
      </button>
    </div>

    <p v-else class="risk-panel__safe">
      当前没有逾期或临期任务，项目节奏健康。继续保持！
    </p>

    <p v-if="risks.length" class="risk-panel__legend">
      <strong>风险规则</strong>：已完成任务不参与预警；未设置截止日期的任务不参与逾期计算；
      截止日期早于今天为<strong>「已逾期」</strong>，今天为<strong>「今日截止」</strong>，
      未来 3 天内为<strong>「临期」</strong>。点击任意条目可直接编辑对应任务。
    </p>
  </div>
</template>

<style scoped>
.risk-panel__list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

/* 整行可点击：button 语义清晰且自带键盘可达性 */
.risk-panel__item {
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

.risk-panel__item:hover {
  background: var(--surface);
  border-color: var(--brand-primary, #4f46e5);
}

.risk-panel__item--overdue {
  border-left: 3px solid #f56c6c; /* 红：逾期 */
}

.risk-panel__item--today {
  border-left: 3px solid #e6a23c; /* 橙：今日截止 */
}

.risk-panel__item--soon {
  border-left: 3px solid #f0c541; /* 黄：临期 */
}

.risk-panel__name {
  font-size: 14px;
  font-weight: 600;
  color: var(--ink-900, #1f2937);
  min-width: 0;
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.risk-panel__assignee,
.risk-panel__due,
.risk-panel__note {
  font-size: 12px;
  color: var(--ink-300);
  flex-shrink: 0;
}

.risk-panel__note {
  font-weight: 600;
  color: #f0c541; /* 临期：黄 */
}

/* 点击入口提示：平时淡色显示，悬浮时加深，明确"整行可点击编辑" */
.risk-panel__edit {
  font-size: 12px;
  font-weight: 500;
  color: var(--brand-primary, #4f46e5);
  opacity: 0.45;
  flex-shrink: 0;
  transition: opacity 0.2s ease;
}

.risk-panel__item:hover .risk-panel__edit {
  opacity: 1;
}

.risk-panel__item--today .risk-panel__note {
  color: #e6a23c; /* 今日截止：橙 */
}

.risk-panel__item--overdue .risk-panel__note {
  color: #f56c6c; /* 逾期：红 */
}

.risk-panel__safe {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 14px 16px;
  background: #f0f9eb;
  border: 1px solid #e1f3d8;
  border-radius: var(--radius-lg);
  color: #67c23a;
  font-size: 13px;
  font-weight: 500;
}

.risk-panel__legend {
  margin-top: 12px;
  font-size: 13px;
  color: var(--ink-500);
  line-height: 1.7;
}

.risk-panel__legend strong {
  color: var(--ink-900, #1f2937);
  font-weight: 600;
}

@media (max-width: 768px) {
  .risk-panel__name {
    flex-basis: 100%;
  }
}
</style>
