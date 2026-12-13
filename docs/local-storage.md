# 本地存储约定：token、手机号与缓存

> 对应整改：P2「token、手机号等明文存在 uni storage」。
> 结论先行：**认证数据统一走 `src/utils/storage.ts`，敏感字段不落盘；客户端不做加密。**

## 1. 统一 API

所有业务代码不再直接调用 `uni.setStorageSync` / `uni.getStorageSync` /
`uni.removeStorageSync`，只允许使用：

```ts
import { getStorage, removeStorage, setStorage } from '@/utils/storage'

getStorage<T>(key: string): T | null
setStorage<T>(key: string, value: T, options?: { ttl?: number }): boolean
removeStorage(key: string): boolean
```

- `ttl` 单位是**毫秒**；不传、`<= 0` 或非有限数表示永不过期。
- 写入时包一层信封：`{ __tjStorage: 1, expiresAt: number | null, data }`；
  读取时发现 `expiresAt` 已过会顺手 `removeStorageSync` 并返回 `null`。
- 读取兼容**没有信封的旧原始值**（升级前的缓存不会立刻失效）。
- Storage 不可用（Node 测试、隐私模式等）时不抛异常：读返回 `null`，写/删返回 `false`。
- 封装只解决“统一入口 + TTL + 容错”，**不是加密**，也不改变存储的可见性。

## 2. 当前落盘的键

| 键 | 内容 | TTL | 说明 |
|:--|:--|:--|:--|
| `tj.auth.session` | `token`、`refreshToken`、`accessExpiresAt`、`refreshExpiresAt` | 到会话终点（取两个过期时间的较大值） | 只在非本地 H5 预览模式写入 |
| `tj.auth.profile` | 仅 `id`、`name`、`icon` | 30 天兜底 | **不含手机号、openId** |
| `mp:cart:preview` | 预览模式购物车 | 无 | 非敏感 |
| `mp:cart:selection:<scope>` | 购物车勾选 | 无 | 非敏感 |
| `tj.h5-preview.*` | H5 预览模式的资料/课程/订单/助手会话/收藏 | 无 | 仅本地预览 |

课程 id、购物车、订单号、搜索历史这类数据不属于认证凭据，仍按原逻辑持久化；
H5 预览资料也只写 `id/name/icon`（旧预览数据里的手机号等字段读取时丢弃）。
`isLocalH5Preview` 为真时认证 token 不落盘（试看模式本来就不需要会话）。

## 3. 会话生命周期

- 登录成功：`userStore.setTokens(access, refresh, expiresIn, refreshExpiresIn)`，
  同时把 access 的过期时间点写入会话信封，refresh 的过期时间单独记录。
- 刷新成功：覆盖同一信封，TTL 按剩余会话重新计算。
- 请求前：`request.ts` 先判断 `isSessionExpired()`，已过期就直接走 401 清理，
  避免应用常开跨过过期点后还拿旧 token 发请求。
- 登出 / 刷新失败 / 401：`userStore.clear()` 删除会话键与资料键。
- 恢复：`restoreSession()` 读取会话与资料，资料**逐字段白名单**校验后才回填内存。

## 4. 旧键迁移

旧版本把整个 pinia `user` state（含 `cellPhone`、`openId`）持久化在 `user` 键，
并把 token 另存为 `mpToken`。这两处都是明文，且旧 token 的过期时间没有记录：

- store 初始化时调用 `purgeLegacyPlaintextCredentials()` 删除 `mpToken` 与 `user`；
- 因为无法判断旧 token 是否仍然有效，**不做迁移，升级后要求重新登录**；
- 这是有意的取舍：宁可让老用户重登一次，也不把无法校验的凭据继续留在设备上。

## 5. 为什么不做客户端加密

| 方案 | 问题 |
|:--|:--|
| 把 AES key 也写进同一 Storage | 拿到设备的人可以同时取走密文和 key，等同明文 |
| key 由固定字符串/包名派生 | 反编译即可复现，仍是混淆不是加密 |
| key 由用户密码派生 | 每次启动都要用户输入密码，产品不可接受；且小程序没有 Keychain |
| H5 用 Web Crypto AES-GCM + 服务端下发短期 key | 需要后端配套密钥分发/轮换，且 key 仍要落在客户端内存或 Storage；本期没有该后端能力 |

微信小程序运行时**没有** `crypto.subtle`，也没有系统 Keychain / Keystore，
客户端加密无法建立可信的密钥根。因此本项目选择：

1. **敏感字段不落盘**（手机号、openId 不写 Storage）；
2. token 只保留必要字段 + 过期时间，登出/401 立即清理；
3. 把“减少停留时间、服务端可吊销”作为主要缓解，而不是假装客户端加密能挡住设备持有者。

H5 端将来若引入后端密钥分发，可在此封装内替换实现；接口保持不变，
但**不要把 key 放回同一个 Storage**。

## 6. 仍然存在的风险（不要误读为“已经安全”）

- 拿到设备/开发者工具/越狱文件系统的人，仍能读到 `tj.auth.session` 里的 token；
- 访问令牌在剩余有效期内仍可用，refresh token 在 30 天内仍可能被续期；
- TTL 是客户端时间判断，用户可以改系统时间绕过，**不是安全边界**；
- 没有设备绑定、没有请求签名、没有生物识别，这些限制与
  [miniprogram-security.md](miniprogram-security.md) 的威胁模型一致；
- 真正的兜底是服务端的短 TTL、refresh 轮换/重放检测、频次限制和风控。

## 7. 改动边界

- 本次只收口存储与敏感字段，**没有**改动支付、课程详情/订单/学习页 UI；
- 微信支付仍缺商户号，端到端支付保持现状；
- 订阅消息仍缺模板 id，见 `pages/order/result.vue` 的 TODO；
- 微信客服按钮已接 `open-type="contact"`，但需要在小程序后台「功能 → 客服」
  绑定客服人员后才真正有人接待。
