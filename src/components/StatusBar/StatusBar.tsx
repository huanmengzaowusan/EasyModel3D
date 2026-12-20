import { useEffect, useState } from 'react';
import { fetchRuntimeInfo } from '../../core/ipc/bridge';
import { useDocumentStore } from '../../stores/documentStore';
import { useUiStore } from '../../stores/uiStore';
import './StatusBar.css';

/** 从绝对路径中取出文件名，用于状态栏紧凑显示。 */
function toFileName(filePath: string): string {
  const parts = filePath.split(/[\\/]/).filter((part) => part !== '');
  return parts.length > 0 ? parts[parts.length - 1] : filePath;
}

export function StatusBar() {
  const document = useDocumentStore((state) => state.document);
  const selectedObjectId = useDocumentStore((state) => state.selectedObjectId);
  const currentFilePath = useDocumentStore((state) => state.currentFilePath);
  const dirty = useDocumentStore((state) => state.dirty);
  const statusMessage = useUiStore((state) => state.statusMessage);
  const statusTone = useUiStore((state) => state.statusTone);
  const cameraPosition = useUiStore((state) => state.cameraPosition);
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
        <span className="em-statusbar__item">选择对象：{selectedObjectId ? 1 : 0}</span>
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
