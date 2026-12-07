<script setup>
import { computed, ref } from 'vue'
import { projectStore } from '../../store/projectStore.js'
import { getPriorityInfo, TASK_STATUS } from '../../constants/index.js'
import HandoverHistoryDialog from './HandoverHistoryDialog.vue'
import DeliverablesDialog from './DeliverablesDialog.vue'

/**
 * 任务卡片：名称、优先级、状态、描述、负责人、截止日期与交接记录
 * 负责人可能已退出项目，getMemberById 会在历史成员中继续查找；
 * 「已交接 X 次」为可点击入口，打开交接历史弹窗
 */
const props = defineProps({
  task: { type: Object, required: true },
  project: { type: Object, required: true },
})
defineEmits(['edit', 'remove'])

const historyVisible = ref(false)
const handoverCount = computed(() => (props.task.handovers || []).length)

/* ---- 成果留痕（核心功能 4）---- */
const deliverablesVisible = ref(false)
const deliverableCount = computed(() => (props.task.deliverables || []).length)

const priority = computed(() => getPriorityInfo(props.task.priority))
const status = computed(() => TASK_STATUS[props.task.status] || TASK_STATUS.todo)

const assignee = computed(() => {
  if (!props.task.assigneeId) return null
  return projectStore.getMemberById(props.project.id, props.task.assigneeId)
})

/** 负责人是否已退出项目（在历史成员中而不在当前在册成员里） */
const assigneeExited = computed(() => {
  if (!props.task.assigneeId) return false
  return !props.project.members.some((member) => member.id === props.task.assigneeId)
})
</script>

<template>
  <article class="task-card">
    <div class="task-card__main">
      <div class="task-card__head">
        <h3 class="task-card__name">{{ task.name }}</h3>
        <el-tag :type="priority.tag" size="small" effect="light" round>
          优先级：{{ priority.label }}
        </el-tag>
        <el-tag :type="status.tag" size="small" effect="plain" round>
          {{ status.label }}
        </el-tag>
        <!-- 未完成任务但负责人已退出（旧数据未交接）：醒目提示引导重新分配 -->
        <el-tag
          v-if="assigneeExited && task.status !== 'done'"
          type="warning"
          size="small"
          effect="light"
          round
        >
          负责人已退出
        </el-tag>
      </div>

      <p v-if="task.description" class="task-card__desc">{{ task.description }}</p>

      <div class="task-card__meta">
        <span class="task-card__assignee">
          <template v-if="assignee">
            <i class="task-card__dot" :style="{ backgroundColor: assignee.color }"></i>
            {{ assignee.name }}{{ assigneeExited ? '（已退出）' : '' }}
          </template>
          <template v-else>未分配负责人</template>
        </span>
        <span v-if="task.dueDate" class="task-card__due">截止 {{ task.dueDate }}</span>
        <!-- 交接历史入口：点击查看每次交接的负责人与原因 -->
        <button
          v-if="handoverCount > 0"
          type="button"
          class="task-card__handover"
          @click="historyVisible = true"
        >
          已交接 {{ handoverCount }} 次
        </button>
      </div>
    </div>

    <div class="task-card__actions">
      <el-button text type="primary" size="small" @click="$emit('edit', task)">
        编辑
      </el-button>
      <el-button text size="small" @click="deliverablesVisible = true">
        成果{{ deliverableCount > 0 ? ` ${deliverableCount}` : '' }}
      </el-button>
      <el-button text type="danger" size="small" @click="$emit('remove', task)">
        删除
      </el-button>
    </div>

    <!-- 成果提交与历史版本弹窗 -->
    <DeliverablesDialog v-model="deliverablesVisible" :project="project" :task="task" />

    <!-- 交接历史弹窗 -->
    <HandoverHistoryDialog v-model="historyVisible" :project="project" :task="task" />
  </article>
</template>

<style scoped>
.task-card {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  padding: 18px;
  background: var(--surface);
  border: 1px solid var(--border-base);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-card);
  transition:
    transform 0.2s ease,
    box-shadow 0.2s ease;
}

.task-card:hover {
  transform: translateY(-2px);
  box-shadow: var(--shadow-card-hover, var(--shadow-card));
}

.task-card__main {
  flex: 1;
  min-width: 0;
}

.task-card__head {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.task-card__name {
  font-size: 15px;
  font-weight: 600;
}

.task-card__desc {
  font-size: 13px;
  color: var(--ink-500);
  margin-top: 8px;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.task-card__meta {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
  margin-top: 10px;
  font-size: 12px;
  color: var(--ink-300);
}

.task-card__assignee {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--ink-500);
}

.task-card__dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
}

.task-card__handover {
  color: var(--brand-primary, #4f46e5);
  cursor: pointer;
  font-size: 12px;
  padding: 0;
  border: none;
  background: none;
  border-bottom: 1px dashed currentColor;
  line-height: 1.5;
}

.task-card__handover:hover {
  opacity: 0.75;
}

.task-card__actions {
  flex-shrink: 0;
  display: flex;
}
</style>
