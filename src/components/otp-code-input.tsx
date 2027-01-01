'use client';

import React, { useRef } from 'react';

interface OtpCodeInputProps {
  value: string;
  onChange: (value: string) => void;
  onComplete?: (code: string) => void;
  disabled?: boolean;
  hasError?: boolean;
}

const CODE_LENGTH = 6;

export function OtpCodeInput({
  value,
  onChange,
  onComplete,
  disabled = false,
  hasError = false,
}: OtpCodeInputProps) {
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length: CODE_LENGTH }, (_, i) => value[i] || '');

  const focusBox = (index: number) => {
    const clamped = Math.max(0, Math.min(CODE_LENGTH - 1, index));
    inputRefs.current[clamped]?.focus();
    inputRefs.current[clamped]?.select();
  };

  const applyDigits = (startIndex: number, raw: string) => {
    const onlyDigits = raw.replace(/\D/g, '');
    if (!onlyDigits) return;

    const next = [...digits];
    let writeIndex = startIndex;
    for (const ch of onlyDigits) {
      if (writeIndex >= CODE_LENGTH) break;
      next[writeIndex] = ch;
      writeIndex++;
    }

    const joined = next.join('');
    onChange(joined);

    if (writeIndex < CODE_LENGTH) {
      focusBox(writeIndex);
    } else {
      inputRefs.current[CODE_LENGTH - 1]?.blur();
      if (joined.length === CODE_LENGTH && onComplete) {
        onComplete(joined);
      }
    }
  };

  const handleChange = (index: number, e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const onlyDigits = raw.replace(/\D/g, '');

    if (!onlyDigits) {
      const next = [...digits];
      next[index] = '';
      onChange(next.join(''));
      return;
    }

    // Handles both single character typing and mobile SMS/email autofill
    if (onlyDigits.length > 1) {
      applyDigits(onlyDigits.length >= CODE_LENGTH ? 0 : index, onlyDigits);
      return;
    }

    applyDigits(index, onlyDigits);
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      if (digits[index]) {
        const next = [...digits];
        next[index] = '';
        onChange(next.join(''));
      } else if (index > 0) {
        const next = [...digits];
        next[index - 1] = '';
        onChange(next.join(''));
        focusBox(index - 1);
      }
      e.preventDefault();
    } else if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      focusBox(index - 1);
    } else if (e.key === 'ArrowRight' && index < CODE_LENGTH - 1) {
      e.preventDefault();
      focusBox(index + 1);
    }
  };

  const handlePaste = (index: number, e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text');
    const onlyDigits = pasted.replace(/\D/g, '');
    if (!onlyDigits) return;
    e.preventDefault();
    applyDigits(onlyDigits.length >= CODE_LENGTH ? 0 : index, onlyDigits);
  };

  return (
    <div
      className="flex items-center justify-center gap-2 sm:gap-2.5"
      role="group"
      aria-label="6-digit verification code"
    >
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(el) => {
            inputRefs.current[index] = el;
          }}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={index === 0 ? 'one-time-code' : 'off'}
          maxLength={6}
          disabled={disabled}
          value={digit}
          aria-label={`Digit ${index + 1} of ${CODE_LENGTH}`}
          onChange={(e) => handleChange(index, e)}
          onKeyDown={(e) => handleKeyDown(index, e)}
          onPaste={(e) => handlePaste(index, e)}
          onFocus={(e) => e.currentTarget.select()}
          className={`h-12 w-10 sm:h-14 sm:w-12 rounded-xl border bg-white text-center text-lg font-bold tracking-tight text-slate-950 shadow-sm outline-none transition disabled:cursor-not-allowed disabled:opacity-50 ${
            hasError
              ? 'border-pink-400 ring-2 ring-pink-500/15 focus:border-pink-500'
              : digit
              ? 'border-pink-300 focus:border-pink-500 focus:ring-4 focus:ring-pink-500/15'
              : 'border-slate-200 hover:border-pink-200 focus:border-pink-400 focus:ring-4 focus:ring-pink-500/15'
          }`}
        />
      ))}
    </div>
  );
}
