import { useEffect } from 'react';
import { useUiStore } from '../../stores/uiStore';
import type { CommandId } from './registry';
import { describeShortcut, findCommandByShortcut } from './shortcuts';

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  return target.isContentEditable || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

/**
 * 全局快捷键调度。
 * 已实现的命令直接执行；尚未实现的命令不会静默失败，而是在状态栏给出明确提示与计划阶段。
 */
export function useKeyboardShortcuts(runCommand: (commandId: CommandId) => void): void {
  const setStatusMessage = useUiStore((state) => state.setStatusMessage);
  const activeDialog = useUiStore((state) => state.activeDialog);
  const sketchEditorObjectId = useUiStore((state) => state.sketchEditorObjectId);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // 草图编辑器打开时不响应全局快捷键，避免误触发建模命令。
      if (activeDialog !== null || sketchEditorObjectId !== null) {
        return;
      }
      if (isEditableTarget(event.target)) {
        return;
      }
      // 已被菜单等组件处理过的事件不再重复响应。
      if (event.defaultPrevented) {
        return;
      }

      const command = findCommandByShortcut(describeShortcut(event));
      if (!command) {
        return;
      }

      event.preventDefault();
      if (command.status === 'implemented') {
        runCommand(command.id);
        return;
      }

      const message = '「' + command.label + '」预计 ' + command.phase + ' 实现，当前不可用';
      setStatusMessage(message, 'warning');
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeDialog, runCommand, setStatusMessage, sketchEditorObjectId]);
}
