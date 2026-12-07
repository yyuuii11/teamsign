<script setup>
import { reactive, computed, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { projectStore } from '../../store/projectStore.js'
import { PRIORITY_OPTIONS, TASK_STATUS } from '../../constants/index.js'

/**
 * 任务表单弹窗（新建 / 编辑二合一）
 * - task 传 null 时为新建模式，传任务对象时为编辑模式
 * - 负责人只能从当前项目在册成员中选择（已退出成员不会出现）
 * - 与项目/成员弹窗共用同一套"未保存内容保护"逻辑
 */
const props = defineProps({
  modelValue: { type: Boolean, default: false },
  projectId: { type: String, required: true },
  task: { type: Object, default: null },
})
const emit = defineEmits(['update:modelValue', 'saved'])

const isEdit = computed(() => !!props.task)

const project = computed(() => projectStore.getProject(props.projectId))
const members = computed(() => project.value?.members ?? [])

/**
 * 原负责人是否已退出项目（仅编辑模式）。
 * 已退出成员不在 members 下拉中，需要单独处理显示与校验
 */
const exitedAssignee = computed(() => {
  if (!isEdit.value || !form.assigneeId) return null
  const stillInGroup = members.value.some((member) => member.id === form.assigneeId)
  if (stillInGroup) return null
  // 在历史成员中查姓名，保证显示"姓名（已退出）"而不是内部 ID
  return projectStore.getMemberById(props.projectId, form.assigneeId)
})

/** 已退出负责人的提示文案：未完成任务要求重新分配；已完成任务保留姓名但返工时需重新分配 */
const exitedHint = computed(() => {
  if (!exitedAssignee.value) return ''
  const name = exitedAssignee.value?.name ?? '原负责人'
  if (props.task?.status === 'done') {
    return `原负责人「${name}」已退出项目。已完成任务会保留其姓名；如需返工（改为进行中/待办），请重新分配负责人。`
  }
  return `原负责人「${name}」已退出项目且该任务尚未交接，请重新分配给当前在组成员。`
})

const formRef = ref(null)
const form = reactive({
  name: '',
  description: '',
  assigneeId: '',
  dueDate: '',
  priority: 'medium',
  status: 'todo',
})

// 记录弹窗打开时的表单内容，用于判断用户是否做了改动
const initialSnapshot = ref({})

// 配合 destroy-on-close：每次打开弹窗时按当前模式初始化表单
watch(
  () => props.modelValue,
  (visible) => {
    if (!visible) return
    form.name = props.task?.name ?? ''
    form.description = props.task?.description ?? ''
    form.assigneeId = props.task?.assigneeId ?? ''
    form.dueDate = props.task?.dueDate ?? ''
    form.priority = props.task?.priority ?? 'medium'
    form.status = props.task?.status ?? 'todo' // 新建任务一律从待办开始
    initialSnapshot.value = { ...form }
  }
)

/** 表单相对打开时是否有任何改动 */
const isDirty = computed(() =>
  Object.keys(initialSnapshot.value).some((key) => form[key] !== initialSnapshot.value[key])
)

/** 关闭前的统一入口：无改动直接关闭；有改动先确认 */
function confirmDiscardOr(proceed) {
  if (!isDirty.value) {
    proceed()
    return
  }
  ElMessageBox.confirm('表单内容尚未保存，确定放弃本次操作吗？', '放弃修改', {
    type: 'warning',
    confirmButtonText: '放弃修改',
    cancelButtonText: '继续编辑',
  })
    .then(proceed)
    .catch(() => {}) // 用户选择继续编辑：不做任何操作
}

/** "取消"按钮触发 */
function requestClose() {
  confirmDiscardOr(() => emit('update:modelValue', false))
}

/** 右上角关闭按钮和 ESC 键触发：统一走 requestClose 的受控关闭，不用 done 回调 */
function handleBeforeClose() {
  requestClose()
}

const rules = {
  name: [
    {
      validator: (rule, value, callback) => {
        const trimmed = (value || '').trim()
        if (!trimmed) callback(new Error('请输入任务名称'))
        else if (trimmed.length > 30) callback(new Error('任务名称不能超过 30 个字符'))
        else callback()
      },
      trigger: 'blur',
    },
  ],
  description: [{ max: 200, message: '任务描述不能超过 200 个字符', trigger: 'blur' }],
}

async function handleSubmit() {
  const valid = await formRef.value.validate().catch(() => false)
  if (!valid) return

  // 业务校验：未完成任务不能由已退出成员负责（已完成任务保留原负责人，返工时必须重新分配）
  if (form.status !== 'done' && form.assigneeId && exitedAssignee.value) {
    ElMessage.error('未完成任务不能分配给已退出的成员，请重新选择当前在组成员')
    return
  }

  const payload = {
    name: form.name.trim(),
    description: form.description.trim(),
    assigneeId: form.assigneeId || null,
    dueDate: form.dueDate,
    priority: form.priority,
    status: form.status,
  }
  // 数据层保存失败时返回 null，保持弹窗打开，不让用户误以为保存成功
  const result = isEdit.value
    ? projectStore.updateTask(props.projectId, props.task.id, payload)
    : projectStore.addTask(props.projectId, payload)

  if (!result) {
    ElMessage.error('保存失败，数据未能写入本地存储')
    return
  }
  ElMessage.success(isEdit.value ? '任务已更新' : '任务创建成功')
  emit('saved')
  emit('update:modelValue', false)
}
</script>

<template>
  <el-dialog
    :model-value="modelValue"
    destroy-on-close
    append-to-body
    :title="isEdit ? '编辑任务' : '新建任务'"
    width="min(92vw, 480px)"
    :close-on-click-modal="false"
    :before-close="handleBeforeClose"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <el-form ref="formRef" :model="form" :rules="rules" label-position="top">
      <el-form-item label="任务名称" prop="name">
        <el-input
          v-model="form.name"
          maxlength="30"
          show-word-limit
          placeholder="例如：制作答辩 PPT"
        />
      </el-form-item>

      <el-form-item label="任务描述" prop="description">
        <el-input
          v-model="form.description"
          type="textarea"
          :rows="3"
          maxlength="200"
          show-word-limit
          placeholder="补充任务的具体要求（可选）"
        />
      </el-form-item>

      <el-form-item label="负责人" prop="assigneeId">
        <!-- 原负责人已退出时：给出警示，并在下拉中灰显其姓名（不显示内部 ID） -->
        <el-alert
          v-if="exitedHint"
          class="task-form__alert"
          :title="exitedHint"
          type="warning"
          :closable="false"
          show-icon
        />
        <el-select
          v-model="form.assigneeId"
          clearable
          placeholder="请选择负责人（可选）"
          style="width: 100%"
        >
          <el-option
            v-for="member in members"
            :key="member.id"
            :label="`${member.name}（${member.role || '组员'}）`"
            :value="member.id"
          />
          <!-- 已退出的原负责人：仅用于显示当前值对应的姓名，灰显不可再选 -->
          <el-option
            v-if="exitedAssignee"
            :key="form.assigneeId"
            :label="`${exitedAssignee?.name ?? '原负责人'}（已退出）`"
            :value="form.assigneeId"
            disabled
          />
        </el-select>
        <p v-if="members.length === 0" class="task-form__tip">
          本项目还没有成员，请先在成员管理中添加成员，再为其分配任务。
        </p>
      </el-form-item>

      <el-form-item label="截止日期" prop="dueDate">
        <el-date-picker
          v-model="form.dueDate"
          type="date"
          value-format="YYYY-MM-DD"
          placeholder="选择截止日期（可选）"
          style="width: 100%"
        />
      </el-form-item>

      <el-form-item label="优先级" prop="priority">
        <el-radio-group v-model="form.priority">
          <el-radio-button
            v-for="item in PRIORITY_OPTIONS"
            :key="item.value"
            :value="item.value"
          >
            {{ item.label }}
          </el-radio-button>
        </el-radio-group>
      </el-form-item>

      <!-- 状态仅编辑模式下可改：新建任务一律从"待办"开始 -->
      <el-form-item v-if="isEdit" label="任务状态" prop="status">
        <el-radio-group v-model="form.status">
          <el-radio-button
            v-for="(info, key) in TASK_STATUS"
            :key="key"
            :value="key"
          >
            {{ info.label }}
          </el-radio-button>
        </el-radio-group>
      </el-form-item>
    </el-form>

    <template #footer>
      <el-button round @click="requestClose">取消</el-button>
      <el-button type="primary" round @click="handleSubmit">
        {{ isEdit ? '保存修改' : '创建任务' }}
      </el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.task-form__tip {
  font-size: 12px;
  color: var(--ink-300);
  margin-top: 6px;
  line-height: 1.5;
}

.task-form__alert {
  margin-bottom: 8px;
  width: 100%;
}

:deep(.el-dialog) {
  border-radius: var(--radius-lg);
}
</style>
