import type { CommandId } from '../../core/commands/registry';

export type MenuItemConfig =
  | { type: 'command'; commandId: CommandId }
  | { type: 'separator' }
  /** 最近工程列表，条目来自主进程持久化的记录。 */
  | { type: 'recent-projects' };

export interface MenuConfig {
  id: string;
  label: string;
  items: MenuItemConfig[];
}

export const MENUS: MenuConfig[] = [
  {
    id: 'file',
    label: '文件',
    items: [
      { type: 'command', commandId: 'file.new' },
      { type: 'command', commandId: 'file.open' },
      { type: 'command', commandId: 'file.save' },
      { type: 'command', commandId: 'file.saveAs' },
      { type: 'separator' },
      { type: 'command', commandId: 'file.importStep' },
      { type: 'command', commandId: 'file.exportStep' },
      { type: 'separator' },
      { type: 'recent-projects' },
      { type: 'command', commandId: 'file.clearRecent' },
      { type: 'separator' },
      { type: 'command', commandId: 'file.exit' },
    ],
  },
  {
    id: 'edit',
    label: '编辑',
    items: [
      { type: 'command', commandId: 'edit.undo' },
      { type: 'command', commandId: 'edit.redo' },
      { type: 'separator' },
      { type: 'command', commandId: 'edit.duplicate' },
      { type: 'command', commandId: 'edit.delete' },
    ],
  },
  {
    id: 'view',
    label: '视图',
    items: [
      { type: 'command', commandId: 'view.resetCamera' },
      { type: 'command', commandId: 'view.fitModel' },
      { type: 'separator' },
      { type: 'command', commandId: 'view.toggleGrid' },
      { type: 'command', commandId: 'view.toggleAxes' },
      { type: 'separator' },
      { type: 'command', commandId: 'view.toggleTree' },
      { type: 'command', commandId: 'view.toggleProperties' },
      { type: 'command', commandId: 'view.resetLayout' },
      { type: 'separator' },
      { type: 'command', commandId: 'view.toggleTheme' },
    ],
  },
  {
    id: 'model',
    label: '建模',
    items: [
      { type: 'command', commandId: 'model.box' },
      { type: 'command', commandId: 'model.sphere' },
      { type: 'command', commandId: 'model.cylinder' },
      { type: 'command', commandId: 'model.cone' },
      { type: 'separator' },
      { type: 'command', commandId: 'model.sketch' },
      { type: 'command', commandId: 'model.editSketch' },
      { type: 'separator' },
      { type: 'command', commandId: 'model.extrude' },
      { type: 'command', commandId: 'model.revolve' },
      { type: 'separator' },
      { type: 'command', commandId: 'model.booleanUnion' },
      { type: 'command', commandId: 'model.cut' },
      { type: 'command', commandId: 'model.booleanIntersection' },
    ],
  },
  {
    id: 'analysis',
    label: '分析',
    items: [
      { type: 'command', commandId: 'analysis.material' },
      { type: 'command', commandId: 'analysis.mesh' },
      { type: 'command', commandId: 'analysis.solve' },
      { type: 'command', commandId: 'analysis.results' },
    ],
  },
  {
    id: 'help',
    label: '帮助',
    items: [
      { type: 'command', commandId: 'help.shortcuts' },
      { type: 'command', commandId: 'help.about' },
    ],
  },
];
