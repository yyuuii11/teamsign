<script setup>
import { reactive, ref, computed } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import BrandLogo from '../components/BrandLogo.vue'
import { authStore, DEMO_ACCOUNT } from '../store/authStore.js'

/**
 * 课程演示登录页：
 * - 展示前端表单交互与登录后状态，账号密码为页面公开的演示账号
 * - 非真实身份认证：无注册、无数据库、无跨设备数据同步
 * - 统一登录流程：登录成功后进入工作台（演示项目已在应用启动时自动初始化）
 */
const router = useRouter()
const route = useRoute()

const formRef = ref(null)
const submitting = ref(false)
const loginError = ref('')

const form = reactive({
  username: '',
  password: '',
})

// 从注册页跳转回来时预填刚注册的用户名（密码需重新输入）
const fromRegisterUsername =
  typeof route.query.u === 'string' && route.query.u.trim() ? route.query.u.trim() : ''
if (fromRegisterUsername) form.username = fromRegisterUsername

const rules = {
  username: [{ required: true, message: '请输入账号', trigger: 'blur' }],
  password: [{ required: true, message: '请输入密码', trigger: 'blur' }],
}

/** 登录成功后回到来源页（如从工作台跳来的登录），默认进入工作台 */
const redirectTarget = computed(() => {
  const target = route.query.redirect
  return typeof target === 'string' && target.startsWith('/') ? target : '/workbench'
})

/** 一键填入页面公开的演示账号 */
function fillDemo() {
  form.username = DEMO_ACCOUNT.username
  form.password = DEMO_ACCOUNT.password
  loginError.value = ''
}

async function handleLogin() {
  loginError.value = ''
  try {
    await formRef.value?.validate()
  } catch {
    return // 表单校验未通过，提示已由 rules 展示
  }
  submitting.value = true
  // 模拟短暂校验耗时，展示加载状态
  await new Promise((resolve) => setTimeout(resolve, 400))
  const result = authStore.login(form.username.trim(), form.password)
  submitting.value = false
  if (!result.ok) {
    loginError.value = result.error
    return
  }
  ElMessage.success(`欢迎回来，${authStore.state.username}（演示登录）`)
  router.push(redirectTarget.value)
}
</script>

<template>
  <div class="login">
    <div class="login__glow login__glow--one" aria-hidden="true"></div>
    <div class="login__glow login__glow--two" aria-hidden="true"></div>

    <div class="login__card">
      <div class="login__brand">
        <BrandLogo :size="36" />
      </div>

      <h1 class="login__title">欢迎使用组迹</h1>
      <p class="login__subtitle">让小组协作，每一步都有迹可循</p>

      <!-- 演示账号提示：小巧一行式，右侧一键填入 -->
      <div class="login__demo">
        <div class="login__demo-item">
          <span class="login__demo-key">账号</span>
          <span class="login__demo-val">demo</span>
        </div>
        <div class="login__demo-item">
          <span class="login__demo-key">密码</span>
          <span class="login__demo-val">123456</span>
        </div>
        <button type="button" class="login__demo-fill" @click="fillDemo">一键填入</button>
      </div>

      <el-form
        ref="formRef"
        :model="form"
        :rules="rules"
        label-position="top"
        @submit.prevent="handleLogin"
      >
        <el-form-item label="账号" prop="username">
          <el-input
            v-model="form.username"
            placeholder="输入演示账号 demo"
            size="large"
            autocomplete="username"
          />
        </el-form-item>
        <el-form-item label="密码" prop="password">
          <el-input
            v-model="form.password"
            type="password"
            show-password
            placeholder="输入演示密码 123456"
            size="large"
            autocomplete="current-password"
            @keyup.enter="handleLogin"
          />
        </el-form-item>

        <div v-if="loginError" class="login__error">{{ loginError }}</div>

        <el-button
          type="primary"
          size="large"
          round
          class="login__submit"
          :loading="submitting"
          @click="handleLogin"
        >
          {{ submitting ? '正在登录…' : '登录并进入工作台' }}
        </el-button>
      </el-form>

      <!-- 底部辅助说明与返回入口：不与主按钮争夺注意力 -->
      <div class="login__footer">
        <span>课程演示模式 · 数据仅保存在当前浏览器</span>
        <div class="login__footer-links">
          <router-link to="/register" class="login__register">注册账号</router-link>
          <router-link to="/" class="login__back">返回首页</router-link>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.login {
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

.login__glow {
  position: absolute;
  border-radius: 50%;
  filter: blur(90px);
  pointer-events: none;
}

.login__glow--one {
  width: 380px;
  height: 380px;
  top: -140px;
  right: -60px;
  background: rgba(124, 58, 237, 0.16);
}

.login__glow--two {
  width: 320px;
  height: 320px;
  bottom: -160px;
  left: -80px;
  background: rgba(59, 130, 246, 0.12);
}

.login__card {
  position: relative;
  width: min(100%, 380px);
  background: var(--surface);
  border: 1px solid var(--border-base);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-pop);
  padding: 28px 28px 20px;
}

/* ---- 品牌 ---- */
.login__brand {
  display: flex;
  align-items: center;
  margin-bottom: 20px;
}

.login__title {
  font-size: 23px;
  font-weight: 800;
  margin-bottom: 6px;
}

.login__subtitle {
  font-size: 14px;
  color: var(--ink-500);
  margin-bottom: 20px;
}

/* ---- 演示账号提示（小巧一行式） ---- */
.login__demo {
  display: flex;
  align-items: center;
  gap: 10px;
  background: #f5f6fb;
  border: 1px solid var(--border-base);
  border-radius: var(--radius-md);
  padding: 8px 12px;
  margin-bottom: 18px;
}

.login__demo-item {
  display: flex;
  align-items: baseline;
  gap: 6px;
}

.login__demo-key {
  font-size: 12px;
  color: var(--ink-500);
}

.login__demo-val {
  font-size: 13px;
  font-weight: 700;
  color: var(--ink-900, #111827);
  font-family: Consolas, monospace;
}

.login__demo-fill {
  margin-left: auto;
  font-size: 12px;
  font-weight: 600;
  color: var(--brand-primary);
  background: rgba(124, 58, 237, 0.08);
  border: none;
  border-radius: var(--radius-pill);
  padding: 5px 12px;
  cursor: pointer;
  transition: background 0.2s ease;
}

.login__demo-fill:hover {
  background: rgba(124, 58, 237, 0.16);
}

/* ---- 表单 ---- */
.login__error {
  font-size: 13px;
  color: var(--color-danger);
  background: #fef2f2;
  border-radius: var(--radius-md);
  padding: 10px 14px;
  margin-bottom: 14px;
}

.login__submit {
  width: 100%;
  font-weight: 600;
  margin-top: 4px;
}

/* ---- 底部 ---- */
.login__footer {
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

.login__footer-links {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-shrink: 0;
}

.login__register {
  font-size: 12px;
  font-weight: 600;
  color: var(--brand-primary);
  transition: opacity 0.2s ease;
}

.login__register:hover {
  opacity: 0.8;
}

.login__back {
  font-size: 12px;
  color: var(--ink-500);
  flex-shrink: 0;
  transition: color 0.2s ease;
}

.login__back:hover {
  color: var(--brand-primary);
}

@media (max-width: 480px) {
  .login__card {
    padding: 24px 20px 16px;
  }

  /* 手机端：账号/密码折行展示，填入按钮保持右侧 */
  .login__demo {
    flex-wrap: wrap;
  }

  .login__footer {
    flex-direction: column;
    gap: 6px;
    text-align: center;
  }
}
</style>

