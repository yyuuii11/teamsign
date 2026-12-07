<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { projectStore } from '../../store/projectStore.js'
import { formatDateTime } from '../../utils/format.js'

/**
 * 任务成果管理弹窗（核心功能 4 第一阶段）
 * - 列表视图：展示任务全部成果（当前版本 + 可展开的历史版本时间线）
 * - 表单视图：提交新成果 / 修改已有成果（修改保留历史，追加版本）
 * - 提交成员从当前在组成员中选择；已退出成员的历史提交显示"（已退出）"
 */
const props = defineProps({
  modelValue: { type: Boolean, default: false },
  project: { type: Object, required: true },
  task: { type: Object, default: null },
})
const emit = defineEmits(['update:modelValue'])

const members = computed(() => props.project?.members ?? [])
const deliverables = computed(() => props.task?.deliverables ?? [])

/* ---- 视图切换：list 列表 / form 表单 ---- */
const view = ref('list')
/** 正在修改的成果条目；null 表示提交新成果 */
const editingDeliverable = ref(null)

const formRef = ref(null)
const form = reactive({
  url: '',
  note: '',
  submitterId: '',
})
const initialSnapshot = ref({})

watch(
  () => props.modelValue,
  (visible) => {
    if (!visible) return
    view.value = 'list'
    editingDeliverable.value = null
  }
)

function openCreate() {
  editingDeliverable.value = null
  form.url = ''
  form.note = ''
  // 默认预选任务负责人：通常由负责人提交成果，可改选
  form.submitterId = props.task?.assigneeId ?? ''
  initialSnapshot.value = { ...form }
  view.value = 'form'
}

function openEdit(deliverable) {
  editingDeliverable.value = deliverable
  const current = deliverable.revisions[deliverable.revisions.length - 1]
  form.url = current.url
  form.note = current.note
  form.submitterId = current.submitterId ?? ''
  initialSnapshot.value = { ...form }
  view.value = 'form'
}

function backToList() {
  confirmDiscardOr(() => {
    view.value = 'list'
    editingDeliverable.value = null
  })
}

const isDirty = computed(() =>
  Object.keys(initialSnapshot.value).some((key) => form[key] !== initialSnapshot.value[key])
)

function confirmDiscardOr(proceed) {
  if (!isDirty.value) {
    proceed()
    return
  }
  ElMessageBox.confirm('成果内容尚未保存，确定放弃本次操作吗？', '放弃修改', {
    type: 'warning',
    confirmButtonText: '放弃修改',
    cancelButtonText: '继续编辑',
  })
    .then(proceed)
    .catch(() => {})
}

function requestClose() {
  confirmDiscardOr(() => emit('update:modelValue', false))
}

function handleBeforeClose() {
  requestClose()
}

/* ---- 校验：链接格式 + 提交成员必选 ---- */
function validateUrl(rule, value, callback) {
  const trimmed = (value || '').trim()
  if (!trimmed) {
    callback(new Error('请输入成果链接'))
    return
  }
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      callback(new Error('链接必须以 http:// 或 https:// 开头'))
      return
    }
    if (!parsed.hostname) {
      callback(new Error('链接格式不正确，请检查后重新输入'))
      return
    }
    callback()
  } catch {
    callback(new Error('请输入以 http:// 或 https:// 开头的有效链接，例如 https://github.com/...'))
  }
}

const rules = {
  url: [{ validator: validateUrl, trigger: 'blur' }],
  note: [{ max: 200, message: '成果说明不能超过 200 个字符', trigger: 'blur' }],
  submitterId: [{ required: true, message: '请选择提交成员', trigger: 'change' }],
}

/* ---- 提交 / 修改 ---- */
async function handleSubmit() {
  const valid = await formRef.value.validate().catch(() => false)
  if (!valid) return

  const payload = {
    url: form.url.trim(),
    note: form.note.trim(),
    submitterId: form.submitterId,
  }
  const result = editingDeliverable.value
    ? projectStore.updateDeliverable(props.project.id, props.task.id, editingDeliverable.value.id, payload)
    : projectStore.addDeliverable(props.project.id, props.task.id, payload)

  if (!result) {
    ElMessage.error('保存失败，数据未能写入本地存储')
    return
  }
  ElMessage.success(editingDeliverable.value ? '成果已更新，原版本已保留' : '成果提交成功')
  view.value = 'list'
  editingDeliverable.value = null
}

