import { describe, expect, it } from 'vitest';
import {
  canonicalizeShortcut,
  describeShortcut,
  findCommandByShortcut,
} from '../../src/core/commands/shortcuts';

describe('快捷键解析', () => {
  it('把键盘事件转换为规范化字符串', () => {
    expect(
      describeShortcut({
        key: 'n',
        ctrlKey: true,
        altKey: false,
        shiftKey: false,
        metaKey: false,
      }),
    ).toBe('Ctrl+N');

    expect(
      describeShortcut({
        key: 'Delete',
        ctrlKey: false,
        altKey: false,
        shiftKey: false,
        metaKey: false,
      }),
    ).toBe('Delete');

    expect(
      describeShortcut({
        key: 'N',
        ctrlKey: true,
        altKey: false,
        shiftKey: true,
        metaKey: false,
      }),
    ).toBe('Ctrl+Shift+N');
  });

  it('修饰键顺序不影响规范化结果', () => {
    expect(canonicalizeShortcut(['Shift', 'Ctrl', 'N'])).toBe('Ctrl+Shift+N');
  });

  it('能找到已登记的命令', () => {
    expect(findCommandByShortcut('Ctrl+S')?.id).toBe('file.save');
    expect(findCommandByShortcut('Ctrl+Shift+Z')?.id).toBeUndefined();
    expect(findCommandByShortcut('F1')?.id).toBe('help.shortcuts');
    expect(findCommandByShortcut('Ctrl+0')?.id).toBe('view.resetLayout');
  });

  it('带额外修饰键的组合不会误触发已登记的命令', () => {
    expect(findCommandByShortcut('Ctrl+Shift+N')).toBeUndefined();
    expect(findCommandByShortcut('Ctrl+Alt+S')).toBeUndefined();
  });

  it('未登记的快捷键返回 undefined', () => {
    expect(findCommandByShortcut('Ctrl+Q')).toBeUndefined();
  });
});
