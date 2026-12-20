import { useEffect, useState } from 'react';
import { fetchRuntimeInfo } from '../../core/ipc/bridge';
import type { KernelStatus } from '../../engines/kernel/types';
import { useDocumentStore } from '../../stores/documentStore';
import { useUiStore } from '../../stores/uiStore';
import { useKernelStatus } from '../common/useKernelStatus';
import './StatusBar.css';

/** 从绝对路径中取出文件名，用于状态栏紧凑显示。 */
function toFileName(filePath: string): string {
  const parts = filePath.split(/[\\/]/).filter((part) => part !== '');
  return parts.length > 0 ? parts[parts.length - 1] : filePath;
}

/** 几何内核状态的显示文案。 */
const KERNEL_STATUS_TEXT: Record<KernelStatus, string> = {
  idle: '未加载',
  loading: '加载中',
  ready: '就绪',
  failed: '加载失败',
};

export function StatusBar() {
  const document = useDocumentStore((state) => state.document);
  const selectedObjectId = useDocumentStore((state) => state.selectedObjectId);
  const secondarySelectedObjectId = useDocumentStore((state) => state.secondarySelectedObjectId);
  const currentFilePath = useDocumentStore((state) => state.currentFilePath);
  const dirty = useDocumentStore((state) => state.dirty);
  const statusMessage = useUiStore((state) => state.statusMessage);
  const statusTone = useUiStore((state) => state.statusTone);
  const cameraPosition = useUiStore((state) => state.cameraPosition);
  const { status: kernelStatus, error: kernelError } = useKernelStatus();
  const [runtimeInfo, setRuntimeInfo] = useState<Em3dRuntimeInfo | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetchRuntimeInfo().then((info) => {
      if (!cancelled) {
        setRuntimeInfo(info);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const fileLabel = currentFilePath ? toFileName(currentFilePath) : '未保存';
  const selectionCount = (selectedObjectId ? 1 : 0) + (secondarySelectedObjectId ? 1 : 0);

  return (
    <footer className="em-statusbar" data-testid="status-bar">
      <div className="em-statusbar__group">
        <span
          className={
            'em-statusbar__dot' +
            (statusTone === 'warning'
              ? ' em-statusbar__dot--warning'
              : statusTone === 'success'
                ? ' em-statusbar__dot--success'
                : '')
          }
          aria-hidden="true"
        />
        <span className="em-statusbar__item">状态：{statusMessage}</span>
      </div>
      <div className="em-statusbar__group">
        <span className="em-statusbar__item">单位：{document.lengthUnit}</span>
        <span className="em-statusbar__item" data-testid="status-bar-camera">
          坐标：
          {cameraPosition ? cameraPosition.map((value) => value.toFixed(1)).join(' / ') : '—'}
        </span>
        <span className="em-statusbar__item" data-testid="status-bar-selection">
          选择对象：{selectionCount}
        </span>
        <span
          className="em-statusbar__item"
          data-testid="status-bar-kernel"
          title={kernelError?.message ?? '几何内核（OpenCascade）当前状态'}
        >
          内核：{KERNEL_STATUS_TEXT[kernelStatus]}
        </span>
        <span
          className="em-statusbar__item em-statusbar__item--file"
          data-testid="status-bar-file"
          title={currentFilePath ?? '尚未保存到磁盘'}
        >
          文件：{fileLabel}
          {dirty ? ' *' : ''}
        </span>
      </div>
      <div className="em-statusbar__group em-statusbar__group--end">
        {runtimeInfo ? (
          <span className="em-statusbar__item">
            v{runtimeInfo.appVersion} · Electron {runtimeInfo.electronVersion}
          </span>
        ) : (
          <span className="em-statusbar__item">浏览器预览模式</span>
        )}
      </div>
    </footer>
  );
}
