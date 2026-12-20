import { useEffect, useState } from 'react';
import { fetchRuntimeInfo } from '../../core/ipc/bridge';
import { useDocumentStore } from '../../stores/documentStore';
import { useUiStore } from '../../stores/uiStore';
import './StatusBar.css';

export function StatusBar() {
  const document = useDocumentStore((state) => state.document);
  const selectedObjectId = useDocumentStore((state) => state.selectedObjectId);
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
