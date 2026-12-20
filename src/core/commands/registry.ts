/**
 * 命令注册表：UI 中所有可触发动作的唯一来源。
 *
 * status = 'planned' 的命令表示当前阶段尚未实现，
 * 界面必须显式禁用并标注「未实现」，不得伪装成可用功能。
 */

export type CommandStatus = 'implemented' | 'planned';

export interface CommandDefinition {
  id: string;
  label: string;
  shortcut?: string;
  status: CommandStatus;
  /** 计划实现阶段，界面据此说明该功能何时可用。 */
  phase: string;
  description: string;
}

/** 命令 ID 保留字面量类型，便于在调用处做穷尽性检查。 */
function defineCommand<const Id extends string>(
  id: Id,
  label: string,
  status: CommandStatus,
  phase: string,
  description: string,
  shortcut?: string,
): {
  id: Id;
  label: string;
  shortcut?: string;
  status: CommandStatus;
  phase: string;
  description: string;
} {
  return { id, label, status, phase, description, shortcut };
}

export const COMMANDS = {
  'file.new': defineCommand(
    'file.new',
    '新建工程',
    'implemented',
    '阶段 5',
    '创建空白工程文档（有未保存修改时先提示）',
    'Ctrl+N',
  ),
  'file.open': defineCommand(
    'file.open',
    '打开工程',
    'implemented',
    '阶段 5',
    '从 .em3d 文件载入工程（有未保存修改时先提示）',
    'Ctrl+O',
  ),
  'file.save': defineCommand(
    'file.save',
    '保存工程',
    'implemented',
    '阶段 5',
    '保存当前工程到磁盘（首次保存会弹出另存为）',
    'Ctrl+S',
  ),
  'file.saveAs': defineCommand(
    'file.saveAs',
    '另存为',
    'implemented',
    '阶段 5',
    '以新文件名保存工程',
  ),
  'file.clearRecent': defineCommand(
    'file.clearRecent',
    '清除最近工程列表',
    'implemented',
    '阶段 5',
    '清空最近打开过的工程记录',
  ),
  'file.exit': defineCommand('file.exit', '退出', 'implemented', '阶段 1', '关闭应用程序窗口'),
  'file.importStep': defineCommand(
    'file.importStep',
    '导入 STEP',
    'implemented',
    '阶段 8',
    '从 STEP 文件导入精确实体',
  ),
  'file.exportStep': defineCommand(
    'file.exportStep',
    '导出 STEP',
    'implemented',
    '阶段 8',
    '把选中对象导出为 STEP 文件',
  ),
  'edit.undo': defineCommand(
    'edit.undo',
    '撤销',
    'implemented',
    '阶段 6',
    '撤销上一步建模操作',
    'Ctrl+Z',
  ),
  'edit.redo': defineCommand(
    'edit.redo',
    '重做',
    'implemented',
    '阶段 6',
    '重做被撤销的操作',
    'Ctrl+Y',
  ),
  'edit.delete': defineCommand(
    'edit.delete',
    '删除对象',
    'implemented',
    '阶段 4',
    '删除当前选中的模型对象',
    'Delete',
  ),
  'edit.duplicate': defineCommand(
    'edit.duplicate',
    '复制对象',
    'implemented',
    '阶段 4',
    '复制当前选中的模型对象',
  ),
  'edit.clearSelection': defineCommand(
    'edit.clearSelection',
    '清除选择',
    'implemented',
    '阶段 4',
    '取消当前选中状态',
    'Escape',
  ),
  'view.toggleTree': defineCommand(
    'view.toggleTree',
    '显示/隐藏模型树',
    'implemented',
    '阶段 1',
    '切换左侧模型树面板',
  ),
  'view.toggleProperties': defineCommand(
    'view.toggleProperties',
    '显示/隐藏属性面板',
    'implemented',
    '阶段 1',
    '切换右侧属性面板',
  ),
  'view.resetLayout': defineCommand(
    'view.resetLayout',
    '重置布局',
    'implemented',
    '阶段 1',
    '恢复默认面板宽度与显示状态',
    'Ctrl+0',
  ),
  'view.resetCamera': defineCommand(
    'view.resetCamera',
    '重置视角',
    'implemented',
    '阶段 2',
    '恢复默认相机视角',
    'Home',
  ),
  'view.fitModel': defineCommand(
    'view.fitModel',
    '适配模型',
    'implemented',
    '阶段 2',
    '缩放视图，使模型内容完整可见',
  ),
  'view.toggleGrid': defineCommand(
    'view.toggleGrid',
    '显示/隐藏网格',
    'implemented',
    '阶段 2',
    '切换三维视口的网格辅助线',
  ),
  'view.toggleAxes': defineCommand(
    'view.toggleAxes',
    '显示/隐藏坐标轴',
    'implemented',
    '阶段 2',
    '切换三维视口的 XYZ 坐标轴',
  ),
  'view.toggleTheme': defineCommand(
    'view.toggleTheme',
    '切换主题',
    'implemented',
    '阶段 1',
    '在深色与浅色主题之间切换',
  ),
  'model.box': defineCommand('model.box', '长方体', 'implemented', '阶段 3', '在视口中创建长方体'),
  'model.sphere': defineCommand(
    'model.sphere',
    '球体',
    'implemented',
    '阶段 3',
    '在视口中创建球体',
  ),
  'model.cylinder': defineCommand(
    'model.cylinder',
    '圆柱体',
    'implemented',
    '阶段 3',
    '在视口中创建圆柱体',
  ),
  'model.cone': defineCommand(
    'model.cone',
    '圆锥体',
    'implemented',
    '阶段 3',
    '在视口中创建圆锥体',
  ),
  'model.sketch': defineCommand(
    'model.sketch',
    '草图',
    'implemented',
    '阶段 8',
    '新建一张草图并打开草图编辑器',
  ),
  'model.editSketch': defineCommand(
    'model.editSketch',
    '编辑草图',
    'implemented',
    '阶段 8',
    '打开选中草图的二维编辑器',
  ),
  'model.extrude': defineCommand(
    'model.extrude',
    '拉伸',
    'implemented',
    '阶段 8',
    '把选中的草图轮廓拉伸为三维实体',
  ),
  'model.revolve': defineCommand(
    'model.revolve',
    '旋转',
    'implemented',
    '阶段 8',
    '把选中的草图轮廓绕轴旋转为三维实体',
  ),
  'model.cut': defineCommand(
    'model.cut',
    '布尔差集',
    'implemented',
    '阶段 8',
    '用第二个选中对象从主选对象中减去（Ctrl 多选）',
  ),
  'model.booleanUnion': defineCommand(
    'model.booleanUnion',
    '布尔并集',
    'implemented',
    '阶段 8',
    '把两个选中对象合并为一个实体（Ctrl 多选）',
  ),
  'model.booleanIntersection': defineCommand(
    'model.booleanIntersection',
    '布尔交集',
    'implemented',
    '阶段 8',
    '取两个选中对象的公共部分（Ctrl 多选）',
  ),
  'analysis.material': defineCommand(
    'analysis.material',
    '材料库',
    'implemented',
    '阶段 7',
    '查看材料参数与数据来源，并为选中对象分配材料',
  ),
  'analysis.mesh': defineCommand(
    'analysis.mesh',
    '前处理',
    'implemented',
    '阶段 9',
    '生成有限元网格，设置约束与载荷，保存分析工况',
  ),
  'analysis.solve': defineCommand(
    'analysis.solve',
    '求解',
    'implemented',
    '阶段 11',
    '运行 CalculiX 静力学求解并在视口显示结果云图',
  ),
  'analysis.results': defineCommand(
    'analysis.results',
    '结果查看',
    'implemented',
    '阶段 11',
    '查看云图、图例、极值，导出 CSV 与分析报告',
  ),
  'help.shortcuts': defineCommand(
    'help.shortcuts',
    '键盘快捷键',
    'implemented',
    '阶段 1',
    '查看当前可用的快捷键',
    'F1',
  ),
  'help.about': defineCommand(
    'help.about',
    '关于 EasyModel 3D',
    'implemented',
    '阶段 1',
    '显示版本与运行环境信息',
  ),
} satisfies Record<string, CommandDefinition>;

export type CommandId = keyof typeof COMMANDS;

/** 注册表中所有命令的联合类型（保留字面量 ID）。 */
export type AnyCommand = (typeof COMMANDS)[keyof typeof COMMANDS];

export const PLANNED_BADGE_TEXT = '未实现';

export function getCommand(id: CommandId): AnyCommand {
  const command = COMMANDS[id];
  if (!command) {
    throw new Error(`未注册的命令：${id}`);
  }
  return command;
}

export function isCommandEnabled(id: CommandId): boolean {
  return getCommand(id).status === 'implemented';
}

export function listCommands(): AnyCommand[] {
  return Object.values(COMMANDS);
}
