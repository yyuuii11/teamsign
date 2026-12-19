<script setup>
import { reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import BrandLogo from '../components/BrandLogo.vue'
import { authStore } from '../store/authStore.js'

/**
 * 本地演示注册页（课程演示用，非真实身份认证）：
 * - 注册账号仅保存在当前浏览器，刷新后仍在，无跨设备同步
 * - 注册成功后回到登录页并预填用户名，用刚创建的账号登录
 * - 与登录页统一风格；不涉及手机号/邮箱等复杂功能
 */
const router = useRouter()

const formRef = ref(null)
const submitting = ref(false)
const registerError = ref('')

const form = reactive({
  username: '',
  password: '',
  confirm: '',
})

const rules = {
  username: [
    { required: true, message: '请输入用户名', trigger: 'blur' },
    { min: 2, max: 16, message: '用户名长度需为 2-16 个字符', trigger: 'blur' },
  ],
  password: [
    { required: true, message: '请输入密码', trigger: 'blur' },
    { min: 6, message: '密码至少需要 6 位', trigger: 'blur' },
  ],
  confirm: [
    { required: true, message: '请再次输入密码', trigger: 'blur' },
    {
      validator: (_rule, value, callback) => {
        if (value !== form.password) callback(new Error('两次输入的密码不一致'))
        else callback()
      },
      trigger: 'blur',
    },
  ],
}

async function handleRegister() {
  registerError.value = ''
  try {
    await formRef.value?.validate()
  } catch {
    return // 校验提示已由 rules 展示
  }
  submitting.value = true
  // 模拟短暂处理耗时，展示加载状态
  await new Promise((resolve) => setTimeout(resolve, 300))
  const result = authStore.register(form.username, form.password)
  submitting.value = false
  if (!result.ok) {
    registerError.value = result.error
    return
  }
  ElMessage.success('注册成功，请使用新账号登录')
  router.push({ name: 'login', query: { u: result.username } })
}
</script>

<template>
  <div class="register">
    <div class="register__glow register__glow--one" aria-hidden="true"></div>
    <div class="register__glow register__glow--two" aria-hidden="true"></div>

    <div class="register__card">
      <div class="register__brand">
        <BrandLogo :size="36" />
      </div>

      <h1 class="register__title">创建演示账号</h1>
      <p class="register__subtitle">账号保存在当前浏览器，仅用于本课程演示</p>

      <el-form
        ref="formRef"
        :model="form"
        :rules="rules"
        label-position="top"
        @submit.prevent="handleRegister"
      >
        <el-form-item label="用户名" prop="username">
          <el-input
            v-model="form.username"
            placeholder="2-16 个字符"
            size="large"
            maxlength="16"
            autocomplete="username"
          />
        </el-form-item>
        <el-form-item label="密码" prop="password">
          <el-input
            v-model="form.password"
            type="password"
            show-password
            placeholder="至少 6 位"
            size="large"
            autocomplete="new-password"
          />
        </el-form-item>
        <el-form-item label="确认密码" prop="confirm">
          <el-input
            v-model="form.confirm"
            type="password"
            show-password
            placeholder="再次输入密码"
            size="large"
            autocomplete="new-password"
            @keyup.enter="handleRegister"
          />
          <p class="register__hint">演示环境无真实安全认证，请勿使用你真实使用的常用密码</p>
        </el-form-item>

        <div v-if="registerError" class="register__error">{{ registerError }}</div>

        <el-button
          type="primary"
          size="large"
          round
          class="register__submit"
          :loading="submitting"
          @click="handleRegister"
        >
          {{ submitting ? '正在创建…' : '注册账号' }}
        </el-button>
      </el-form>

      <div class="register__footer">
        <span>本地演示账号 · 无真实认证 · 共用本浏览器项目数据</span>
        <router-link to="/login" class="register__back">已有账号？返回登录</router-link>
      </div>
    </div>
  </div>
</template>

<style scoped>
.register {
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px 20px;
  position: relative;
  overflow: hidden;
  background:
    radial-gradient(1000px 520px at 85% -10%, rgba(124, 58, 237, 0.12), transparent 60%),
    radial-gradient(900px 480px at -10% 20%, rgba(79, 70, 229, 0.1), transparent 60%),
    var(--bg-page);
}

.register__glow {
  position: absolute;
  border-radius: 50%;
  filter: blur(90px);
  pointer-events: none;
}

.register__glow--one {
  width: 380px;
  height: 380px;
  top: -140px;
  right: -60px;
  background: rgba(124, 58, 237, 0.16);
}

.register__glow--two {
  width: 320px;
  height: 320px;
  bottom: -160px;
  left: -80px;
  background: rgba(59, 130, 246, 0.12);
}

.register__card {
  position: relative;
  width: min(100%, 380px);
  background: var(--surface);
  border: 1px solid var(--border-base);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-pop);
  padding: 28px 28px 20px;
}

.register__brand {
  display: flex;
  align-items: center;
  margin-bottom: 20px;
}

.register__title {
  font-size: 23px;
  font-weight: 800;
  margin-bottom: 6px;
}

.register__subtitle {
  font-size: 14px;
  color: var(--ink-500);
  margin-bottom: 20px;
}

.register__error {
  font-size: 13px;
  color: var(--color-danger);
  background: #fef2f2;
  border-radius: var(--radius-md);
  padding: 10px 14px;
  margin-bottom: 14px;
}

.register__hint {
  font-size: 12px;
  color: var(--ink-300);
  line-height: 1.5;
  margin-top: 4px;
}

.register__submit {
  width: 100%;
  font-weight: 600;
  margin-top: 4px;
}

.register__footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid var(--border-base);
  font-size: 12px;
  color: var(--ink-300);
}

.register__back {
  font-size: 12px;
  color: var(--ink-500);
  flex-shrink: 0;
  transition: color 0.2s ease;
}

.register__back:hover {
  color: var(--brand-primary);
}

@media (max-width: 480px) {
  .register__card {
    padding: 24px 20px 16px;
  }

  .register__footer {
    flex-direction: column;
    gap: 6px;
    text-align: center;
  }
}
</style>
