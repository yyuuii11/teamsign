import { reactive } from 'vue'

/**
 * 课程演示登录（前端演示用，非真实身份认证）：
 * - 内置演示账号（demo / 123456，不可被注册覆盖）+ 本地注册的演示账号
 * - 注册账号仅保存在当前浏览器 localStorage，刷新后仍在，无跨设备同步
 * - 密码不存明文：使用标准 SHA-256 + 每账号随机盐做哈希（纯 JS 实现，
 *   在 HTTP 部署环境同样可用）。必须说明：这是前端演示，客户端哈希只能
 *   避免明文落盘，不构成真实的安全认证，也无服务端比对
 * - 所有本地账号共用本浏览器中的同一份项目数据（teamsign_data_v1），
 *   登录/注册/退出均不触碰项目数据
 */

export const DEMO_AUTH_KEY = 'teamsign_demo_auth_v1'
export const LOCAL_ACCOUNTS_KEY = 'teamsign_local_accounts_v1'
export const DEMO_ACCOUNT = { username: 'demo', password: '123456' }

const state = reactive({
  loggedIn: false,
  username: '',
})

/* ---- 标准 SHA-256（FIPS 180-4），纯 JS 实现，无安全上下文限制 ---- */
function sha256Hex(message) {
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]
  // UTF-8 编码
  const bytes = new TextEncoder().encode(message)
  const bitLen = bytes.length * 8
  const withPad = [...bytes, 0x80]
  while (withPad.length % 64 !== 56) withPad.push(0)
  const lenHi = Math.floor(bitLen / 0x100000000)
  const lenLo = bitLen >>> 0
  for (const shift of [56, 48, 40, 32, 24, 16, 8, 0]) withPad.push((shift >= 32 ? lenHi : lenLo) >>> (shift % 32) & 0xff)

  const H = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]
  const w = new Array(64)
  const rotr = (x, n) => (x >>> n) | (x << (32 - n))

  for (let block = 0; block < withPad.length; block += 64) {
    for (let t = 0; t < 16; t++) {
      w[t] =
        (withPad[block + t * 4] << 24) |
        (withPad[block + t * 4 + 1] << 16) |
        (withPad[block + t * 4 + 2] << 8) |
        withPad[block + t * 4 + 3]
    }
    for (let t = 16; t < 64; t++) {
      const s0 = rotr(w[t - 15], 7) ^ rotr(w[t - 15], 18) ^ (w[t - 15] >>> 3)
      const s1 = rotr(w[t - 2], 17) ^ rotr(w[t - 2], 19) ^ (w[t - 2] >>> 10)
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0
    }
    let [a, b, c, d, e, f, g, h] = H
    for (let t = 0; t < 64; t++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)
      const ch = (e & f) ^ (~e & g)
      const temp1 = (h + S1 + ch + K[t] + w[t]) | 0
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)
      const maj = (a & b) ^ (a & c) ^ (b & c)
      const temp2 = (S0 + maj) | 0
      h = g; g = f; f = e; e = (d + temp1) | 0
      d = c; c = b; b = a; a = (temp1 + temp2) | 0
    }
    ;[a, b, c, d, e, f, g, h].forEach((v, i) => {
      H[i] = (H[i] + v) | 0
    })
  }
  return H.map((v) => (v >>> 0).toString(16).padStart(8, '0')).join('')
}

/** 生成 16 位十六进制随机盐 */
function randomSalt() {
  const arr = new Uint8Array(8)
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) crypto.getRandomValues(arr)
  else for (let i = 0; i < arr.length; i++) arr[i] = Math.floor(Math.random() * 256)
  return [...arr].map((v) => v.toString(16).padStart(2, '0')).join('')
}

/* ---- 本地注册账号存储（独立键，不触碰项目数据） ---- */

function loadAccounts() {
  try {
    const raw = localStorage.getItem(LOCAL_ACCOUNTS_KEY)
    const list = raw ? JSON.parse(raw) : []
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

function saveAccounts(list) {
  localStorage.setItem(LOCAL_ACCOUNTS_KEY, JSON.stringify(list))
}

/** 列出已注册的本地账号名（不含密码信息） */
function listAccounts() {
  return loadAccounts().map((item) => item.username)
}

/**
 * 本地注册演示账号：
 * 校验：必填 / 用户名 2-16 位 / 不得与内置演示账号 demo 重名 / 不与已注册账号重名 / 密码至少 6 位
 * 存储结构：{ username, salt, hash }，密码不落明文
 */
function register(username, password) {
  const name = (username || '').trim()
  const pass = password || ''
  if (!name || !pass) return { ok: false, error: '请填写用户名和密码' }
  if (name.length < 2 || name.length > 16) {
    return { ok: false, error: '用户名长度需为 2-16 个字符' }
  }
  if (name.toLowerCase() === DEMO_ACCOUNT.username) {
    return { ok: false, error: 'demo 是内置演示账号，请换一个用户名' }
  }
  if (pass.length < 6) {
    return { ok: false, error: '密码至少需要 6 位' }
  }
  const accounts = loadAccounts()
  if (accounts.some((item) => item.username === name)) {
    return { ok: false, error: '该用户名已被注册，请换一个或直接登录' }
  }
  const salt = randomSalt()
  accounts.push({ username: name, salt, hash: sha256Hex(salt + pass), createdAt: Date.now() })
  try {
    saveAccounts(accounts)
  } catch {
    return { ok: false, error: '保存失败，请检查浏览器存储是否可用' }
  }
  return { ok: true, username: name }
}

/** 模块加载时恢复上一次的登录状态（相当于"记住我"） */
function load() {
  try {
    const raw = localStorage.getItem(DEMO_AUTH_KEY)
    if (!raw) return
    const data = JSON.parse(raw)
    state.loggedIn = data?.loggedIn === true
    state.username = typeof data?.username === 'string' ? data.username : ''
  } catch {
    // 状态损坏时按未登录处理，不影响其他数据
  }
}
load()

/**
 * 登录校验：内置演示账号或本地注册账号均可；返回 { ok, error }
 */
function login(username, password) {
  const name = (username || '').trim()
  const pass = password || ''
  if (!name || !pass) return { ok: false, error: '请输入账号和密码' }
  if (name === DEMO_ACCOUNT.username && pass === DEMO_ACCOUNT.password) {
    return signIn(name)
  }
  const account = loadAccounts().find((item) => item.username === name)
  if (!account) {
    return { ok: false, error: '账号不存在或密码不正确（演示账号见页面提示）' }
  }
  if (sha256Hex(account.salt + pass) !== account.hash) {
    return { ok: false, error: '账号不存在或密码不正确（演示账号见页面提示）' }
  }
  return signIn(name)
}

function signIn(name) {
  state.loggedIn = true
  state.username = name
  try {
    localStorage.setItem(DEMO_AUTH_KEY, JSON.stringify({ loggedIn: true, username: name }))
  } catch {
    // 存储不可用时登录仍生效（仅本次会话），不影响项目数据
  }
  return { ok: true }
}

/** 退出演示登录：只清除登录标记，项目数据（localStorage teamsign_data_v1）保持不变 */
function logout() {
  state.loggedIn = false
  state.username = ''
  try {
    localStorage.removeItem(DEMO_AUTH_KEY)
  } catch {
    // 忽略存储异常
  }
}

export const authStore = { state, login, logout, register, listAccounts }
export { sha256Hex }
