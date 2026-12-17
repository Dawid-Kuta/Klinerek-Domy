import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';

let lastAnnouncedCopyMsg = '';

function legacyCopyText(text: string): boolean {
  const previousFocus = document.activeElement as HTMLElement | null;
  const field = Object.assign(document.createElement('textarea'), { value: text });
  field.setAttribute('readonly', '');
  field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
  document.body.append(field);
  field.select();
  try {
    return document.execCommand('copy');
  } finally {
    field.remove();
    previousFocus?.focus({ preventScroll: true });
  }
}

interface CopyCodeButtonProps {
  code: string;
  label?: string;
}

export const CopyCodeButton: React.FC<CopyCodeButtonProps> = ({
  code,
  label = 'Kopiuj kod domu',
}) => {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [liveMessage, setLiveMessage] = useState('');
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleCopy = async () => {
    if (!code) return;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }

    let ok = false;
    try {
      await navigator.clipboard.writeText(code);
      ok = true;
    } catch {
      ok = legacyCopyText(code);
    }

    let msg = ok ? 'Skopiowano' : 'Błąd kopiowania';
    if (msg === lastAnnouncedCopyMsg) {
      msg += '\u00A0';
    }
    lastAnnouncedCopyMsg = msg;

    setState(ok ? 'copied' : 'failed');
    setLiveMessage(msg);

    timerRef.current = window.setTimeout(() => {
      setState('idle');
      setLiveMessage('');
    }, 2200);
  };

  return (
    <span className="copy-action-wrap">
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        data-copied={state === 'copied' ? '' : undefined}
        data-failed={state === 'failed' ? '' : undefined}
        onClick={() => void handleCopy()}
      >
        {state === 'copied' ? (
          <Check size={15} aria-hidden="true" />
        ) : (
          <Copy size={15} aria-hidden="true" />
        )}
        <span>{state === 'copied' ? 'Skopiowano!' : label}</span>
      </button>
      <span
        className={`copy-status-bubble ${liveMessage ? 'is-visible' : ''}`}
        role="status"
      >
        {liveMessage}
      </span>
    </span>
  );
};
