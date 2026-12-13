import React, { useState } from 'react';
import {
  Camera,
  Crosshair,
  Download,
  Eye,
  EyeOff,
  Feather,
  FlipHorizontal2,
  Grid3X3,
  Hand,
  Layers,
  Maximize2,
  Mic,
  MicOff,
  Moon,
  RotateCcw,
  Shield,
  Sliders,
  SlidersHorizontal,
  Smile,
  Sparkles,
  Sun,
  UserCheck,
  Video,
  VideoOff,
  Volume2,
  Wind,
  X,
  AlertCircle,
  CheckCircle2,
  ZoomIn,
} from 'lucide-react';
import {
  ACTION_PRESETS,
  EXPRESSION_PRESETS,
  PARAM_DEFINITIONS,
  VOWEL_PRESETS,
  type ActionMotionId,
  type FaceTrackingConfig,
  type Live2DPartMeta,
  type ParamGroupId,
  type ParamId,
  type ParamValues,
  type PhysicsConfig,
  type RenderOptions,
  type RigManifest,
  type StudioCharacter,
  type TrackingMode,
  type TrackingTelemetry,
  type VowelPreset,
} from '../types/live2d';
import { StudioSlider } from './StudioSlider';
import { SpeechPanel, useSpeechDict } from './SpeechPanel';
import { useI18n } from '../i18n/translations';
import { LanguageSwitcher } from './LanguageSwitcher';
import { PartPreviewModal } from './PartPreviewModal';

export type MobileSheetId =
  | 'expr'
  | 'tracking'
  | 'speech'
  | 'params'
  | 'parts'
  | 'physics'
  | null;

type PartFilter = 'all' | 'face' | 'hair' | 'feathers' | 'wings' | 'body' | 'accessory';

interface MobileStudioChromeProps {
  activeCharacterId: StudioCharacter['id'];
  onSelectCharacter: (id: StudioCharacter['id']) => void;
  activeSheet: MobileSheetId;
  onChangeSheet: (sheet: MobileSheetId) => void;
  trackingMode: TrackingMode;
  onChangeMode: (mode: TrackingMode) => void;
  renderOptions: RenderOptions;
  onChangeRenderOptions: (patch: Partial<RenderOptions>) => void;
  onResetView: () => void;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onSnapshot: () => void;
  renderFps: number;
  activeActionId: ActionMotionId;
  onSelectAction: (id: ActionMotionId) => void;
  activeExpressionId: string;
  onSelectExpression: (id: string) => void;
  activeVowelId: VowelPreset['id'] | null;
  onSelectVowel: (vowel: VowelPreset) => void;
  trackingConfig: FaceTrackingConfig;
  onChangeTrackingConfig: (patch: Partial<FaceTrackingConfig>) => void;
  telemetry: TrackingTelemetry;
  cameraStarting: boolean;
  onToggleCamera: () => void;
  onCalibrate: () => void;
  onToggleAudioLipSync: () => void;
  audioActive: boolean;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  overlayCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  params: ParamValues;
  onChangeParam: (id: ParamId, value: number) => void;
  onResetParams: () => void;
  manifest: RigManifest | null;
  partStates: Record<string, { visible: boolean; opacity: number }>;
  onChangePartState: (id: string, patch: { visible?: boolean; opacity?: number }) => void;
  physicsConfig: PhysicsConfig;
  onChangePhysics: (patch: Partial<PhysicsConfig>) => void;
  onExportRigJson: () => void;
}

const MODE_ITEMS: Array<{ id: TrackingMode; icon: React.ReactNode }> = [
  { id: 'cursor', icon: <Hand className="w-3.5 h-3.5" /> },
  { id: 'demo', icon: <Sparkles className="w-3.5 h-3.5" /> },
  { id: 'webcam', icon: <Video className="w-3.5 h-3.5" /> },
  { id: 'manual', icon: <SlidersHorizontal className="w-3.5 h-3.5" /> },
];

