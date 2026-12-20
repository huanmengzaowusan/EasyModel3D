import { COMMANDS, type AnyCommand } from './registry';

/** 快捷键解析与匹配（纯函数，便于单元测试）。 */

const MODIFIER_ORDER = ['Ctrl', 'Alt', 'Shift', 'Meta'] as const;

type Modifier = (typeof MODIFIER_ORDER)[number];

export interface ShortcutLikeEvent {
  key: string;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey: boolean;
}

function isModifier(part: string): part is Modifier {
  return (MODIFIER_ORDER as readonly string[]).includes(part);
}

/** 把修饰键按固定顺序排列，保证 Ctrl+Shift+N 与 Ctrl+N 不会被误判为相同。 */
export function canonicalizeShortcut(parts: string[]): string {
  const modifiers = parts.filter(isModifier);
  const keys = parts.filter((part) => !isModifier(part));
  const ordered = MODIFIER_ORDER.filter((modifier) => modifiers.includes(modifier));
  return [...ordered, ...keys].join('+');
}

/** 把键盘事件转换为规范化的快捷键字符串，例如 Ctrl+N。 */
export function describeShortcut(event: ShortcutLikeEvent): string {
  const parts: string[] = [];
  if (event.ctrlKey) {
    parts.push('Ctrl');
  }
  if (event.altKey) {
    parts.push('Alt');
  }
  if (event.shiftKey) {
    parts.push('Shift');
  }
  if (event.metaKey) {
    parts.push('Meta');
  }
  const key = event.key.length === 1 ? event.key.toUpperCase() : event.key;
  parts.push(key);
  return canonicalizeShortcut(parts);
}

/** 查找与给定快捷键对应的命令；未登记则返回 undefined。 */
export function findCommandByShortcut(shortcut: string): AnyCommand | undefined {
  const target = canonicalizeShortcut(shortcut.split('+').map((part) => part.trim()));
  return Object.values(COMMANDS).find((command) => {
    if (!command.shortcut) {
      return false;
    }
    return canonicalizeShortcut(command.shortcut.split('+')) === target;
  });
}
