import uniHelper from '@uni-helper/eslint-config'

export default uniHelper(
  {
    // ---------------------------------------------------------------------------
    // 文档不参与 lint
    //
    // 为什么必须显式排除：`@uni-helper/eslint-config` 带 markdown 处理，
    // 会把 .md 里的**代码块**当真实源码解析。而文档里的代码块是**示意**：
    //   - ```json 片段（例如 package.json 的依赖行）会被当成 JS 解析，
    //     顶层的 `"key": "value"` 立刻报 `Parsing error: Unexpected token ':'`；
    //   - ```yaml、无语言标记的片段同理。
    // 这类"文档把 lint 弄红"会逼着人为了过 lint 而把示例改得不自然，属于本末倒置。
    //
    // 排除范围只到文档，**不影响 src/ 与各配置文件的检查**。
    // ---------------------------------------------------------------------------
    ignores: ['**/*.md', '**/*.mdx'],
  },
)
