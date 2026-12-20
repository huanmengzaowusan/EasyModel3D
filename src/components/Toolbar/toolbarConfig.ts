import {
  Activity,
  Box,
  Circle,
  Copy,
  Cylinder,
  FilePlus,
  FolderOpen,
  MousePointer2,
  MoveUp,
  Pencil,
  Redo2,
  Save,
  Scissors,
  Trash2,
  Triangle,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import type { CommandId } from '../../core/commands/registry';
import type { ActiveTool } from '../../stores/uiStore';

export interface ToolbarItemConfig {
  id: string;
  label: string;
  icon: LucideIcon;
  kind: 'command' | 'tool';
  commandId?: CommandId;
  tool?: ActiveTool;
}

export interface ToolbarGroupConfig {
  id: string;
  items: ToolbarItemConfig[];
}

export const TOOLBAR_GROUPS: ToolbarGroupConfig[] = [
  {
    id: 'file',
    items: [
      { id: 'new', label: '新建', icon: FilePlus, kind: 'command', commandId: 'file.new' },
      { id: 'open', label: '打开', icon: FolderOpen, kind: 'command', commandId: 'file.open' },
      { id: 'save', label: '保存', icon: Save, kind: 'command', commandId: 'file.save' },
    ],
  },
  {
    id: 'edit',
    items: [
      { id: 'undo', label: '撤销', icon: Undo2, kind: 'command', commandId: 'edit.undo' },
      { id: 'redo', label: '重做', icon: Redo2, kind: 'command', commandId: 'edit.redo' },
      { id: 'duplicate', label: '复制', icon: Copy, kind: 'command', commandId: 'edit.duplicate' },
      { id: 'delete', label: '删除', icon: Trash2, kind: 'command', commandId: 'edit.delete' },
    ],
  },
  {
    id: 'model',
    items: [
      { id: 'select', label: '选择', icon: MousePointer2, kind: 'tool', tool: 'select' },
      { id: 'sketch', label: '草图', icon: Pencil, kind: 'command', commandId: 'model.sketch' },
      { id: 'extrude', label: '拉伸', icon: MoveUp, kind: 'command', commandId: 'model.extrude' },
      { id: 'cut', label: '切除', icon: Scissors, kind: 'command', commandId: 'model.cut' },
    ],
  },
  {
    id: 'primitive',
    items: [
      { id: 'box', label: '长方体', icon: Box, kind: 'command', commandId: 'model.box' },
      { id: 'sphere', label: '球体', icon: Circle, kind: 'command', commandId: 'model.sphere' },
      {
        id: 'cylinder',
        label: '圆柱体',
        icon: Cylinder,
        kind: 'command',
        commandId: 'model.cylinder',
      },
      { id: 'cone', label: '圆锥体', icon: Triangle, kind: 'command', commandId: 'model.cone' },
    ],
  },
  {
    id: 'analysis',
    items: [
      { id: 'solve', label: '分析', icon: Activity, kind: 'command', commandId: 'analysis.solve' },
    ],
  },
];
