<template>
  <div class="page">
    <h2>使用指南</h2>

    <section class="block">
      <h3>1. 第一步：配置模型</h3>
      <p>点击右上角「模型设置」，选择服务商（DeepSeek / OpenAI / 智谱 / 硅基流动 / Moonshot 等），填入 Base URL、API Key 与模型 ID。</p>
      <p class="tip">没有 Key？默认就是「智谱 GLM（免费主力）」，由服务端代理提供，无需你填任何密钥。</p>
    </section>

    <section class="block">
      <h3>2. 第二步：优化提示词</h3>
      <p>在「提示词优化」页左侧输入原始提示词，选择优化策略（智能优化 / 语言规范化 / 结构优化 / 关键词提取 / 格式整理），点击「开始优化」。</p>
      <p>结果流式输出到右侧，随时可点击「停止」中断。</p>
    </section>

    <section class="block">
      <h3>3. 第三步：多轮迭代</h3>
      <p>优化完成后，在结果下方输入迭代需求（例如「再简洁一点」「补充输出格式要求」），点击「迭代优化」。每一轮修改的是<strong>提示词本身</strong>，而不是替你执行提示词描述的任务。</p>
    </section>

    <section class="block">
      <h3>4. 第四步：对比测试</h3>
      <p>点击「对比测试」，输入一个真实测试问题，应用会用同一个模型分别执行「原始提示词」和「优化后提示词」，双栏对照查看效果差异。</p>
    </section>

    <section class="block">
      <h3>5. 数据安全说明</h3>
      <p>首次使用会要求你设置一个「保险库口令」。API Key、优化历史全部使用 AES-GCM-256 加密后保存在浏览器本地，口令不落盘、不上传。</p>
      <p>本应用为纯客户端架构：除了你自己配置的服务商地址，不与任何服务器通信，没有任何统计、埋点或追踪。</p>
      <p class="warn">口令丢失无法找回数据，只能清空保险库重新开始，请牢记口令。</p>
    </section>

    <section class="block">
      <h3>6. 模板库</h3>
      <p>「模板库」页提供 8 个内置模板（技术文档 / 周报 / 简历润色 / 营销文案 / 代码审查 / 学习计划 / 会议纪要 / 面试准备）。模板中的 <span v-pre>{{变量名}}</span> 占位符会在优化时被原样保留，使用时替换成你的真实内容即可。</p>
      <p>点击模板卡上的「快捷填词」，可识别全部占位符并逐个填写，替换后保留原有标识符格式。</p>
    </section>

    <section class="block">
      <h3>7. 最佳实践建议</h3>
      <p>· 描述具体需求：尽量详细描述目标、要求与限制条件，信息越全优化质量越高。</p>
      <p>· 提供背景信息：补充相关上下文，帮助 AI 更好地理解你的意图。</p>
      <p>· 明确输出格式：说明期望的输出形式（文章、代码、列表、表格等）。</p>
      <p>· 设定质量标准：明确专业程度、详细程度等质量要求。</p>
      <p>· 多轮迭代微调：优化后按具体需求继续迭代，同一段文本可多次优化获得不同表达。</p>
    </section>

    <section class="block">
      <h3>8. 注意事项</h3>
      <p>· 优化过程需要连接你配置的 AI 服务商，请确保网络可用。</p>
      <p>· 较长的文本需要更多优化时间，流式输出期间可随时停止。</p>
      <p>· 优化结果自动保存到加密历史（上限 200 条），可随时恢复或导出 JSON。</p>
      <p>· 口令丢失无法找回数据，请牢记保险库口令。</p>
    </section>
  </div>
</template>

<style scoped>
.page { padding: 24px; max-width: 760px; margin: 0 auto; }
h2 { margin: 0 0 16px; font-size: 20px; }
.block { background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 16px; margin-bottom: 12px; }
.block h3 { margin: 0 0 8px; font-size: 15px; color: var(--primary); }
.block p { margin: 0 0 8px; font-size: 14px; line-height: 1.7; color: var(--text-2); }
.tip { color: var(--primary); }
.warn { color: #c2410c; background: #fff7ed; border-radius: 8px; padding: 8px 12px; }
:global([data-theme="classic-dark"]) .warn { color: #fdba74; background: rgba(249, 115, 22, 0.12); }
</style>
