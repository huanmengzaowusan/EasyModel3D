import { describe, expect, it } from 'vitest';
import {
  commandFail,
  commandOk,
  type Command,
  type CommandContext,
  type CommandResult,
} from '../../src/core/history/command';
import { CommandHistory } from '../../src/core/history/history';
import type { ModelObject } from '../../src/core/types/document';

interface FakeContext {
  context: CommandContext;
  objects: () => ModelObject[];
  selected: () => string | null;
  dirtyCount: () => number;
}

/** 构造与工程文档等价的测试上下文。 */
function createContext(): FakeContext {
  let objects: ModelObject[] = [];
  let selected: string | null = null;
  let dirtyCount = 0;
  return {
    context: {
      getObjects: () => objects,
      setObjects: (next) => {
        objects = next;
      },
      getSelectedObjectId: () => selected,
      setSelectedObjectId: (id) => {
        selected = id;
      },
      markDirty: () => {
        dirtyCount += 1;
      },
    },
    objects: () => objects,
    selected: () => selected,
    dirtyCount: () => dirtyCount,
  };
}

/** 记录调用顺序的测试命令。 */
class RecordingCommand implements Command {
  readonly id = 'test.command';

  readonly label: string;

  readonly mergeGroup: string | null;

  readonly log: string[];

  private readonly mergeable: boolean;

  private readonly failOnExecute: boolean;

  constructor(
    label: string,
    log: string[],
    options: { mergeGroup?: string | null; mergeable?: boolean; failOnExecute?: boolean } = {},
  ) {
    this.label = label;
    this.log = log;
    this.mergeGroup = options.mergeGroup ?? null;
    this.mergeable = options.mergeable ?? false;
    this.failOnExecute = options.failOnExecute ?? false;
  }

  execute(): CommandResult {
    this.log.push('execute:' + this.label);
    return this.failOnExecute ? commandFail(['执行失败']) : commandOk();
  }

  undo(): CommandResult {
    this.log.push('undo:' + this.label);
    return commandOk();
  }

  mergeWith(next: Command): boolean {
    if (!this.mergeable || !(next instanceof RecordingCommand)) {
      return false;
    }
    if (!this.mergeGroup || this.mergeGroup !== next.mergeGroup) {
      return false;
    }
    this.log.push('merge:' + next.label);
    return true;
  }
}

describe('命令历史栈', () => {
  it('执行命令后进入撤销栈，重做栈为空', () => {
    const history = new CommandHistory();
    const { context } = createContext();
    const log: string[] = [];

    history.execute(new RecordingCommand('A', log), context);

    expect(history.canUndo).toBe(true);
    expect(history.canRedo).toBe(false);
    expect(history.undoLabel).toBe('A');
    expect(history.snapshot().undoDepth).toBe(1);
  });

  it('撤销会调用命令的 undo 并把命令移入重做栈', () => {
    const history = new CommandHistory();
    const { context } = createContext();
    const log: string[] = [];

    history.execute(new RecordingCommand('A', log), context);
    const result = history.undo(context);

    expect(result.ok).toBe(true);
    expect(log).toEqual(['execute:A', 'undo:A']);
    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(true);
    expect(history.redoLabel).toBe('A');
  });

  it('重做会重新执行命令', () => {
    const history = new CommandHistory();
    const { context } = createContext();
    const log: string[] = [];

    history.execute(new RecordingCommand('A', log), context);
    history.undo(context);
    const result = history.redo(context);

    expect(result.ok).toBe(true);
    expect(log).toEqual(['execute:A', 'undo:A', 'execute:A']);
    expect(history.canUndo).toBe(true);
    expect(history.canRedo).toBe(false);
  });

  it('撤销后执行新命令会清空重做栈', () => {
    const history = new CommandHistory();
    const { context } = createContext();
    const log: string[] = [];

    history.execute(new RecordingCommand('A', log), context);
    history.undo(context);
    history.execute(new RecordingCommand('B', log), context);

    expect(history.canRedo).toBe(false);
    expect(history.snapshot().undoDepth).toBe(1);
    expect(history.undoLabel).toBe('B');
  });

  it('相同分组的相邻命令会合并为一步', () => {
    const history = new CommandHistory();
    const { context } = createContext();
    const log: string[] = [];

    history.execute(new RecordingCommand('A', log, { mergeGroup: 'g1', mergeable: true }), context);
    history.execute(new RecordingCommand('B', log, { mergeGroup: 'g1', mergeable: true }), context);

    expect(history.snapshot().undoDepth).toBe(1);
    expect(log).toEqual(['execute:A', 'execute:B', 'merge:B']);
  });

  it('不同分组或未声明分组的命令不会合并', () => {
    const history = new CommandHistory();
    const { context } = createContext();
    const log: string[] = [];

    history.execute(new RecordingCommand('A', log, { mergeGroup: 'g1', mergeable: true }), context);
    history.execute(new RecordingCommand('B', log, { mergeGroup: 'g2', mergeable: true }), context);
    history.execute(new RecordingCommand('C', log, { mergeable: true }), context);

    expect(history.snapshot().undoDepth).toBe(3);
    expect(log).not.toContain('merge:B');
  });

  it('历史容量超出后丢弃最早的一条', () => {
    const history = new CommandHistory(2);
    const { context } = createContext();
    const log: string[] = [];

    history.execute(new RecordingCommand('A', log), context);
    history.execute(new RecordingCommand('B', log), context);
    history.execute(new RecordingCommand('C', log), context);

    expect(history.snapshot().undoDepth).toBe(2);
    history.undo(context);
    history.undo(context);
    // 最早的一条 A 已被丢弃，无法再撤销。
    expect(history.canUndo).toBe(false);
    expect(log).toEqual(['execute:A', 'execute:B', 'execute:C', 'undo:C', 'undo:B']);
  });

  it('空栈撤销与重做给出明确错误', () => {
    const history = new CommandHistory();
    const { context } = createContext();

    const undoResult = history.undo(context);
    const redoResult = history.redo(context);

    expect(undoResult.ok).toBe(false);
    expect(undoResult.errors[0]).toContain('没有可撤销');
    expect(redoResult.ok).toBe(false);
    expect(redoResult.errors[0]).toContain('没有可重做');
  });

  it('执行失败的操作不会进入历史', () => {
    const history = new CommandHistory();
    const { context } = createContext();
    const log: string[] = [];

    const result = history.execute(
      new RecordingCommand('A', log, { failOnExecute: true }),
      context,
    );

    expect(result.ok).toBe(false);
    expect(history.canUndo).toBe(false);
    expect(history.snapshot().undoDepth).toBe(0);
  });

  it('清空历史后两侧都没有记录', () => {
    const history = new CommandHistory();
    const { context } = createContext();
    const log: string[] = [];

    history.execute(new RecordingCommand('A', log), context);
    history.clear();

    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(false);
    expect(history.snapshot()).toEqual({
      canUndo: false,
      canRedo: false,
      undoLabel: null,
      redoLabel: null,
      undoDepth: 0,
      redoDepth: 0,
    });
  });
});
