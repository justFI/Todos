import { useCallback, useRef, type CompositionEvent, type KeyboardEvent } from 'react';

/**
 * Bulletproof Chinese/CJK IME composition guard across Chrome, Safari/WebKit, Firefox, and mobile keyboards.
 * Handles the Safari quirk where `compositionend` fires right before the confirming `keydown` Enter event.
 */
export function useImeGuard() {
  const composingRef = useRef(false);
  const lastEndAtRef = useRef(0);

  const onCompositionStart = useCallback((_e?: CompositionEvent) => {
    composingRef.current = true;
  }, []);

  const onCompositionEnd = useCallback((_e?: CompositionEvent) => {
    composingRef.current = false;
    lastEndAtRef.current = Date.now();
  }, []);

  const isImeEvent = useCallback((e: KeyboardEvent): boolean => {
    const native = e.nativeEvent as unknown as {
      isComposing?: boolean;
      keyCode?: number;
    };
    if (composingRef.current) return true;
    if (native.isComposing) return true;
    if (e.keyCode === 229 || native.keyCode === 229) return true;
    if (Date.now() - lastEndAtRef.current < 100) return true;
    return false;
  }, []);

  const isComposing = useCallback(() => composingRef.current, []);

  return {
    onCompositionStart,
    onCompositionEnd,
    isImeEvent,
    isComposing,
  };
}
