import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import './Modal.css';

export interface ModalProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
}

export function Modal({ title, onClose, children, footer, width = 460 }: ModalProps) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return createPortal(
    <div className="em-modal__overlay" role="presentation" onMouseDown={onClose}>
      <div
        className="em-modal"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={{ width }}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="em-modal__header">
          <h2 className="em-modal__title">{title}</h2>
          <button type="button" className="em-modal__close" onClick={onClose} aria-label="关闭">
            <X size={15} />
          </button>
        </header>
        <div className="em-modal__body">{children}</div>
        {footer ? <footer className="em-modal__footer">{footer}</footer> : null}
      </div>
    </div>,
    document.body,
  );
}
