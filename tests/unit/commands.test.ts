import { describe, expect, it } from 'vitest';
import {
  COMMANDS,
  getCommand,
  isCommandEnabled,
  listCommands,
} from '../../src/core/commands/registry';
import { MENUS } from '../../src/components/MenuBar/menuConfig';
import { TOOLBAR_GROUPS } from '../../src/components/Toolbar/toolbarConfig';

describe('命令注册表', () => {
  it('所有命令的 id 与注册键保持一致', () => {
    for (const command of listCommands()) {
      expect(command.id).toBeTruthy();
      expect(COMMANDS[command.id as keyof typeof COMMANDS]).toBeDefined();
    }
  });

  it('查询未注册命令时抛出明确错误', () => {
    expect(() => getCommand('not.registered' as never)).toThrow(/未注册的命令/);
  });

  it('菜单与工具栏引用的命令均已在注册表中登记', () => {
    const ids = new Set(Object.keys(COMMANDS));
    for (const menu of MENUS) {
      for (const item of menu.items) {
        if (item.type === 'command') {
          expect(ids.has(item.commandId)).toBe(true);
        }
      }
    }
    for (const group of TOOLBAR_GROUPS) {
      for (const item of group.items) {
        if (item.kind === 'command') {
          expect(ids.has(item.commandId as string)).toBe(true);
        }
      }
    }
  });

  it('未实现的命令不可用，已实现的命令可用', () => {
    expect(isCommandEnabled('analysis.mesh')).toBe(true);
    expect(isCommandEnabled('analysis.solve')).toBe(true);
    expect(isCommandEnabled('analysis.results')).toBe(true);
    expect(isCommandEnabled('edit.undo')).toBe(true);
    expect(isCommandEnabled('view.toggleTree')).toBe(true);
    expect(isCommandEnabled('help.about')).toBe(true);
  });

  it('阶段 11 的求解与结果命令已实现', () => {
    expect(getCommand('analysis.solve').phase).toBe('阶段 11');
    expect(getCommand('analysis.results').phase).toBe('阶段 11');
  });

  it('阶段 8 的参数化建模命令已实现', () => {
    for (const id of [
      'model.sketch',
      'model.editSketch',
      'model.extrude',
      'model.revolve',
      'model.cut',
      'model.booleanUnion',
      'model.booleanIntersection',
      'file.importStep',
      'file.exportStep',
    ] as const) {
      expect(isCommandEnabled(id)).toBe(true);
      expect(getCommand(id).phase).toBe('阶段 8');
    }
  });

  it('阶段 9 的前处理命令已实现', () => {
    expect(isCommandEnabled('analysis.mesh')).toBe(true);
    expect(getCommand('analysis.mesh').phase).toBe('阶段 9');
  });

  it('阶段 6 的撤销与重做命令已实现', () => {
    expect(isCommandEnabled('edit.undo')).toBe(true);
    expect(isCommandEnabled('edit.redo')).toBe(true);
    expect(getCommand('edit.undo').phase).toBe('阶段 6');
    expect(getCommand('edit.redo').phase).toBe('阶段 6');
  });

  it('阶段 5 的工程文件命令已实现', () => {
    for (const id of [
      'file.new',
      'file.open',
      'file.save',
      'file.saveAs',
      'file.clearRecent',
    ] as const) {
      expect(isCommandEnabled(id)).toBe(true);
      expect(getCommand(id).phase).toBe('阶段 5');
    }
  });

  it('阶段 3 的四种基础几何体命令已实现', () => {
    for (const id of ['model.box', 'model.sphere', 'model.cylinder', 'model.cone'] as const) {
      expect(isCommandEnabled(id)).toBe(true);
      expect(getCommand(id).phase).toBe('阶段 3');
    }
  });

  it('每个未实现命令都标注了计划实现阶段', () => {
    for (const command of listCommands()) {
      if (command.status === 'planned') {
        expect(command.phase).toBeTruthy();
      }
    }
  });
});
