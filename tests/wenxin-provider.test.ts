import { describe, it, expect } from 'vitest';
import { PROVIDERS, findProvider } from '../src/constants/providers';

describe('文心一言 OpenAI 兼容预设（A 方案：纯配置直连，无后端/无新增依赖）', () => {
  it('文心预设存在且走千帆 OpenAI 兼容端点', () => {
    const p = findProvider('wenxin');
    expect(p).toBeDefined();
    expect(p!.baseURL).toBe('https://qianfan.baidubce.com/v2');
    expect(p!.docsUrl).toContain('cloud.baidu.com');
  });

  it('文心预设含 ERNIE 4.0/3.5 模型且经 findProvider 可检索', () => {
    const p = findProvider('wenxin')!;
    expect(p.models).toContain('ernie-4.0-8k-latest');
    expect(p.models).toContain('ernie-3.5-8k');
    expect(PROVIDERS.filter((x) => x.id === 'wenxin').length).toBe(1);
  });

  it('文心 baseURL 遵循 OpenAI 兼容 /v2 前缀，可被 chatReal 直接拼接 /chat/completions', () => {
    const p = findProvider('wenxin')!;
    expect(p.baseURL.replace(/\/+$/, '') + '/chat/completions').toBe('https://qianfan.baidubce.com/v2/chat/completions');
  });
});
