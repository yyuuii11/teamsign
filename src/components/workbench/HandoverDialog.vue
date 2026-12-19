<script setup>
import { reactive, computed, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { projectStore } from '../../store/projectStore.js'
import { getPriorityInfo } from '../../constants/index.js'
import MemberFormDialog from './MemberFormDialog.vue'

/**
 * 成员退出与职责交接弹窗：
 * - 展示退出成员的姓名、身份与全部未完成任务，逐项指定新负责人（可选在组成员或新增成员）
 * - 组长退出时必须先确定接任组长：名下未完成任务默认全部转交新组长，仍可逐项修改
 * - 确认时一次性调用数据层 exitMember（原子操作：组长变更 + 任务交接 + 成员移出）
 * - 取消或关闭不做任何修改；已完成任务的历史负责人与成果记录保持不变
 */
const props = defineProps({
  modelValue: { type: Boolean, default: false },
  projectId: { type: String, required: true },
  member: { type: Object, default: null },
})
const emit = defineEmits(['update:modelValue', 'saved'])

const project = computed(() => projectStore.getProject(props.projectId))

/** 退出成员是否为组长（决定是否涉及组长身份交接） */
const isLeaderExit = computed(() => props.member?.role === '组长')

/** 退出成员之外的其他在任组长数量（用于区分"唯一组长"与"历史多组长异常"） */
const otherLeaderCount = computed(() => {
  const members = project.value?.members ?? []
  return members.filter((m) => m.role === '组长' && m.id !== props.member?.id).length
})

/**
 * 是否必须交接组长身份：
 * - 唯一组长退出 → 必须先确定新组长（项目不能没有组长）
 * - 存在其他组长（历史多组长异常）→ 直接退出并保留其余组长，异常由修复提示处理
 */
const soleLeaderExit = computed(() => isLeaderExit.value && otherLeaderCount.value === 0)

/** 待移出成员名下的未完成任务（已完成任务不交接，保留原负责人） */
const unfinishedTasks = computed(() => {
  const tasks = project.value?.tasks ?? []
  return tasks.filter((task) => task.assigneeId === props.member?.id && task.status !== 'done')
})

/** 可接手的人选：本项目其他在册成员（含组长） */
const candidates = computed(() => {
  const members = project.value?.members ?? []
  return members.filter((member) => member.id !== props.member?.id)
})

// 交接选择：taskId → 新负责人 ID
const selections = reactive({})

// 接任组长（仅组长退出时使用）：在组成员 ID
const newLeaderId = ref('')

// 交接原因（选填）：同一批交接共用，将写入每个任务的交接历史
const reason = ref('')

// 每次打开时清空上一次的选择
watch(
  () => props.modelValue,
  (visible) => {
    if (!visible) return
    Object.keys(selections).forEach((key) => delete selections[key])
    unfinishedTasks.value.forEach((task) => {
      selections[task.id] = ''
    })
    newLeaderId.value = ''
    reason.value = ''
  }
)

// 组长退出：确定新组长后，名下未完成任务默认全部转交（仍可逐项单独修改）
watch(newLeaderId, (id) => {
  if (!id) return
  unfinishedTasks.value.forEach((task) => {
    selections[task.id] = id
  })
})

// 交接中途补充人选：内嵌添加成员弹窗（保存后候选人列表自动刷新）
const addMemberVisible = ref(false)

/** 取消交接：直接关闭，任务与成员数据不做任何修改 */
function requestClose() {
  emit('update:modelValue', false)
}

function handleConfirm() {
  // 唯一组长退出：必须先确定接任组长，避免项目没有组长
  if (soleLeaderExit.value && !newLeaderId.value) {
    ElMessage.warning('请先选择或添加接任组长，项目不能没有组长')
    return
  }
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
  // 数据层原子操作：组长变更（仅唯一组长退出时）+ 任务交接 + 成员移出一次性完成
  const options = soleLeaderExit.value ? { newLeaderId: newLeaderId.value } : {}
  if (projectStore.exitMember(props.projectId, props.member.id, handovers, options)) {
    ElMessage.success(
      soleLeaderExit.value
        ? `已完成交接，「${props.member.name}」已移出项目，组长已变更`
        : `已完成交接，「${props.member.name}」已移出项目`
    )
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
    title="成员退出与职责交接"
    width="min(92vw, 600px)"
    :close-on-click-modal="false"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <!-- 退出成员信息：姓名 + 身份 + 待交接任务数 -->
    <div class="handover__summary">
      <span class="handover__avatar" :style="{ backgroundColor: member?.color }">
        {{ member?.name?.slice(0, 1) }}
      </span>
      <div>
        <p class="handover__title">
          「{{ member?.name }}」
          <span class="handover__role" :class="{ 'handover__role--leader': isLeaderExit }">
            {{ isLeaderExit ? '组长' : '组员' }}
          </span>
        </p>
        <p class="handover__sub">
          名下有 <b>{{ unfinishedTasks.length }}</b> 项未完成任务需要交接。
          已完成任务的历史负责人、成果与贡献记录将全部保留。
        </p>
      </div>
    </div>

    <!-- 唯一组长退出：先确定接任组长（项目不能没有组长） -->
    <div v-if="soleLeaderExit" class="handover__leader">
      <p class="handover__leader-label">
        <span class="handover__step-num">1</span>
        选择新组长
        <span class="handover__leader-tip">原组长的未完成任务将默认全部转交给新组长，可在下方逐项调整</span>
      </p>
      <div class="handover__leader-row">
        <el-select
          v-model="newLeaderId"
          :placeholder="candidates.length ? '从现有成员中选择新组长' : '暂无成员，请先添加'"
          :disabled="candidates.length === 0"
          style="flex: 1"
        >
          <el-option
            v-for="candidate in candidates"
            :key="candidate.id"
            :label="`${candidate.name}（${candidate.role || '组员'}）`"
            :value="candidate.id"
          />
        </el-select>
        <el-button round @click="addMemberVisible = true">＋ 新增成员接任</el-button>
      </div>
      <p v-if="candidates.length === 0" class="handover__empty-tip">
        项目中没有其他成员，请先添加一位新成员（可在添加时选择「组长」身份）。
      </p>
    </div>

    <!-- 多组长历史异常：直接退出并保留其余组长，退出后由修复提示处理 -->
    <p v-if="isLeaderExit && !soleLeaderExit" class="handover__no-task handover__anomaly">
      项目当前存在多名组长（角色异常数据）。本次退出将直接移出该成员并保留其余组长；
      退出后请按页面提示选择保留哪一位组长。
    </p>

    <!-- 未完成任务逐项交接 -->
    <div v-if="unfinishedTasks.length" class="handover__tasks">
      <p class="handover__tasks-label">
        <span v-if="soleLeaderExit" class="handover__step-num">2</span>
        交接未完成任务（{{ unfinishedTasks.length }} 项）
      </p>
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
            placeholder="选择接任者"
            style="width: 190px"
          >
            <el-option
              v-for="candidate in candidates"
              :key="candidate.id"
              :label="`${candidate.name}（${candidate.role || '组员'}${candidate.id === newLeaderId ? ' · 新组长' : ''}）`"
              :value="candidate.id"
            />
          </el-select>
        </div>
      </div>
    </div>
    <p v-else class="handover__no-task">
      该成员没有未完成任务，无需交接任务{{ soleLeaderExit ? '，只需确定新组长' : '' }}。
    </p>

    <!-- 普通组员退出：补充人选入口 -->
    <div v-if="!soleLeaderExit && unfinishedTasks.length" class="handover__add">
      <el-button round @click="addMemberVisible = true">＋ 新增成员接任</el-button>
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
  display: flex;
  align-items: center;
  gap: 8px;
}

.handover__role {
  flex-shrink: 0;
  font-size: 11px;
  font-weight: 700;
  color: var(--ink-500);
  background: #eef0f6;
  border-radius: var(--radius-pill, 999px);
  padding: 2px 10px;
}

.handover__role--leader {
  color: #7c3aed;
  background: rgba(124, 58, 237, 0.1);
}

.handover__sub {
  font-size: 12px;
  color: var(--ink-500);
  line-height: 1.6;
}

/* ---- 组长交接步骤 ---- */
.handover__leader {
  border: 1px solid rgba(124, 58, 237, 0.3);
  background: linear-gradient(90deg, rgba(124, 58, 237, 0.06), rgba(59, 130, 246, 0.06));
  border-radius: var(--radius-lg);
  padding: 14px 16px;
  margin-bottom: 16px;
}

.handover__leader-label {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  font-weight: 700;
  margin-bottom: 10px;
  flex-wrap: wrap;
}

.handover__step-num {
  flex-shrink: 0;
  width: 20px;
  height: 20px;
  display: inline-grid;
  place-items: center;
  border-radius: 50%;
  background: var(--brand-gradient, linear-gradient(135deg, #7c3aed, #4f46e5));
  color: #fff;
  font-size: 12px;
  font-weight: 700;
}

.handover__leader-tip {
  font-size: 11px;
  font-weight: 400;
  color: var(--ink-300);
}

.handover__leader-row {
  display: flex;
  gap: 10px;
  align-items: center;
}

/* ---- 任务交接步骤 ---- */
.handover__tasks-label {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 14px;
  font-weight: 700;
  margin-bottom: 10px;
}

.handover__list {
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-height: 240px;
  overflow-y: auto;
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

.handover__no-task {
  font-size: 13px;
  color: var(--ink-500);
  background: #f5f6fb;
  border-radius: var(--radius-lg);
  padding: 12px 14px;
  margin-bottom: 14px;
}

.handover__anomaly {
  color: #b45309;
  background: #fef3c7;
  line-height: 1.6;
}

.handover__empty-tip {
  font-size: 13px;
  color: #b45309;
  background: #fef3c7;
  border-radius: var(--radius-md, 8px);
  padding: 10px 14px;
  margin-top: 10px;
}

.handover__add {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 14px;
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