/* ---- 删除成果（二次确认） ---- */
function handleRemove(deliverable) {
  const current = deliverable.revisions[deliverable.revisions.length - 1]
  ElMessageBox.confirm(
    `确定删除这条成果吗？将同时删除其 ${deliverable.revisions.length} 个历史版本，删除后无法恢复。`,
    '删除成果',
    {
      type: 'warning',
      confirmButtonText: '确认删除',
      cancelButtonText: '取消',
      confirmButtonClass: 'el-button--danger',
    }
  )
    .then(() => {
      if (projectStore.removeDeliverable(props.project.id, props.task.id, deliverable.id)) {
        ElMessage.success('成果已删除')
      } else {
        ElMessage.error('删除失败，数据未能保存')
      }
    })
    .catch(() => {})
}

/* ---- 展示辅助 ---- */
const historyVisibleId = ref(null)
function toggleHistory(deliverable) {
  historyVisibleId.value = historyVisibleId.value === deliverable.id ? null : deliverable.id
}

/** 当前版本（最新一条 revision） */
function currentRevision(deliverable) {
  return deliverable.revisions[deliverable.revisions.length - 1]
}

/** 成员显示名：历史成员（已退出）加标记，避免显示内部 ID */
function memberLabel(submitterId) {
  if (!submitterId) return '未记录'
  const member = projectStore.getMemberById(props.project.id, submitterId)
  if (!member) return '未记录'
  const exited = !members.value.some((item) => item.id === member.id)
  return exited ? `${member.name}（已退出）` : member.name
}
</script>

<template>
  <el-dialog
    :model-value="modelValue"
    destroy-on-close
    append-to-body
    :title="`任务成果 · ${task?.name ?? ''}`"
    width="min(92vw, 640px)"
    :close-on-click-modal="false"
    :before-close="handleBeforeClose"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <!-- ============ 表单视图：提交新成果 / 修改成果 ============ -->
    <div v-if="view === 'form'" class="dl-form">
      <el-alert
        class="dl-form__tip"
        :title="editingDeliverable
          ? '正在修改成果：保存后将追加新版本，原有版本全部保留'
          : '提交后系统自动记录提交成员与时间，无需手动填写'"
        type="info"
        :closable="false"
        show-icon
      />
      <el-form ref="formRef" :model="form" :rules="rules" label-position="top">
        <el-form-item label="成果链接" prop="url">
          <el-input
            v-model="form.url"
            placeholder="例如 https://github.com/xxx 或在线文档地址"
            clearable
          />
        </el-form-item>
        <el-form-item label="成果说明" prop="note">
          <el-input
            v-model="form.note"
            type="textarea"
            :rows="3"
            maxlength="200"
            show-word-limit
            placeholder="简要说明本次完成或修改的内容（可选）"
          />
        </el-form-item>
        <el-form-item label="提交成员" prop="submitterId">
          <el-select v-model="form.submitterId" placeholder="请选择提交成员" style="width: 100%">
            <el-option
              v-for="member in members"
              :key="member.id"
              :label="`${member.name}（${member.role || '组员'}）`"
              :value="member.id"
            />
          </el-select>
        </el-form-item>
      </el-form>
      <div class="dl-form__actions">
        <el-button round @click="backToList">{{ isDirty ? '取消' : '返回' }}</el-button>
        <el-button type="primary" round @click="handleSubmit">
          {{ editingDeliverable ? '保存新版本' : '提交成果' }}
        </el-button>
      </div>
    </div>

    <!-- ============ 列表视图 ============ -->
    <template v-else>
      <div class="dl-head">
        <p class="dl-head__sub">
          共 {{ deliverables.length }} 份成果，提交记录会保留全部修改版本。
        </p>
        <el-button type="primary" size="small" round @click="openCreate">＋ 提交成果</el-button>
      </div>

      <div v-if="deliverables.length" class="dl-list">
        <article v-for="deliverable in deliverables" :key="deliverable.id" class="dl-item">
          <div class="dl-item__head">
            <a
              class="dl-item__link"
              :href="currentRevision(deliverable).url"
              target="_blank"
              rel="noopener noreferrer"
            >
              {{ currentRevision(deliverable).url }}
            </a>
            <el-tag size="small" effect="plain" round>
              {{ deliverable.revisions.length > 1 ? `${deliverable.revisions.length} 个版本` : '首次提交' }}
            </el-tag>
          </div>
          <p v-if="currentRevision(deliverable).note" class="dl-item__note">
            {{ currentRevision(deliverable).note }}
          </p>
          <div class="dl-item__meta">
            <span>提交人：{{ memberLabel(currentRevision(deliverable).submitterId) }}</span>
            <span>{{ formatDateTime(currentRevision(deliverable).at) }}</span>
          </div>
          <div class="dl-item__actions">
            <el-button
              v-if="deliverable.revisions.length > 1"
              text
              size="small"
              type="primary"
              @click="toggleHistory(deliverable)"
            >
              {{ historyVisibleId === deliverable.id ? '收起历史' : '查看历史版本' }}
            </el-button>
            <el-button text size="small" type="primary" @click="openEdit(deliverable)">
              修改
            </el-button>
            <el-button text size="small" type="danger" @click="handleRemove(deliverable)">
              删除
            </el-button>
          </div>

          <!-- 历史版本时间线：正序展示全部版本 -->
          <el-timeline v-if="historyVisibleId === deliverable.id" class="dl-history">
            <el-timeline-item
              v-for="(revision, index) in deliverable.revisions"
              :key="index"
              :timestamp="formatDateTime(revision.at)"
              :type="index === deliverable.revisions.length - 1 ? 'primary' : undefined"
              :hollow="index !== deliverable.revisions.length - 1"
            >
              <p class="dl-history__title">
                版本 {{ index + 1 }} · {{ index === 0 ? '首次提交' : '修改' }} ·
                {{ memberLabel(revision.submitterId) }}
              </p>
              <a
                class="dl-history__link"
                :href="revision.url"
                target="_blank"
                rel="noopener noreferrer"
              >
                {{ revision.url }}
              </a>
              <p v-if="revision.note" class="dl-history__note">{{ revision.note }}</p>
            </el-timeline-item>
          </el-timeline>
        </article>
      </div>

      <el-empty
        v-else
        description="还没有成果提交"
        :image-size="90"
      >
        <p class="dl-empty-tip">
          任务完成后可以在这里提交 GitHub 仓库、在线文档或其他作品链接。
        </p>
      </el-empty>
    </template>

    <template #footer>
      <template v-if="view === 'list'">
        <el-button round @click="requestClose">关闭</el-button>
      </template>
    </template>
  </el-dialog>
