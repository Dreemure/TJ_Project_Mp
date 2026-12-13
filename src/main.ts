import * as Pinia from 'pinia'
import uViewPro from 'uview-pro'
import { createSSRApp } from 'vue'

import App from './App.vue'

import 'virtual:uno.css'
import './assets/base.scss'

export function createApp() {
  const app = createSSRApp(App)
  const pinia = Pinia.createPinia()
  // 旧实现：pinia.use(piniaPluginPersistedstate)。
  // 它把整个 user store（含 token、refreshToken、手机号、openId）明文落盘，
  // 且没有 TTL。现在认证数据由 `stores/user.ts` 通过 `utils/storage` 按白名单写入，
  // 不再启用 store 级别的全量持久化。
  app.use(uViewPro)
  app.use(pinia)
  return {
    app,
    Pinia,
  }
}