const BG_CYCLE: Array<RenderOptions['backgroundStyle']> = ['studio', 'dark', 'crimson', 'transparent', 'chroma'];
const PARAM_GROUPS: ParamGroupId[] = ['wings', 'body', 'head', 'eyes', 'mouth', 'brows', 'physics'];
const PART_FILTERS: Array<{ id: PartFilter; key: keyof ReturnType<typeof useI18n>['t'] }> = [
  { id: 'all', key: 'filterAll' },
  { id: 'feathers', key: 'filterFeathers' },
  { id: 'wings', key: 'filterWings' },
  { id: 'face', key: 'filterFace' },
  { id: 'hair', key: 'filterHair' },
  { id: 'body', key: 'filterBody' },
  { id: 'accessory', key: 'filterAccessory' },
];

export const MobileStudioChrome: React.FC<MobileStudioChromeProps> = ({
  activeCharacterId,
  activeSheet,
  onChangeSheet,
  trackingMode,
  onChangeMode,
  renderOptions,
  onChangeRenderOptions,
  onResetView,
  theme,
  onToggleTheme,
  onSnapshot,
  activeActionId,
  onSelectAction,
  activeExpressionId,
  onSelectExpression,
  activeVowelId,
  onSelectVowel,
  trackingConfig,
  onChangeTrackingConfig,
  telemetry,
  cameraStarting,
  onToggleCamera,
  onCalibrate,
  onToggleAudioLipSync,
  audioActive,
  videoRef,
  overlayCanvasRef,
  params,
  onChangeParam,
  onResetParams,
  manifest,
  partStates,
  onChangePartState,
  physicsConfig,
  onChangePhysics,
  onExportRigJson,
}) => {
  const { t, getBgLabel, getModeLabel, getPartLabel } = useI18n();
  const speechDict = useSpeechDict();
  const [partFilter, setPartFilter] = useState<PartFilter>('all');
  const [previewPartId, setPreviewPartId] = useState<string | null>(null);

  const currentBgIdx = BG_CYCLE.indexOf(renderOptions.backgroundStyle);
  const nextBg = BG_CYCLE[(currentBgIdx + 1) % BG_CYCLE.length];
  const activeCharMeta = t.charNames[activeCharacterId];

  const sortedParts: Live2DPartMeta[] = manifest
    ? [...manifest.parts]
        .sort((a, b) => b.zIndex - a.zIndex)
        .filter((p) => {
          if (partFilter === 'all') return true;
          if (partFilter === 'face') return p.group === 'face' || p.group === 'head';
          return p.group === partFilter;
        })
    : [];

  const dockTabs: Array<{ id: Exclude<MobileSheetId, null>; label: string; icon: React.ReactNode }> = [
    { id: 'expr', label: t.expressions, icon: <Smile className="w-[17px] h-[17px]" /> },
    { id: 'tracking', label: t.modeWebcam, icon: <Video className="w-[17px] h-[17px]" /> },
    { id: 'speech', label: speechDict.tab, icon: <Volume2 className="w-[17px] h-[17px]" /> },
    { id: 'params', label: t.tabParams, icon: <Sliders className="w-[17px] h-[17px]" /> },
    { id: 'parts', label: t.tabParts, icon: <Layers className="w-[17px] h-[17px]" /> },
    { id: 'physics', label: t.tabPhysics, icon: <Wind className="w-[17px] h-[17px]" /> },
  ];

  const handleToggleSheet = (id: Exclude<MobileSheetId, null>) => {
    onChangeSheet(activeSheet === id ? null : id);
  };

  return (
    <>
      {/* Top Compact Header */}
      <header className="fixed top-0 left-0 right-0 z-30 safe-top px-2.5 pointer-events-none">
        <div className="pointer-events-auto h-11.5 px-2.5 rounded-[16px] hig-material flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-6.5 h-6.5 rounded-[8px] flex items-center justify-center shrink-0"
              style={{
                background: 'linear-gradient(135deg, var(--md-sys-color-primary), var(--md-sys-color-secondary))',
                color: '#fff',
              }}
            >
              <Feather className="w-3.5 h-3.5" />
            </span>
            <span className="text-[12.5px] font-semibold truncate">{activeCharMeta.name}</span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() =>
                onChangeRenderOptions({ showMeshWireframe: !renderOptions.showMeshWireframe })
              }
              className="md3-interactive w-8 h-8 rounded-full flex items-center justify-center cursor-pointer"
              style={{
                background: renderOptions.showMeshWireframe
                  ? 'var(--md-sys-color-secondary-container)'
                  : 'var(--md-sys-color-surface-container)',
                color: renderOptions.showMeshWireframe
                  ? 'var(--md-sys-color-on-secondary-container)'
                  : 'var(--md-sys-color-on-surface)',
              }}
              aria-label={t.wireframe}
            >
              <Grid3X3 className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => onChangeRenderOptions({ backgroundStyle: nextBg })}
              className="md3-interactive h-8 px-2.5 rounded-full text-[11px] font-medium flex items-center gap-1 cursor-pointer"
              style={{
                background: 'var(--md-sys-color-surface-container)',
                color: 'var(--md-sys-color-on-surface)',
              }}
            >
              <Layers className="w-3 h-3" />
              <span>{getBgLabel(renderOptions.backgroundStyle)}</span>
            </button>

            <button
              type="button"
              onClick={onSnapshot}
              className="md3-interactive w-8 h-8 rounded-full flex items-center justify-center cursor-pointer"
              style={{
                background: 'var(--md-sys-color-primary-container)',
                color: 'var(--md-sys-color-on-primary-container)',
              }}
              aria-label={t.snapshot}
            >
              <Camera className="w-3.5 h-3.5" />
            </button>

            <LanguageSwitcher />

            <button
              type="button"
              onClick={onToggleTheme}
              className="md3-interactive w-8 h-8 rounded-full flex items-center justify-center cursor-pointer"
              style={{
                background: 'var(--md-sys-color-surface-container)',
                color: 'var(--md-sys-color-on-surface)',
              }}
              aria-label={t.toggleTheme}
            >
              {theme === 'light' ? <Moon className="w-3.5 h-3.5" /> : <Sun className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </header>

      {/* Persistent Hidden/Floating Camera Stream Node for Mobile */}
      <div
        className={
          activeSheet === 'tracking'
            ? 'hidden'
            : telemetry.active
              ? 'fixed top-[60px] right-2.5 z-25 w-[108px] aspect-[16/10] rounded-[12px] overflow-hidden hig-material'
              : 'fixed -top-[9999px] left-0 w-1 h-1 opacity-0 pointer-events-none'
        }
      >
        <video
          ref={activeSheet !== 'tracking' ? videoRef : undefined}
          playsInline
          muted
          className="w-full h-full object-cover"
          style={{
            transform: trackingConfig.mirror ? 'scaleX(-1)' : 'none',
            opacity: telemetry.active && !trackingConfig.privacyMode ? 1 : 0,
          }}
        />
        <canvas
          ref={activeSheet !== 'tracking' ? overlayCanvasRef : undefined}
          width={320}
          height={200}
          className="absolute inset-0 w-full h-full pointer-events-none"
          style={{
            transform: trackingConfig.mirror ? 'scaleX(-1)' : 'none',
            opacity: telemetry.active ? 1 : 0,
          }}
        />
      </div>

      {/* Mode Floating Pill above Bottom Dock */}
      {!activeSheet && (
        <div className="fixed bottom-[76px] left-1/2 -translate-x-1/2 z-25 flex items-center gap-1.5">
          <div
            className="flex items-center p-1 rounded-full gap-0.5 hig-material"
            role="tablist"
            aria-label={t.trackingMode}
          >
            {MODE_ITEMS.map((item) => {
              const active = trackingMode === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onChangeMode(item.id)}
                  className="md3-interactive flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium cursor-pointer whitespace-nowrap"
                  style={{
                    background: active ? 'var(--md-sys-color-primary)' : 'transparent',
                    color: active
                      ? 'var(--md-sys-color-on-primary)'
                      : 'var(--md-sys-color-on-surface-variant)',
                  }}
                >
                  {item.icon}
                  <span>{getModeLabel(item.id, true)}</span>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={onResetView}
            className="md3-interactive w-8 h-8 rounded-full hig-material flex items-center justify-center cursor-pointer"
            aria-label={t.recenter}
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Expandable Mobile Bottom Sheet */}
      {activeSheet && (
        <section className="fixed left-2 right-2 bottom-[74px] z-30 max-h-[50dvh] rounded-[22px] hig-material-elevated flex flex-col overflow-hidden mobile-sheet-enter">
          <div
            className="px-3.5 py-2.5 border-b flex items-center justify-between"
            style={{ borderColor: 'var(--hig-separator)' }}
          >
            <span className="text-[13px] font-semibold">
              {activeSheet === 'expr' && t.expressionsTitle}
              {activeSheet === 'tracking' && t.tracking}
              {activeSheet === 'speech' && speechDict.tab}
              {activeSheet === 'params' && t.tabParams}
              {activeSheet === 'parts' && `${manifest?.parts.length ?? 0} ${t.layersCount}`}
              {activeSheet === 'physics' && t.physicsEngine}
            </span>
            <button
              type="button"
              onClick={() => onChangeSheet(null)}
              className="w-7 h-7 rounded-full flex items-center justify-center cursor-pointer"
              style={{ background: 'var(--md-sys-color-surface-container-high)' }}
              aria-label={t.closePanel}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto studio-scroll p-3">
            {activeSheet === 'expr' && (
              <div className="flex flex-col gap-3">
                <div>
                  <div className="text-[11px] font-medium text-[var(--md-sys-color-on-surface-variant)] mb-1.5">
                    {t.actions}
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {ACTION_PRESETS.map((act) => {
                      const active = activeActionId === act.id;
                      return (
                        <button
                          key={act.id}
                          aria-pressed={active}
                          type="button"
                          onClick={() => onSelectAction(act.id)}
                          className="h-8.5 px-2 rounded-[11px] text-[11.5px] font-medium cursor-pointer truncate"
                          style={{
                            background: active
                              ? 'var(--md-sys-color-secondary-container)'
                              : 'var(--md-sys-color-surface-container)',
                            color: active
                              ? 'var(--md-sys-color-on-secondary-container)'
                              : 'var(--md-sys-color-on-surface)',
                            border: active
                              ? '1px solid var(--md-sys-color-secondary)'
                              : '1px solid var(--md-sys-color-outline-variant)',
                          }}
                        >
                          {t.actionNames[act.id] ?? act.nameZh}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-medium text-[var(--md-sys-color-on-surface-variant)] mb-1.5">
                    {t.expressions}
                  </div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {EXPRESSION_PRESETS.map((preset) => {
                      const active = activeExpressionId === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => onSelectExpression(preset.id)}
                          className="h-8.5 px-1 rounded-[10px] text-[10.5px] font-medium cursor-pointer truncate"
                          style={{
                            background: active
                              ? 'var(--md-sys-color-primary-container)'
                              : 'var(--md-sys-color-surface-container)',
                            color: active
                              ? 'var(--md-sys-color-on-primary-container)'
                              : 'var(--md-sys-color-on-surface)',
                            border: active
                              ? '1px solid var(--md-sys-color-primary)'
                              : '1px solid var(--md-sys-color-outline-variant)',
                          }}
                        >
                          {t.exprNames[preset.id] ?? preset.nameZh}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-6 gap-1.5">
                  {VOWEL_PRESETS.map((v) => {
                    const active = activeVowelId === v.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => onSelectVowel(v)}
                        className="h-8.5 rounded-[10px] text-[11.5px] font-semibold cursor-pointer"
                        style={{
                          background: active
                            ? 'var(--md-sys-color-primary-container)'
                            : 'var(--md-sys-color-surface-container)',
                          color: active
                            ? 'var(--md-sys-color-on-primary-container)'
                            : 'var(--md-sys-color-on-surface)',
                          border: active
                            ? '1px solid var(--md-sys-color-primary)'
                            : '1px solid var(--md-sys-color-outline-variant)',
                        }}
                      >
                        {v.id === 'REST' ? t.vowelRest : v.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {activeSheet === 'tracking' && (
              <div className="flex flex-col gap-2.5">
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { id: 'holistic', label: t.scopeHolistic },
                      { id: 'face', label: t.scopeFaceOnly },
                    ] as const
                  ).map((opt) => {
                    const active = trackingConfig.trackingScope === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onChangeTrackingConfig({ trackingScope: opt.id })}
                        className="h-8 rounded-[10px] text-[11.5px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                        style={{
                          background: active
                            ? 'var(--md-sys-color-primary)'
                            : 'var(--md-sys-color-surface-container)',
                          color: active
                            ? 'var(--md-sys-color-on-primary)'
                            : 'var(--md-sys-color-on-surface)',
                        }}
                      >
                        {opt.id === 'holistic' && <UserCheck className="w-3.5 h-3.5" />}
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div
                  className="relative w-full aspect-[16/9] rounded-[13px] overflow-hidden"
                  style={{
                    background:
                      telemetry.active && trackingConfig.privacyMode
                        ? 'radial-gradient(circle at 50% 45%, #1c1824 0%, #090a0f 100%)'
                        : 'var(--md-sys-color-surface-container-highest)',
                  }}
                >
                  <video
                    ref={videoRef}
                    playsInline
                    muted
                    className="w-full h-full object-cover"
                    style={{
                      transform: trackingConfig.mirror ? 'scaleX(-1)' : 'none',
                      opacity: telemetry.active && !trackingConfig.privacyMode ? 1 : 0,
                    }}
                  />
                  <canvas
                    ref={overlayCanvasRef}
                    width={320}
                    height={180}
                    className="absolute inset-0 w-full h-full pointer-events-none"
                    style={{
                      transform: trackingConfig.mirror ? 'scaleX(-1)' : 'none',
                      opacity: telemetry.active ? 1 : 0,
                    }}
                  />
                  {telemetry.active && (
                    <div className="absolute top-2 right-2 px-2 py-0.5 rounded-full text-[10px] font-mono-num flex items-center gap-1 bg-black/60 text-amber-200">
                      <CheckCircle2 className="w-3 h-3" />
                      {telemetry.poseDetected ? t.poseLocked : t.captured}
                    </div>
                  )}
                </div>

                {telemetry.error && (
                  <div className="flex items-center gap-1.5 p-2 rounded-[10px] text-[11px] bg-red-500/15 text-red-400">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>{telemetry.error}</span>
                  </div>
                )}

                <button
                  type="button"
                  onClick={onToggleCamera}
                  disabled={cameraStarting}
                  className="w-full h-9.5 rounded-full text-[12.5px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  style={{
                    background: telemetry.active
                      ? 'var(--md-sys-color-error-container)'
                      : 'var(--md-sys-color-primary)',
                    color: telemetry.active
                      ? 'var(--md-sys-color-on-error-container)'
                      : 'var(--md-sys-color-on-primary)',
                  }}
                >
                  {telemetry.active ? <VideoOff className="w-4 h-4" /> : <Video className="w-4 h-4" />}
                  <span>
                    {cameraStarting
                      ? t.startingCamera
                      : telemetry.active
                        ? t.stopTracking
                        : t.startFrontTracking}
                  </span>
                </button>

                <div className="grid grid-cols-4 gap-1.5">
                  <button
                    type="button"
                    onClick={() => onChangeTrackingConfig({ privacyMode: !trackingConfig.privacyMode })}
                    className="h-8 rounded-[10px] text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer"
                    style={{
                      background: trackingConfig.privacyMode
                        ? 'var(--md-sys-color-primary-container)'
                        : 'var(--md-sys-color-surface-container)',
                    }}
                  >
                    <Shield className="w-3 h-3" />
                    <span>{t.privacy}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onCalibrate}
                    disabled={!telemetry.active}
                    className="h-8 rounded-[10px] text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer disabled:opacity-40"
                    style={{ background: 'var(--md-sys-color-surface-container)' }}
                  >
                    <Crosshair className="w-3 h-3" />
                    <span>{t.calibrate}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeTrackingConfig({ mirror: !trackingConfig.mirror })}
                    className="h-8 rounded-[10px] text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer"
                    style={{ background: 'var(--md-sys-color-surface-container)' }}
                  >
                    <FlipHorizontal2 className="w-3 h-3" />
                    <span>{t.mirror}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onToggleAudioLipSync}
                    className="h-8 rounded-[10px] text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer"
                    style={{
                      background: audioActive
                        ? 'var(--md-sys-color-tertiary-container)'
                        : 'var(--md-sys-color-surface-container)',
                    }}
                  >
                    {audioActive ? <Mic className="w-3 h-3" /> : <MicOff className="w-3 h-3" />}
                    <span>Mic</span>
                  </button>
                </div>
              </div>
            )}

            {activeSheet === 'speech' && <SpeechPanel />}

            {activeSheet === 'params' && (
              <div className="flex flex-col gap-2">
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={onResetParams}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium cursor-pointer"
                    style={{ background: 'var(--md-sys-color-surface-container-high)' }}
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>{t.reset}</span>
                  </button>
                </div>
                {PARAM_GROUPS.map((gId) => (
                  <div
                    key={gId}
                    className="rounded-[13px] p-2.5 flex flex-col gap-1"
                    style={{ background: 'var(--md-sys-color-surface-container-low)' }}
                  >
                    <div className="text-[11.5px] font-semibold mb-0.5">{t.paramGroups[gId]}</div>
                    {PARAM_DEFINITIONS.filter((d) => d.group === gId).map((def) => (
                      <StudioSlider
                        key={def.id}
                        label={t.paramLabels[def.id] ?? def.labelZh}
                        value={params[def.id] ?? def.defaultValue}
                        min={def.min}
                        max={def.max}
                        step={def.step}
                        defaultValue={def.defaultValue}
                        unit={def.unit}
                        readOnly={def.readOnlyPhysics}
                        onChange={(v) => onChangeParam(def.id, v)}
                      />
                    ))}
                  </div>
                ))}
              </div>
            )}

            {activeSheet === 'parts' && (
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1">
                    {PART_FILTERS.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setPartFilter(f.id)}
                        className="px-2 py-0.5 rounded-full text-[11px] font-medium cursor-pointer"
                        style={{
                          background:
                            partFilter === f.id
                              ? 'var(--md-sys-color-primary)'
                              : 'var(--md-sys-color-surface-container)',
                          color:
                            partFilter === f.id
                              ? 'var(--md-sys-color-on-primary)'
                              : 'var(--md-sys-color-on-surface)',
                        }}
                      >
                        {String(t[f.key])}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={onExportRigJson}
                    className="p-1.5 rounded-full cursor-pointer shrink-0"
                    style={{ background: 'var(--md-sys-color-primary-container)' }}
                    aria-label={t.exportJson}
                  >
                    <Download className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex flex-col gap-1.5">
                  {sortedParts.map((part) => {
                    const st = partStates[part.id] ?? { visible: part.visible, opacity: part.opacity };
                    return (
                      <div
                        key={part.id}
                        className="flex items-center gap-2 p-1.5 rounded-[11px]"
                        style={{ background: 'var(--md-sys-color-surface-container-low)' }}
                      >
                        <button
                          type="button"
                          onClick={() => setPreviewPartId(part.id)}
                          className="relative w-8.5 h-8.5 rounded-[7px] overflow-hidden shrink-0 flex items-center justify-center"
                          style={{ background: 'var(--md-sys-color-surface-container-highest)' }}
                        >
                          <img src={part.src} alt={getPartLabel(part)} className="w-full h-full object-contain" />
                          <ZoomIn className="w-3 h-3 absolute bottom-0.5 right-0.5 opacity-70" />
                        </button>
                        <div className="flex-1 min-w-0">
                          <div className="text-[11.5px] font-medium truncate">
                            {getPartLabel(part)}{' '}
                            <span className="font-mono-num text-[10px] opacity-60">Z{part.zIndex}</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.02}
                            value={st.opacity}
                            onChange={(e) => onChangePartState(part.id, { opacity: Number(e.target.value) })}
                            className="studio-slider !h-4"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => onChangePartState(part.id, { visible: !st.visible })}
                          className="w-7.5 h-7.5 rounded-full flex items-center justify-center shrink-0"
                          style={{ background: 'var(--md-sys-color-surface-container-high)' }}
                        >
                          {st.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {activeSheet === 'physics' && (
              <div className="flex flex-col gap-2">
                <StudioSlider
                  label={t.featherDynamics}
                  value={physicsConfig.featherDynamics}
                  min={0}
                  max={2.2}
                  step={0.05}
                  defaultValue={1.2}
                  onChange={(v) => onChangePhysics({ featherDynamics: v })}
                />
                <StudioSlider
                  label={t.hairStiffness}
                  value={physicsConfig.hairStiffness}
                  min={0.4}
                  max={1.8}
                  step={0.05}
                  defaultValue={1.0}
                  onChange={(v) => onChangePhysics({ hairStiffness: v })}
                />
                <StudioSlider
                  label={t.clothIntensity}
                  value={physicsConfig.clothIntensity}
                  min={0}
                  max={2.0}
                  step={0.05}
                  defaultValue={1.2}
                  onChange={(v) => onChangePhysics({ clothIntensity: v })}
                />
                <StudioSlider
                  label={t.breathSpeed}
                  value={physicsConfig.breathSpeed}
                  min={0.4}
                  max={2.2}
                  step={0.05}
                  defaultValue={1.0}
                  onChange={(v) => onChangePhysics({ breathSpeed: v })}
                />
              </div>
            )}
          </div>
        </section>
      )}

      {/* Bottom 6-Tab Dock */}
      <nav
        aria-label={t.mobileToolbar}
        className="fixed bottom-0 left-0 right-0 z-30 safe-bottom px-2"
      >
        <div className="h-14 px-1.5 rounded-[20px] hig-material grid grid-cols-6 items-center">
          {dockTabs.map((tab) => {
            const active = activeSheet === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleToggleSheet(tab.id)}
                className="flex flex-col items-center justify-center gap-0.5 py-1 rounded-[13px] cursor-pointer"
                style={{
                  background: active ? 'var(--md-sys-color-primary-container)' : 'transparent',
                  color: active
                    ? 'var(--md-sys-color-on-primary-container)'
                    : 'var(--md-sys-color-on-surface-variant)',
                }}
              >
                {tab.icon}
                <span className="text-[10px] font-medium truncate max-w-full">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <PartPreviewModal
        parts={sortedParts}
        activePartId={previewPartId}
        onSelectPart={setPreviewPartId}
        onClose={() => setPreviewPartId(null)}
      />
    </>
  );
};
