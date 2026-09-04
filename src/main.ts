import * as Pinia from 'pinia'
import piniaPluginPersistedstate from 'pinia-plugin-persistedstate'
import uViewPro from 'uview-pro'
import { createSSRApp } from 'vue'

import App from './App.vue'

import 'virtual:uno.css'
import './assets/base.scss'

export function createApp() {
  const app = createSSRApp(App)
  const pinia = Pinia.createPinia()
  pinia.use(piniaPluginPersistedstate)
  app.use(uViewPro)
  app.use(pinia)
  return {
    app,
    Pinia,
  }
}
