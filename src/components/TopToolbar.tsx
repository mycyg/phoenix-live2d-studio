import React from 'react';
import {
  Camera,
  Feather,
  Grid3X3,
  MousePointer2,
  Moon,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Video,
  Layers,
} from 'lucide-react';
import { type RenderOptions, type StudioCharacter, type TrackingMode } from '../types/live2d';
import { useI18n } from '../i18n/translations';
import { LanguageSwitcher } from './LanguageSwitcher';

interface TopToolbarProps {
  activeCharacterId: StudioCharacter['id'];
  onSelectCharacter: (id: StudioCharacter['id']) => void;
  trackingMode: TrackingMode;
  onChangeMode: (mode: TrackingMode) => void;
  renderOptions: RenderOptions;
  onChangeRenderOptions: (patch: Partial<RenderOptions>) => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onSnapshot: () => void;
  faceDetected: boolean;
  poseDetected: boolean;
}

const MODE_ITEMS: Array<{ id: TrackingMode; icon: React.ReactNode }> = [
  { id: 'cursor', icon: <MousePointer2 className="w-3.5 h-3.5" /> },
  { id: 'demo', icon: <Sparkles className="w-3.5 h-3.5" /> },
  { id: 'webcam', icon: <Video className="w-3.5 h-3.5" /> },
  { id: 'manual', icon: <SlidersHorizontal className="w-3.5 h-3.5" /> },
];

const BG_CYCLE: Array<RenderOptions['backgroundStyle']> = [
  'studio',
  'dark',
  'crimson',
  'transparent',
  'chroma',
];

export const TopToolbar: React.FC<TopToolbarProps> = ({
  activeCharacterId,
  trackingMode,
  onChangeMode,
  renderOptions,
  onChangeRenderOptions,
  theme,
  onToggleTheme,
  onSnapshot,
  faceDetected,
  poseDetected,
}) => {
  const { t, getBgLabel, getModeLabel } = useI18n();
  const currentBgIdx = BG_CYCLE.indexOf(renderOptions.backgroundStyle);
  const nextBg = BG_CYCLE[(currentBgIdx + 1) % BG_CYCLE.length];
  const activeCharMeta = t.charNames[activeCharacterId];

  return (
    <header className="fixed top-3 left-3 right-3 z-30 h-13 px-3 rounded-[18px] hig-material flex items-center justify-between gap-3">
      {/* Left: Bespoke Private White Phoenix Emblem */}
      <div className="flex items-center gap-2.5 min-w-0 pl-1">
        <span
          className="w-7.5 h-7.5 rounded-[10px] flex items-center justify-center shrink-0"
          style={{
            background: 'linear-gradient(135deg, var(--md-sys-color-primary), var(--md-sys-color-secondary))',
            color: '#fff',
            boxShadow: '0 2px 8px color-mix(in srgb, var(--md-sys-color-primary) 35%, transparent)',
          }}
        >
          <Feather className="w-4 h-4" />
        </span>
        <div className="flex flex-col leading-tight min-w-0">
          <span className="text-[13px] font-semibold tracking-[-0.015em] truncate">
            {activeCharMeta.studioTitle}
          </span>
          <span className="text-[10px] text-[var(--md-sys-color-on-surface-variant)] font-mono-num">
            78 Parts · Holistic Mocap · Private Gallery
          </span>
        </div>
      </div>

      {/* Center: Segmented Mode Switcher */}
      <nav
        aria-label={t.trackingMode}
        className="flex items-center p-1 rounded-full gap-0.5"
        style={{
          background: 'var(--md-sys-color-surface-container-high)',
          border: '1px solid var(--md-sys-color-outline-variant)',
        }}
      >
        {MODE_ITEMS.map((item) => {
          const active = trackingMode === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onChangeMode(item.id)}
              className="md3-interactive relative flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-[12px] font-medium cursor-pointer whitespace-nowrap"
              style={{
                background: active ? 'var(--md-sys-color-primary)' : 'transparent',
                color: active
                  ? 'var(--md-sys-color-on-primary)'
                  : 'var(--md-sys-color-on-surface-variant)',
                boxShadow: active ? 'var(--hig-shadow-sm)' : 'none',
              }}
            >
              {item.icon}
              <span>{getModeLabel(item.id)}</span>
              {item.id === 'webcam' && (faceDetected || poseDetected) && (
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{ background: active ? '#6DE096' : '#2C7A4B' }}
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Right: Stage Controls (Zero External Links) */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() =>
            onChangeRenderOptions({ showMeshWireframe: !renderOptions.showMeshWireframe })
          }
          className="md3-interactive flex items-center gap-1.5 h-8.5 px-3 rounded-full text-[12px] font-medium cursor-pointer"
          style={{
            background: renderOptions.showMeshWireframe
              ? 'var(--md-sys-color-secondary-container)'
              : 'var(--md-sys-color-surface-container)',
            color: renderOptions.showMeshWireframe
              ? 'var(--md-sys-color-on-secondary-container)'
              : 'var(--md-sys-color-on-surface-variant)',
            border: '1px solid var(--md-sys-color-outline-variant)',
          }}
          title={t.wireframe}
        >
          <Grid3X3 className="w-3.5 h-3.5" />
          <span className="hidden md:inline">{t.wireframe}</span>
        </button>

        <button
          type="button"
          onClick={() => onChangeRenderOptions({ backgroundStyle: nextBg })}
          className="md3-interactive flex items-center gap-1.5 h-8.5 px-3 rounded-full text-[12px] font-medium cursor-pointer"
          style={{
            background:
              renderOptions.backgroundStyle === 'crimson'
                ? 'var(--md-sys-color-secondary-container)'
                : 'var(--md-sys-color-surface-container)',
            color:
              renderOptions.backgroundStyle === 'crimson'
                ? 'var(--md-sys-color-on-secondary-container)'
                : 'var(--md-sys-color-on-surface-variant)',
            border: '1px solid var(--md-sys-color-outline-variant)',
          }}
          title={t.switchBg}
        >
          <Layers className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">{getBgLabel(renderOptions.backgroundStyle)}</span>
        </button>

        <button
          type="button"
          onClick={onSnapshot}
          className="md3-interactive flex items-center gap-1.5 h-8.5 px-3 rounded-full text-[12px] font-medium cursor-pointer"
          style={{
            background: 'var(--md-sys-color-primary-container)',
            color: 'var(--md-sys-color-on-primary-container)',
          }}
          title={t.snapshot}
        >
          <Camera className="w-3.5 h-3.5" />
          <span className="hidden md:inline">{t.snapshot}</span>
        </button>

        <LanguageSwitcher />

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={t.toggleTheme}
          className="md3-interactive w-8.5 h-8.5 rounded-full flex items-center justify-center cursor-pointer"
          style={{
            background: 'var(--md-sys-color-surface-container)',
            color: 'var(--md-sys-color-on-surface)',
            border: '1px solid var(--md-sys-color-outline-variant)',
          }}
          title={t.toggleTheme}
        >
          {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
        </button>
      </div>
    </header>
  );
};
