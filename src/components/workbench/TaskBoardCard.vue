<script setup>
import { computed, ref } from 'vue'
import { projectStore } from '../../store/projectStore.js'
import { getPriorityInfo, TASK_STATUS } from '../../constants/index.js'
import DeliverablesDialog from './DeliverablesDialog.vue'
import { formatDate } from '../../utils/format.js'

/**
 * 看板任务卡：紧凑展示名称/负责人/优先级/截止日期，附快捷状态按钮
 * - 待办：开始任务 → 进行中
 * - 进行中：标记完成 → 已完成；退回待办
 * - 已完成：重新打开 → 进行中（返工场景）
 * 状态变化由父组件统一提交到数据层，保存失败会整体回滚并提示
 */
const props = defineProps({
  task: { type: Object, required: true },
  project: { type: Object, required: true },
})
const emit = defineEmits(['status-change', 'edit'])

const priority = computed(() => getPriorityInfo(props.task.priority))
const status = computed(() => TASK_STATUS[props.task.status] || TASK_STATUS.todo)

const assignee = computed(() => {
  if (!props.task.assigneeId) return null
  return projectStore.getMemberById(props.project.id, props.task.assigneeId)
})

/** 负责人是否已退出项目（用于显示"（已退出）"标记） */
const assigneeExited = computed(() => {
  if (!props.task.assigneeId) return false
  return !props.project.members.some((member) => member.id === props.task.assigneeId)
})

/* ---- 成果留痕（核心功能 4）---- */
const deliverablesVisible = ref(false)
const deliverableCount = computed(() => (props.task.deliverables || []).length)
</script>

<template>
  <article class="board-card">
    <div class="board-card__head">
      <h4 class="board-card__name" :title="task.name">{{ task.name }}</h4>
      <el-tag :type="priority.tag" size="small" effect="light" round>
        {{ priority.label }}
      </el-tag>
    </div>

    <p v-if="task.description" class="board-card__desc">{{ task.description }}</p>

    <div class="board-card__meta">
      <span class="board-card__assignee">
        <template v-if="assignee">
          <i class="board-card__dot" :style="{ backgroundColor: assignee.color }"></i>
          {{ assignee.name }}{{ assigneeExited ? '（已退出）' : '' }}
        </template>
        <template v-else>未分配</template>
      </span>
      <span v-if="task.dueDate" class="board-card__due">{{ task.dueDate }}</span>
    </div>

    <div class="board-card__actions">
      <el-button
        v-if="task.status === 'todo'"
        text
        type="primary"
        size="small"
        @click="emit('status-change', task, 'doing')"
      >
        开始任务
      </el-button>
      <template v-else-if="task.status === 'doing'">
        <el-button text type="success" size="small" @click="emit('status-change', task, 'done')">
          标记完成
        </el-button>
        <el-button text size="small" @click="emit('status-change', task, 'todo')">
          退回待办
        </el-button>
      </template>
      <template v-else-if="task.status === 'done'">
        <el-button text type="warning" size="small" @click="emit('status-change', task, 'doing')">
          重新打开
        </el-button>
      </template>
      <el-button text size="small" @click="deliverablesVisible = true">
        成果{{ deliverableCount > 0 ? ` ${deliverableCount}` : '' }}
      </el-button>
      <el-button text size="small" @click="emit('edit', task)">编辑</el-button>
    </div>

    <!-- 成果提交与历史版本弹窗 -->
    <DeliverablesDialog v-model="deliverablesVisible" :project="project" :task="task" />
  </article>
</template>

<style scoped>
.board-card {
  background: var(--surface);
  border: 1px solid var(--border-base);
  border-radius: var(--radius-lg);
  padding: 12px 14px;
  box-shadow: var(--shadow-card);
}

.board-card__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
}

.board-card__name {
  font-size: 14px;
  font-weight: 600;
  line-height: 1.4;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
}

.board-card__desc {
  font-size: 12px;
  color: var(--ink-500);
  margin-top: 6px;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.board-card__meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 8px;
  font-size: 12px;
  color: var(--ink-300);
}

.board-card__assignee {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.board-card__dot {
  width: 9px;
  height: 9px;
  border-radius: 50%;
  flex-shrink: 0;
}

.board-card__due {
  flex-shrink: 0;
}

.board-card__actions {
  display: flex;
  align-items: center;
  gap: 2px;
  margin-top: 6px;
}

/* 压缩 Element Plus 文本按钮的默认间距，让快捷操作更紧凑 */
.board-card__actions :deep(.el-button + .el-button) {
  margin-left: 4px;
}
</style>
