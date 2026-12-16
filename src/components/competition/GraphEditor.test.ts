import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GraphEditor } from './GraphEditor';
import { generateDouble } from '../../utils/matchGraph';

describe('GraphEditor format modes', () => {
  it('keeps standard double-elimination routes fixed and exposes custom editing controls', () => {
    const onChange = () => undefined;
    const standard = renderToStaticMarkup(createElement(GraphEditor, {
      graph: generateDouble(4), onChange, en: false, gameType: 'bo3', mode: 'double',
    }));
    const custom = renderToStaticMarkup(createElement(GraphEditor, {
      graph: { size: 4, nodes: [], finalMode: 'single' }, onChange, en: false, gameType: 'bo3', mode: 'custom',
    }));

    expect(standard).toContain('总决赛');
    expect(standard).not.toContain('添加场次');
    expect(standard).not.toContain('删除场次');
    expect(custom).toContain('从空白开始');
    expect(custom).toContain('使用双败模板');
    expect(custom).toContain('添加场次');
  });
});
