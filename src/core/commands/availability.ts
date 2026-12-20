import { COMMANDS, type CommandId } from './registry';

/**
 * 命令可用性上下文。
 *
 * 静态的「是否已实现」由命令注册表决定；
 * 运行时的「当前是否可用」还需要历史状态等信息。
 */
export interface CommandAvailability {
  /** 是否存在可撤销的操作。 */
  canUndo: boolean;
  /** 是否存在可重做的操作。 */
  canRedo: boolean;
}

/**
 * 判断命令在当前状态下是否可用。
 *
 * 未实现的命令永远不可用（界面标注「未实现」）；
 * 已实现但依赖运行状态的命令（撤销 / 重做）按状态判定。
 */
export function isCommandAvailable(id: CommandId, availability: CommandAvailability): boolean {
  if (COMMANDS[id].status !== 'implemented') {
    return false;
  }
  switch (id) {
    case 'edit.undo':
      return availability.canUndo;
    case 'edit.redo':
      return availability.canRedo;
    default:
      return true;
  }
}

/**
 * 说明命令当前不可用的原因，供界面提示。
 *
 * 返回空字符串表示该命令不可用不是由运行状态导致的
 * （例如功能本身尚未实现）。
 */
export function describeUnavailableReason(
  id: CommandId,
  availability: CommandAvailability,
): string {
  switch (id) {
    case 'edit.undo':
      return availability.canUndo ? '' : '没有可撤销的操作';
    case 'edit.redo':
      return availability.canRedo ? '' : '没有可重做的操作';
    default:
      return '';
  }
}
