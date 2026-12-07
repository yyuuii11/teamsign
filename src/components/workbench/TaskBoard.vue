<script setup>
import { computed } from 'vue'
import { TASK_STATUS } from '../../constants/index.js'
import TaskBoardCard from './TaskBoardCard.vue'

/**
 * 三列任务看板：待办 / 进行中 / 已完成
 * - 每列接收已按当前排序规则排好序的任务，列内顺序与列表视图一致
 * - 状态快捷操作通过 status-change 事件交由父组件提交数据层
 */
const props = defineProps({
  /* 已排序的全部任务 */
  tasks: { type: Array, required: true },
  project: { type: Object, required: true },
})
const emit = defineEmits(['status-change', 'edit'])

/** 看板三列定义（顺序固定，任务按 status 自动归位） */
const COLUMNS = [
  { key: 'todo', empty: '还没有待办任务' },
  { key: 'doing', empty: '还没有进行中的任务' },
  { key: 'done', empty: '还没有完成的任务' },
]

const columnTasks = computed(() => {
  const map = { todo: [], doing: [], done: [] }
  props.tasks.forEach((task) => {
    if (map[task.status]) map[task.status].push(task)
  })
  return map
})
</script>

<template>
  <div class="task-board">
    <div v-for="column in COLUMNS" :key="column.key" class="task-board__column">
      <div class="task-board__head">
        <h3 class="task-board__title">
          <span
            class="task-board__indicator"
            :class="`task-board__indicator--${column.key}`"
          ></span>
          {{ TASK_STATUS[column.key].label }}
        </h3>
        <span class="task-board__count">{{ columnTasks[column.key].length }}</span>
      </div>

      <div class="task-board__list">
        <TaskBoardCard
          v-for="task in columnTasks[column.key]"
          :key="task.id"
          :task="task"
          :project="project"
          @status-change="(task, status) => emit('status-change', task, status)"
          @edit="(task) => emit('edit', task)"
        />
        <p v-if="columnTasks[column.key].length === 0" class="task-board__empty">
          {{ column.empty }}
        </p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.task-board {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 14px;
}

.task-board__column {
  background: var(--bg-page, #f7f8fc);
  border: 1px solid var(--border-base);
  border-radius: var(--radius-lg);
  padding: 12px;
  min-height: 160px;
}

.task-board__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}

.task-board__title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  font-weight: 700;
}

.task-board__indicator {
  width: 8px;
  height: 8px;
  border-radius: 50%;
}

.task-board__indicator--todo {
  background: #909399;
}

.task-board__indicator--doing {
  background: var(--brand-primary, #4f46e5);
}

.task-board__indicator--done {
  background: #67c23a;
}

.task-board__count {
  font-size: 12px;
  color: var(--ink-300);
  background: var(--surface);
  border: 1px solid var(--border-base);
  border-radius: 999px;
  padding: 1px 10px;
}

.task-board__list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.task-board__empty {
  font-size: 12px;
  color: var(--ink-300);
  text-align: center;
  padding: 18px 8px;
  line-height: 1.6;
}

/* 手机端：三列堆叠为单列，保持可读性 */
@media (max-width: 768px) {
  .task-board {
    grid-template-columns: 1fr;
  }

  .task-board__column {
    min-height: auto;
  }
}
</style>
