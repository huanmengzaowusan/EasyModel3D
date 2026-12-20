import { projectService } from '../../modules/project/projectService';
import { useProjectStore } from '../../stores/projectStore';
import { useUiStore } from '../../stores/uiStore';
import { Modal } from './Modal';
import './RecoveryDialog.css';

export interface RecoveryDialogProps {
  onClose: () => void;
}

/**
 * 自动保存恢复对话框。
 *
 * 启动时若检测到比磁盘文件更新的自动保存副本，说明上次退出前有未保存的改动，
 * 由用户决定恢复还是忽略。
 */
export function RecoveryDialog({ onClose }: RecoveryDialogProps) {
  const recovery = useProjectStore((state) => state.recovery);
  const setRecovery = useProjectStore((state) => state.setRecovery);
  const setStatusMessage = useUiStore((state) => state.setStatusMessage);

  if (!recovery) {
    return null;
  }

  const handleRestore = (): void => {
    const result = projectService.restoreRecovery(recovery);
    if (result.ok) {
      setStatusMessage(result.message ?? '已恢复自动保存内容', 'success');
    } else {
      setStatusMessage(result.errors.join('；'), 'warning');
    }
    setRecovery(null);
    onClose();
  };

  const handleDiscard = (): void => {
    void projectService.discardRecovery(recovery);
    setRecovery(null);
    onClose();
  };

  return (
    <Modal
      title="发现未保存的自动保存"
      onClose={handleDiscard}
      width={520}
      footer={
        <>
          <button
            type="button"
            className="em-button"
            onClick={handleDiscard}
            data-testid="recovery-discard"
          >
            忽略
          </button>
          <button
            type="button"
            className="em-button em-button--primary"
            onClick={handleRestore}
            data-testid="recovery-restore"
          >
            恢复
          </button>
        </>
      }
    >
      <p className="em-recovery__lead">
        上一次退出的工程「{recovery.meta.projectName}」存在未保存的修改， 应用已自动保存了一份副本。
      </p>
      <dl className="em-recovery__list">
        <div className="em-recovery__row">
          <dt>自动保存时间</dt>
          <dd className="em-mono">{recovery.savedAt || '未知'}</dd>
        </div>
        <div className="em-recovery__row">
          <dt>关联文件</dt>
          <dd className="em-mono">{recovery.meta.filePath ?? '尚未手动保存'}</dd>
        </div>
      </dl>
      <p className="em-recovery__note">
        恢复后内容会作为未保存修改载入，需要你手动保存到磁盘；忽略则丢弃这份副本。
      </p>
    </Modal>
  );
}
