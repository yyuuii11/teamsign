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

/** 当前项目的在任组长（排除正在编辑的成员自己） */
const existingLeader = computed(() => {
  const members = projectStore.getProject(props.projectId)?.members ?? []
  return members.find((item) => item.role === '组长' && item.id !== props.member?.id) || null
})

/**
 * 本次保存是否会发生组长交接：
 * 把普通组员（或新成员）设为组长，且项目中已有其他组长时，
 * 原组长会在同一次保存中自动变为组员（数据层原子保证，不出现两名组长）
 */
const willSwapLeader = computed(
  () => form.role === '组长' && existingLeader.value !== null
)

/** 编辑唯一组长并把他降为组员 → 数据层会拒绝，提前给出明确提示 */
const willLoseOnlyLeader = computed(() => {
  const members = projectStore.getProject(props.projectId)?.members ?? []
  const isSoleLeader =
    props.member?.role === '组长' &&
    members.filter((item) => item.role === '组长' && item.id !== props.member?.id).length === 0
  return isEdit.value && isSoleLeader && form.role === '组员'
})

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

  // 唯一组长不能直接降为组员：项目不能没有组长，更换组长应走交接流程
  if (willLoseOnlyLeader.value) {
    ElMessage.warning('项目至少需要一名组长。请先把其他成员设为组长（原组长会自动变为组员），或通过退出交接流程更换组长')
    return
  }

  // 组长交接确认：明确提示原组长将变为组员，确认后一次性完成身份调整
  if (willSwapLeader.value) {
    const newLeaderName = isEdit.value ? name : name
    try {
      await ElMessageBox.confirm(
        `项目中已有组长「${existingLeader.value.name}」。保存后「${existingLeader.value.name}」将自动变为组员，由「${newLeaderName}」接任组长。`,
        '组长交接确认',
        { type: 'warning', confirmButtonText: '确认交接', cancelButtonText: '取消' }
      )
    } catch {
      return // 用户取消，不做任何修改
    }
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
  ElMessage.success(
    willSwapLeader.value
      ? `已完成组长交接，「${existingLeader.value.name}」已变为组员`
      : isEdit.value
        ? '成员信息已更新'
        : `已添加成员「${name}」`
  )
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
        <!-- 组长交接预告：保存后原组长自动变为组员 -->
        <p v-if="willSwapLeader" class="member-form__leader-tip">
          项目已有组长「{{ existingLeader.name }}」，保存后「{{ existingLeader.name }}」将变为组员，由{{ isEdit ? '该成员' : '新成员' }}接任组长。
        </p>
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

.member-form__leader-tip {
  font-size: 12px;
  color: #b45309;
  background: #fef3c7;
  border-radius: 8px;
  padding: 8px 12px;
  margin-top: 8px;
  line-height: 1.6;
}
</style>
