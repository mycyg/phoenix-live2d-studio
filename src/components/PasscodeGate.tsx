import React, { useEffect, useRef, useState } from 'react';
import { Feather, Lock, ArrowRight, ShieldCheck } from 'lucide-react';

// SHA-256("phoenix-oc-gate::159357") — lightweight front-end passcode guard
const EXPECTED_HEX = '0b586b725d4a74e3144fb9b1ce6d38882708094fc7f3666f2ce634e2c1e40146';
const EXPECTED_FNV = 0xbb66b3bd;
const SESSION_KEY = 'phoenix-private-gallery-auth-v1';

function fnv1a32(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

async function verifyCode(raw: string): Promise<boolean> {
  const salted = `phoenix-oc-gate::${raw}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = new TextEncoder().encode(salted);
    const hash = await crypto.subtle.digest('SHA-256', buf);
    const hex = Array.from(new Uint8Array(hash))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return hex === EXPECTED_HEX;
  }
  return fnv1a32(salted) === EXPECTED_FNV;
}

export function isGalleryUnlocked(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(SESSION_KEY) === EXPECTED_HEX.slice(0, 16);
  } catch {
    return false;
  }
}

export function persistGalleryUnlock(): void {
  try {
    window.sessionStorage.setItem(SESSION_KEY, EXPECTED_HEX.slice(0, 16));
  } catch {
    // ignore storage errors
  }
}

interface PasscodeGateProps {
  onUnlock: () => void;
}

export const PasscodeGate: React.FC<PasscodeGateProps> = ({ onUnlock }) => {
  const [code, setCode] = useState('');
  const [error, setError] = useState(false);
  const [shaking, setShaking] = useState(false);
  const [checking, setChecking] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const verify = async (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    setChecking(true);
    const ok = await verifyCode(trimmed);
    setChecking(false);

    if (ok) {
      persistGalleryUnlock();
      setError(false);
      onUnlock();
      return;
    }

    setError(true);
    setShaking(true);
    setCode('');
    window.setTimeout(() => setShaking(false), 380);
    inputRef.current?.focus();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void verify(code);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = e.target.value.replace(/\s+/g, '');
    setCode(next);
    if (error) setError(false);
    if (next.length === 6) {
      void verify(next);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{
        background:
          'radial-gradient(circle at 50% 32%, #1d1926 0%, #0d0e14 68%, #07080b 100%)',
      }}
    >
      {/* Subtle golden gallery grid */}
      <div
        className="pointer-events-none absolute inset-0 opacity-30"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(224, 184, 104, 0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(224, 184, 104, 0.08) 1px, transparent 1px)',
          backgroundSize: '40px 40px',
        }}
      />

      <form
        onSubmit={handleSubmit}
        className={`relative w-full max-w-[356px] rounded-[24px] p-6 flex flex-col items-center gap-4 text-center transition-transform ${
          shaking ? 'translate-x-1.5' : ''
        }`}
        style={{
          background: 'rgba(18, 20, 29, 0.86)',
          backdropFilter: 'blur(28px) saturate(180%)',
          WebkitBackdropFilter: 'blur(28px) saturate(180%)',
          border: error
            ? '1px solid rgba(226, 90, 76, 0.65)'
            : '1px solid rgba(224, 184, 104, 0.24)',
          boxShadow: '0 28px 70px -14px rgba(0, 0, 0, 0.72)',
          color: '#f5f0e8',
        }}
      >
        {/* Emblem */}
        <div
          className="w-13 h-13 rounded-[16px] flex items-center justify-center"
          style={{
            background: 'linear-gradient(135deg, #c99b49 0%, #b0372b 100%)',
            boxShadow: '0 8px 24px -4px rgba(201, 155, 73, 0.45)',
          }}
        >
          <Feather className="w-6 h-6 text-white" />
        </div>

        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-center gap-1.5 text-[11px] font-medium tracking-widest uppercase text-[#e0b868]">
            <Lock className="w-3 h-3" />
            <span>Private Gallery</span>
          </div>
          <h1 className="text-[18px] font-semibold tracking-[-0.015em] text-[#fbf7f0]">
            白凰 · 私设展示间
          </h1>
          <p className="text-[12px] text-[#a9a296] leading-relaxed">
            请输入 6 位访问口令以查看 Live2D 互动模型
          </p>
        </div>

        <div className="w-full flex flex-col gap-2 pt-1">
          <input
            ref={inputRef}
            type="password"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={12}
            value={code}
            onChange={handleChange}
            placeholder="••••••"
            aria-label="访问口令"
            className="w-full h-12 px-4 rounded-[14px] text-center font-mono-num text-[20px] tracking-[0.42em] outline-none transition-all"
            style={{
              background: 'rgba(10, 11, 16, 0.78)',
              border: error
                ? '1.5px solid #e25a4c'
                : '1.5px solid rgba(224, 184, 104, 0.32)',
              color: '#fbe8be',
            }}
          />

          {error && (
            <span className="text-[11.5px] text-[#ff9b91] font-medium">
              口令不正确，请重新输入
            </span>
          )}

          <button
            type="submit"
            disabled={checking || code.trim().length === 0}
            className="md3-interactive mt-1 w-full h-11 rounded-full text-[13px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45"
            style={{
              background: 'linear-gradient(135deg, #d8ae5d 0%, #ba8935 100%)',
              color: '#241803',
              boxShadow: '0 6px 20px -4px rgba(216, 174, 93, 0.42)',
            }}
          >
            <span>{checking ? '验证中...' : '进入画廊'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-1.5 text-[10.5px] text-[#857e74] pt-1">
          <ShieldCheck className="w-3 h-3 text-[#c99b49]" />
          <span>私设自用预览 · 解锁前不加载模型贴图</span>
        </div>
      </form>
    </div>
  );
};
