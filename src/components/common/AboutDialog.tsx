import { useEffect, useState } from 'react';
import { fetchRuntimeInfo } from '../../core/ipc/bridge';
import { Modal } from './Modal';

export interface AboutDialogProps {
  onClose: () => void;
}

export function AboutDialog({ onClose }: AboutDialogProps) {
  const [info, setInfo] = useState<Em3dRuntimeInfo | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetchRuntimeInfo().then((value) => {
      if (!cancelled) {
        setInfo(value);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <Modal
      title="关于 EasyModel 3D"
      onClose={onClose}
      footer={
        <button type="button" className="em-button em-button--primary" onClick={onClose}>
          关闭
        </button>
      }
    >
      <p className="em-about__lead">
        EasyModel 3D 是一款面向初学者与工程学习者的轻量级三维 CAD/CAE 建模软件，当前版本处于「阶段
        7：工程属性与材料」。
      </p>
      <dl className="em-about__list">
        <div className="em-about__row">
          <dt>应用版本</dt>
          <dd className="em-mono">{info ? info.appVersion : '读取中'}</dd>
        </div>
        <div className="em-about__row">
          <dt>运行平台</dt>
          <dd className="em-mono">{info ? info.platform : '浏览器预览'}</dd>
        </div>
        <div className="em-about__row">
          <dt>Electron</dt>
          <dd className="em-mono">{info ? info.electronVersion : '-'}</dd>
        </div>
        <div className="em-about__row">
          <dt>Chromium</dt>
          <dd className="em-mono">{info ? info.chromeVersion : '-'}</dd>
        </div>
        <div className="em-about__row">
          <dt>Node.js</dt>
          <dd className="em-mono">{info ? info.nodeVersion : '-'}</dd>
        </div>
      </dl>
      <p className="em-about__note">
        本软件用于教学与学习用途。未经充分验证的计算结果不得作为实际工程安全认证依据。
      </p>
    </Modal>
  );
}