</template>

<style scoped>
.dl-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}

.dl-head__sub {
  font-size: 13px;
  color: var(--ink-500);
}

.dl-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
  max-height: 55vh;
  overflow-y: auto;
}

.dl-item {
  border: 1px solid var(--border-base);
  border-radius: var(--radius-lg);
  padding: 12px 14px;
  background: var(--bg-page, #f7f8fc);
}

.dl-item__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}

.dl-item__link {
  color: var(--brand-primary, #4f46e5);
  font-size: 13px;
  font-weight: 600;
  word-break: break-all;
  min-width: 0;
  text-decoration: none;
}

.dl-item__link:hover {
  text-decoration: underline;
}

.dl-item__note {
  font-size: 13px;
  color: var(--ink-500);
  margin-top: 6px;
}

.dl-item__meta {
  display: flex;
  gap: 14px;
  flex-wrap: wrap;
  margin-top: 8px;
  font-size: 12px;
  color: var(--ink-300);
}

.dl-item__actions {
  display: flex;
  margin-top: 4px;
}

.dl-item__actions :deep(.el-button + .el-button) {
  margin-left: 4px;
}

.dl-history {
  margin: 12px 0 4px 4px;
  padding: 10px 12px;
  background: var(--surface);
  border: 1px dashed var(--border-base);
  border-radius: var(--radius-lg);
}

.dl-history__title {
  font-size: 12px;
  font-weight: 600;
  color: var(--ink-900, #1f2937);
}

.dl-history__link {
  font-size: 12px;
  color: var(--brand-primary, #4f46e5);
  word-break: break-all;
  text-decoration: none;
}

.dl-history__link:hover {
  text-decoration: underline;
}

.dl-history__note {
  font-size: 12px;
  color: var(--ink-300);
  margin-top: 2px;
}

.dl-form__tip {
  margin-bottom: 14px;
}

.dl-form__actions {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
}

.dl-empty-tip {
  font-size: 13px;
  color: var(--ink-300);
  margin-bottom: 12px;
}

:deep(.el-dialog) {
  border-radius: var(--radius-lg);
}
</style>
