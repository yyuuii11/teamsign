<script setup>
import { reactive, computed, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { projectStore } from '../../store/projectStore.js'
import { PROJECT_TYPES } from '../../constants/index.js'

/**
 * 项目表单弹窗（创建 / 编辑二合一）
 * - project 传 null 时为创建模式，传项目对象时为编辑模式
 * - 只有点击"保存"才写入数据；点取消或关闭弹窗不会影响原数据
 * - 未保存内容保护：表单有改动时，关闭前需确认放弃；无改动直接关闭
 */
const props = defineProps({
  modelValue: { type: Boolean, default: false },
  project: { type: Object, default: null },
})
const emit = defineEmits(['update:modelValue', 'saved'])

const isEdit = computed(() => !!props.project)

const formRef = ref(null)
const form = reactive({
  name: '',
  type: 'course',
  description: '',
})

// 记录弹窗打开时的表单内容，用于判断用户是否做了改动
const initialSnapshot = ref({ name: '', type: 'course', description: '' })

// 配合 destroy-on-close：每次打开弹窗时按当前模式初始化表单
watch(
  () => props.modelValue,
  (visible) => {
    if (!visible) return
    form.name = props.project?.name ?? ''
    form.type = props.project?.type ?? 'course'
    form.description = props.project?.description ?? ''
    initialSnapshot.value = { ...form }
  }
)

/** 表单相对打开时是否有任何改动（未保存保护的核心判断） */
const isDirty = computed(
  () =>
    form.name !== initialSnapshot.value.name ||
    form.type !== initialSnapshot.value.type ||
    form.description !== initialSnapshot.value.description
)

/**
 * 关闭前的统一入口：无改动直接关闭；有改动先确认。
 * 选择"继续编辑"时弹窗保持打开，已填写内容原样保留。
 */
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

/**
 * 右上角关闭按钮和 ESC 键触发（el-dialog 的 before-close 拦截）。
 * 注意：不使用 before-close 的 done 回调——异步确认后再调 done 不可靠，
 * 这里统一走 requestClose 的受控关闭（emit 通知父组件改 modelValue），
 * 保证与"取消"按钮行为完全一致。
 */
function handleBeforeClose() {
  requestClose()
}

const rules = {
  name: [
    {
      validator: (rule, value, callback) => {
        if (!value || !value.trim()) callback(new Error('请输入项目名称'))
        else if (value.trim().length > 30) callback(new Error('项目名称不能超过 30 个字符'))
        else callback()
      },
      trigger: 'blur',
    },
  ],
  description: [
    { max: 100, message: '项目简介不能超过 100 个字符', trigger: 'blur' },
  ],
}

async function handleSubmit() {
  const valid = await formRef.value.validate().catch(() => false)
  if (!valid) return

  const payload = {
    name: form.name.trim(),
    type: form.type,
    description: form.description.trim(),
  }
  // 数据层保存失败时返回 null，此时保持弹窗打开，不让用户误以为保存成功
  const result = isEdit.value
    ? projectStore.updateProject(props.project.id, payload)
    : projectStore.createProject(payload)

  if (!result) {
    ElMessage.error('保存失败，数据未能写入本地存储')
    return
  }
  ElMessage.success(isEdit.value ? '项目已更新' : '项目创建成功')
  emit('saved')
  emit('update:modelValue', false)
}
</script>

<template>
  <el-dialog
    :model-value="modelValue"
    destroy-on-close
    append-to-body
    :title="isEdit ? '编辑项目' : '新建项目'"
    width="min(92vw, 480px)"
    :close-on-click-modal="false"
    :before-close="handleBeforeClose"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <el-form ref="formRef" :model="form" :rules="rules" label-position="top">
      <el-form-item label="项目名称" prop="name">
        <el-input
          v-model="form.name"
          maxlength="30"
          show-word-limit
          placeholder="例如：数据库课程设计"
        />
      </el-form-item>

      <el-form-item label="项目类型" prop="type">
        <el-radio-group v-model="form.type">
          <el-radio-button
            v-for="item in PROJECT_TYPES"
            :key="item.value"
            :value="item.value"
          >
            {{ item.label }}
          </el-radio-button>
        </el-radio-group>
      </el-form-item>

      <el-form-item label="项目简介" prop="description">
        <el-input
          v-model="form.description"
          type="textarea"
          :rows="3"
          maxlength="100"
          show-word-limit
          placeholder="简单描述这个小组项目，方便成员了解背景（可选）"
        />
      </el-form-item>
    </el-form>

    <template #footer>
      <el-button round @click="requestClose">取消</el-button>
      <el-button type="primary" round @click="handleSubmit">
        {{ isEdit ? '保存修改' : '创建项目' }}
      </el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
:deep(.el-dialog) {
  border-radius: var(--radius-lg);
}
</style>
