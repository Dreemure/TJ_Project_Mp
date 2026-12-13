# 小程序端文档

> 入口见仓库根目录的 `README.md`（项目简介与快速开始）。
> 这里放"需要展开讲"的专题。

| 文档 | 讲什么 | 什么时候看 |
|:--|:--|:--|
| [uni-helper-getting-started.md](uni-helper-getting-started.md) | **怎么把这套工程跑起来** —— 技术组成、三步启动、7 个坑（pnpm 供应链策略、`unh` 包装层、uni-network 依赖不提升、文件路由、uno.config、hash 路由、PS 5.1）、验证命令、排错速查 | **第一次跑这个项目必看**；构建报错时先来这里查 |
| [miniprogram-security.md](miniprogram-security.md) | 小程序端的安全边界：**为什么 mTLS 用不了**（平台硬限制）、**为什么请求签名不做**（防护归零）、实际采用的四层手段、将来什么情况下该重新考虑 | 想理解"为什么小程序的安全方案和用户端不一样"时看 |
| [local-storage.md](local-storage.md) | 本地存储约定：`getStorage` / `setStorage` / `removeStorage` + TTL 封装、会话与资料键、旧明文键清理、**为什么不做客户端加密**、H5 与微信端边界、剩余风险 | 改登录态、缓存、token 或排查"数据为什么没落盘"时看 |
| [project-structure.md](project-structure.md) | 目录结构、各层职责、请求层设计、与后端（Elysia）的边界 | 要改代码前看 |

## 与其它三端的关系

```
TJ_Project_Protal   用户端（浏览器）──┐
TJ_Project_Admin    管理端（浏览器）──┼──> TJ_Project_Api（Java，14 个服务 + 网关）
TJ_Project_Mp       小程序 ───────────┴──> TJ_Project_Mp_Api（Elysia BFF）
                                             └──> Java Gateway / 领域服务
```

⚠️ **小程序的公开入口是 BFF**。BFF 再通过 Java 网关访问领域服务，原因与边界见
[miniprogram-security.md](miniprogram-security.md) 与 `TJ_Project_Mp_Api/README.md`。

## 相关文档（在其它仓库里）

| 文档 | 位置 | 与本项目的关系 |
|:--|:--|:--|
| 请求签名协议（DPoP） | `TJ_Project_Api/docs/request-signing.md` | **小程序不用**，但协议里 §7 专门解释了为什么 —— 与本文档互补 |
| 安全基线审计 | `TJ_Project_Api/docs/security-audit.md` | 第 2 节说明小程序的客户端证书限制 |
| 四端开发指南 | `.dsh/skills/tjxt-four-ends/SKILL.md` | 跨端约定与环境陷阱（含小程序特有的三层样式、导航栏等） |
