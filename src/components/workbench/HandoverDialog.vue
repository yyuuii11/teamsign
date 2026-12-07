<script setup>
import { reactive, computed, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { projectStore } from '../../store/projectStore.js'
import { getPriorityInfo } from '../../constants/index.js'
import MemberFormDialog from './MemberFormDialog.vue'

/**
 * 成员退出交接弹窗：
 * - 展示待移出成员名下的全部未完成任务，逐项选择新的负责人
 * - 确认时一次性调用数据层 exitMember（原子操作），全部成功才移出成员
 * - 取消或关闭不做任何修改；"添加新成员"可在交接中途补充人选
 */
const props = defineProps({
  modelValue: { type: Boolean, default: false },
  projectId: { type: String, required: true },
  member: { type: Object, default: null },
})
const emit = defineEmits(['update:modelValue', 'saved'])

const project = computed(() => projectStore.getProject(props.projectId))

/** 待移出成员名下的未完成任务（已完成任务不交接，保留原负责人） */
const unfinishedTasks = computed(() => {
  const tasks = project.value?.tasks ?? []
  return tasks.filter((task) => task.assigneeId === props.member?.id && task.status !== 'done')
})

/** 可接手的新负责人：本项目其他在册成员 */
const candidates = computed(() => {
  const members = project.value?.members ?? []
  return members.filter((member) => member.id !== props.member?.id)
})

// 交接选择：taskId → 新负责人 ID
const selections = reactive({})

// 交接原因（选填）：同一批交接共用，将写入每个任务的交接历史
const reason = ref('')

// 每次打开时初始化为空选择
watch(
  () => props.modelValue,
  (visible) => {
    if (!visible) return
    Object.keys(selections).forEach((key) => delete selections[key])
    unfinishedTasks.value.forEach((task) => {
      selections[task.id] = ''
    })
    reason.value = ''
  }
)

// 交接中途补充人选：内嵌添加成员弹窗（保存后候选人列表自动刷新）
const addMemberVisible = ref(false)

/** 取消交接：直接关闭，任务与成员数据不做任何修改 */
function requestClose() {
  emit('update:modelValue', false)
}

function handleConfirm() {
  const missing = unfinishedTasks.value.some((task) => !selections[task.id])
  if (missing) {
    ElMessage.warning('请为每一项未完成任务选择新的负责人')
    return
  }
  const handovers = unfinishedTasks.value.map((task) => ({
    taskId: task.id,
    newAssigneeId: selections[task.id],
    reason: reason.value.trim(),
  }))
  // 数据层原子操作：全部交接成功才移出成员；失败则一切保持原样
  if (projectStore.exitMember(props.projectId, props.member.id, handovers)) {
    ElMessage.success(`已完成交接，「${props.member.name}」已移出项目`)
    emit('saved')
    emit('update:modelValue', false)
  } else {
    ElMessage.error('交接失败，所有数据保持原样，请重试')
  }
}
</script>

<template>
  <el-dialog
    :model-value="modelValue"
    destroy-on-close
    append-to-body
    title="任务交接"
    width="min(92vw, 560px)"
    :close-on-click-modal="false"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <div class="handover__summary">
      <span class="handover__avatar" :style="{ backgroundColor: member?.color }">
        {{ member?.name?.slice(0, 1) }}
      </span>
      <div>
        <p class="handover__title">
          「{{ member?.name }}」名下有 {{ unfinishedTasks.length }} 项未完成任务
        </p>
        <p class="handover__sub">
          请为它们指定新的负责人，全部交接完成后该成员才会移出项目。已完成任务将保留原负责人记录。
        </p>
      </div>
    </div>

    <div class="handover__list">
      <div v-for="task in unfinishedTasks" :key="task.id" class="handover__row">
        <div class="handover__task">
          <p class="handover__task-name">{{ task.name }}</p>
          <p class="handover__task-meta">
            优先级：{{ getPriorityInfo(task.priority).label }}
            <template v-if="task.dueDate"> · 截止 {{ task.dueDate }}</template>
          </p>
        </div>
        <el-select
          v-model="selections[task.id]"
          :placeholder="candidates.length ? '选择新负责人' : '暂无可选成员'"
          :disabled="candidates.length === 0"
          style="width: 180px"
        >
          <el-option
            v-for="candidate in candidates"
            :key="candidate.id"
            :label="`${candidate.name}（${candidate.role || '组员'}）`"
            :value="candidate.id"
          />
        </el-select>
      </div>
    </div>

    <p v-if="candidates.length === 0" class="handover__empty-tip">
      项目中没有其他成员可以接手任务，请先添加一位新成员。
    </p>

    <div class="handover__add">
      <el-button round @click="addMemberVisible = true">＋ 添加新成员</el-button>
      <span class="handover__add-tip">添加后将立即出现在上方负责人选项中</span>
    </div>

    <!-- 交接原因：选填，可选择预设项或自行输入 -->
    <div class="handover__reason">
      <p class="handover__reason-label">交接原因（选填，将记录到每个任务的交接历史中）</p>
      <el-select
        v-model="reason"
        filterable
        allow-create
        default-first-option
        clearable
        placeholder="选择或输入交接原因"
        style="width: 100%"
      >
        <el-option label="退出项目" value="退出项目" />
        <el-option label="重新调整分工" value="重新调整分工" />
      </el-select>
    </div>

    <template #footer>
      <el-button round @click="requestClose">取消</el-button>
      <el-button type="danger" round @click="handleConfirm">确认交接并移出成员</el-button>
    </template>

    <!-- 交接中途快速补充成员 -->
    <MemberFormDialog v-model="addMemberVisible" :project-id="projectId" />
  </el-dialog>
</template>

<style scoped>
.handover__summary {
  display: flex;
  align-items: flex-start;
  gap: 14px;
  padding: 14px 16px;
  background: #f5f6fb;
  border-radius: var(--radius-lg);
  margin-bottom: 16px;
}

.handover__avatar {
  flex-shrink: 0;
  width: 40px;
  height: 40px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  color: #fff;
  font-size: 16px;
  font-weight: 700;
}

.handover__title {
  font-size: 15px;
  font-weight: 600;
  margin-bottom: 4px;
}

.handover__sub {
  font-size: 12px;
  color: var(--ink-500);
  line-height: 1.6;
}

.handover__list {
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-height: 260px;
  overflow-y: auto;
  margin-bottom: 14px;
}

.handover__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 14px;
  border: 1px solid var(--border-base);
  border-radius: var(--radius-lg);
}

.handover__task {
  flex: 1;
  min-width: 0;
}

.handover__task-name {
  font-size: 14px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.handover__task-meta {
  font-size: 12px;
  color: var(--ink-300);
  margin-top: 4px;
}

.handover__empty-tip {
  font-size: 13px;
  color: #b45309;
  background: #fef3c7;
  border-radius: var(--radius-md, 8px);
  padding: 10px 14px;
  margin-bottom: 14px;
}

.handover__add {
  display: flex;
  align-items: center;
  gap: 12px;
}

.handover__add-tip {
  font-size: 12px;
  color: var(--ink-300);
}

.handover__reason {
  margin-top: 16px;
}

.handover__reason-label {
  font-size: 13px;
  color: var(--ink-500);
  margin-bottom: 8px;
}

:deep(.el-dialog) {
  border-radius: var(--radius-lg);
}
</style>
