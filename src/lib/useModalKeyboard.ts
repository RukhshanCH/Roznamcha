import { useEffect, useRef } from 'react';

/**
 * Item 83: full keyboard support for dialogs.
 * Escape closes; Enter submits — except when focus is on a
 * button/link/select/textarea (native behaviour wins there,
 * so Enter on Cancel still cancels) or during IME composition.
 */
export function useModalKeyboard(
  open: boolean,
  onClose: () => void,
  onSubmit?: () => void,
) {
  const handlers = useRef({ onClose, onSubmit });
  handlers.current = { onClose, onSubmit };

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handlers.current.onClose();
        return;
      }
      if (e.key !== 'Enter' || e.isComposing || !handlers.current.onSubmit) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === 'BUTTON' ||
        tag === 'A' ||
        tag === 'SELECT' ||
        tag === 'TEXTAREA' ||
        target?.isContentEditable
      ) {
        return;
      }
      e.preventDefault();
      handlers.current.onSubmit();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open]);
}
