import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/utils/cn';

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
}

const sizeClasses = {
  sm: 'max-w-md',
  md: 'max-w-lg',
  lg: 'max-w-2xl',
};

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
}: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b1a13]/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="kb-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={cn(
          'kb-card-surface-accent kb-fade-in w-full rounded-[20px] p-5 sm:p-6',
          sizeClasses[size],
        )}
      >
        <div className="mb-4 flex items-start justify-between gap-4 border-b border-slate-400/15 pb-3.5">
          <div>
            <h2 id="kb-modal-title" className="text-lg font-bold text-[#f6f1e1]">
              {title}
            </h2>
            {description && <p className="mt-0.5 text-xs text-[#c2c6b4]">{description}</p>}
          </div>
          <button
            type="button"
            aria-label="Close modal"
            onClick={onClose}
            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-slate-400/20 bg-[#10241b] text-[#c2c6b4] transition hover:border-[#e9dfc7]/50 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[70vh] overflow-y-auto">{children}</div>

        {footer && (
          <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5 border-t border-slate-400/15 pt-4">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
