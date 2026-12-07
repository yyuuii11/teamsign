<script setup>
import { reactive, computed, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { projectStore } from '../../store/projectStore.js'
import { ROLE_OPTIONS } from '../../constants/index.js'

/**
 * 成员表单弹窗（添加 / 编辑二合一）
 * - member 传 null 时为添加模式，传成员对象时为编辑模式
 * - 与项目弹窗共用同一套"未保存内容保护"逻辑：
 *   点遮罩不关闭；× / 取消 / ESC 有改动先确认；保存成功直接关闭
 */
const props = defineProps({
  modelValue: { type: Boolean, default: false },
  projectId: { type: String, required: true },
  member: { type: Object, default: null },
})
const emit = defineEmits(['update:modelValue', 'saved'])

const isEdit = computed(() => !!props.member)

const formRef = ref(null)
const form = reactive({
  name: '',
  role: '组员',
})

// 记录弹窗打开时的表单内容，用于判断用户是否做了改动
const initialSnapshot = ref({ name: '', role: '组员' })

// 配合 destroy-on-close：每次打开弹窗时按当前模式初始化表单
watch(
  () => props.modelValue,
  (visible) => {
    if (!visible) return
    form.name = props.member?.name ?? ''
    form.role = props.member?.role || '组员'
    initialSnapshot.value = { ...form }
  }
)

/** 表单相对打开时是否有任何改动 */
const isDirty = computed(
  () => form.name !== initialSnapshot.value.name || form.role !== initialSnapshot.value.role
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
        if (!trimmed) callback(new Error('请输入成员姓名'))
        else if (trimmed.length > 20) callback(new Error('成员姓名不能超过 20 个字符'))
        else callback()
      },
      trigger: 'blur',
    },
  ],
}

async function handleSubmit() {
  const valid = await formRef.value.validate().catch(() => false)
  if (!valid) return

  const name = form.name.trim()

  // 同一项目内不允许重复姓名（编辑时排除自己）
  const members = projectStore.getProject(props.projectId)?.members ?? []
  const duplicated = members.some((item) => item.name === name && item.id !== props.member?.id)
  if (duplicated) {
    ElMessage.warning(`该项目中已有名为「${name}」的成员，请换个姓名或直接编辑已有成员`)
    return
  }

  const payload = { name, role: form.role }
  // 数据层保存失败时返回 null，保持弹窗打开，不让用户误以为保存成功
  const result = isEdit.value
    ? projectStore.updateMember(props.projectId, props.member.id, payload)
    : projectStore.addMember(props.projectId, payload)

  if (!result) {
    ElMessage.error('保存失败，数据未能写入本地存储')
    return
  }
  ElMessage.success(isEdit.value ? '成员信息已更新' : `已添加成员「${name}」`)
  emit('saved')
  emit('update:modelValue', false)
}
</script>

<template>
  <el-dialog
    :model-value="modelValue"
    destroy-on-close
    append-to-body
    :title="isEdit ? '编辑成员' : '添加成员'"
    width="min(92vw, 440px)"
    :close-on-click-modal="false"
    :before-close="handleBeforeClose"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <el-form ref="formRef" :model="form" :rules="rules" label-position="top">
      <el-form-item label="成员姓名" prop="name">
        <el-input
          v-model="form.name"
          maxlength="20"
          show-word-limit
          placeholder="例如：张三"
        />
      </el-form-item>

      <el-form-item label="成员角色" prop="role">
        <el-radio-group v-model="form.role">
          <el-radio-button v-for="role in ROLE_OPTIONS" :key="role" :value="role">
            {{ role }}
          </el-radio-button>
        </el-radio-group>
      </el-form-item>
    </el-form>

    <template #footer>
      <el-button round @click="requestClose">取消</el-button>
      <el-button type="primary" round @click="handleSubmit">
        {{ isEdit ? '保存修改' : '添加成员' }}
      </el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
:deep(.el-dialog) {
  border-radius: var(--radius-lg);
}
</style>
