<script setup>
import { computed } from 'vue'
import { projectStore } from '../../store/projectStore.js'
import { formatDateTime } from '../../utils/format.js'

/**
 * 交接历史弹窗：按时间顺序展示任务的每次交接
 * - 记录包含原负责人、新负责人、交接时间（精确到分钟）与交接原因
 * - 兼容旧格式记录（无 reason 字段时显示"未填写原因"）
 * - 原负责人/新负责人可能已退出项目，getMemberById 会在历史成员中查找
 */
const props = defineProps({
  modelValue: { type: Boolean, default: false },
  project: { type: Object, required: true },
  task: { type: Object, default: null },
})
const emit = defineEmits(['update:modelValue'])

const records = computed(() => {
  const list = props.task?.handovers || []
  return [...list]
    .sort((a, b) => a.at - b.at) // 按时间正序，完整保留多次交接
    .map((record) => ({
      from: projectStore.getMemberById(props.project.id, record.fromId)?.name || '未知成员',
      to: projectStore.getMemberById(props.project.id, record.toId)?.name || '未知成员',
      time: formatDateTime(record.at),
      reason: record.reason || '未填写原因',
    }))
})

function requestClose() {
  emit('update:modelValue', false)
}
</script>

<template>
  <el-dialog
    :model-value="modelValue"
    append-to-body
    title="交接历史"
    width="min(92vw, 520px)"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <p class="hh-sub">
      任务「{{ task?.name }}」共发生 {{ records.length }} 次交接，按时间顺序展示。
    </p>

    <el-timeline class="hh-timeline">
      <el-timeline-item
        v-for="(record, index) in records"
        :key="index"
        :timestamp="record.time"
        placement="top"
        :type="index === records.length - 1 ? 'primary' : ''"
      >
        <p class="hh-line">
          <span class="hh-from">{{ record.from }}</span>
          <span class="hh-arrow">→</span>
          <span class="hh-to">{{ record.to }}</span>
        </p>
        <p class="hh-reason">交接原因：{{ record.reason }}</p>
      </el-timeline-item>
    </el-timeline>

    <template #footer>
      <el-button round @click="requestClose">关闭</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.hh-sub {
  font-size: 13px;
  color: var(--ink-500);
  margin-bottom: 16px;
}

.hh-timeline {
  max-height: 320px;
  overflow-y: auto;
  padding-left: 4px;
}

.hh-line {
  font-size: 14px;
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: 8px;
}

.hh-arrow {
  color: var(--ink-300);
}

.hh-reason {
  font-size: 12px;
  color: var(--ink-300);
  margin-top: 4px;
}

/* 弹窗宽度用 min(92vw, 520px)，手机端自动收窄，无需媒体查询 */

:deep(.el-dialog) {
  border-radius: var(--radius-lg);
}
</style>
