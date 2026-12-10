import React from 'react';
import {
  Crosshair,
  Feather,
  FlipHorizontal2,
  Mic,
  MicOff,
  Smile,
  UserCheck,
  Video,
  VideoOff,
  AlertCircle,
  CheckCircle2,
  Shield,
  Eye,
} from 'lucide-react';
import {
  ACTION_PRESETS,
  EXPRESSION_PRESETS,
  VOWEL_PRESETS,
  type ActionMotionId,
  type FaceTrackingConfig,
  type TrackingTelemetry,
  type VowelPreset,
} from '../types/live2d';
import { StudioSlider } from './StudioSlider';
import { useI18n } from '../i18n/translations';

interface TrackingDockProps {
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
}

export const TrackingDock: React.FC<TrackingDockProps> = ({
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
}) => {
  const { t } = useI18n();
  return (
    <aside className="fixed top-[76px] bottom-3 left-3 z-20 w-[278px] flex flex-col gap-2.5 pointer-events-none">
      {/* Section 1: 12 Full-Body Dance & Wing Motions + 8 Aristocratic Expressions + Vowels */}
      <section className="pointer-events-auto rounded-[20px] hig-material p-3 flex flex-col gap-2.5 max-h-[58%] overflow-y-auto studio-scroll">
        {/* 12 Wing, Dance & Full-Body Actions */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-1.5">
            <Feather className="w-3.5 h-3.5 text-[var(--md-sys-color-secondary)]" />
            <h2 className="text-[12px] font-semibold tracking-[-0.01em]">{t.actions}</h2>
          </div>
          <div className="grid grid-cols-3 gap-1">
            {ACTION_PRESETS.map((act) => {
              const active = activeActionId === act.id;
              return (
                <button
                  key={act.id}
                  type="button"
                  onClick={() => onSelectAction(act.id)}
                  title={act.description}
                  className="md3-interactive h-7.5 px-1.5 rounded-[10px] text-[11px] font-medium cursor-pointer flex items-center justify-center truncate"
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

        {/* 8 Expressions */}
        <div
          className="pt-2 border-t flex flex-col gap-1.5"
          style={{ borderColor: 'var(--hig-separator)' }}
        >
          <div className="flex items-center gap-1.5">
            <Smile className="w-3.5 h-3.5 text-[var(--md-sys-color-primary)]" />
            <h2 className="text-[12px] font-semibold tracking-[-0.01em]">{t.expressions}</h2>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {EXPRESSION_PRESETS.map((preset) => {
              const active = activeExpressionId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onSelectExpression(preset.id)}
                  className="md3-interactive h-7.5 px-2 rounded-[10px] text-[11.5px] font-medium cursor-pointer flex items-center justify-center truncate"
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

        {/* AIUEO Vowels */}
        <div
          className="pt-2 border-t flex flex-col gap-1.5"
          style={{ borderColor: 'var(--hig-separator)' }}
        >
          <span className="text-[11px] font-medium text-[var(--md-sys-color-on-surface-variant)]">
            {t.vowels}
          </span>
          <div className="grid grid-cols-6 gap-1">
            {VOWEL_PRESETS.map((v) => {
              const active = activeVowelId === v.id;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => onSelectVowel(v)}
                  className="md3-interactive h-7.5 rounded-[9px] text-[11px] font-semibold flex items-center justify-center cursor-pointer truncate px-0.5"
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
      </section>

      {/* Section 2: Offline Holistic Full-Body + Face Motion Capture */}
      <section className="pointer-events-auto flex-1 min-h-0 rounded-[20px] hig-material p-3 flex flex-col gap-2 overflow-y-auto studio-scroll">
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5 min-w-0">
            <Video className="w-3.5 h-3.5 text-[var(--md-sys-color-primary)] shrink-0" />
            <h2 className="text-[12px] font-semibold tracking-[-0.01em] truncate">{t.tracking}</h2>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {telemetry.active && (
              <span
                className="font-mono-num text-[10px] font-semibold px-2 py-0.5 rounded-full flex items-center gap-1"
                style={{
                  background:
                    telemetry.faceDetected || telemetry.poseDetected
                      ? 'var(--md-sys-color-tertiary-container)'
                      : 'var(--md-sys-color-error-container)',
                  color:
                    telemetry.faceDetected || telemetry.poseDetected
                      ? 'var(--md-sys-color-on-tertiary-container)'
                      : 'var(--md-sys-color-on-error-container)',
                }}
              >
                {telemetry.faceDetected || telemetry.poseDetected ? (
                  <>
                    <CheckCircle2 className="w-3 h-3" />
                    {telemetry.fps > 0 ? `${telemetry.fps} FPS` : t.captured}
                  </>
                ) : (
                  t.waitingFace
                )}
              </span>
            )}
          </div>
        </div>

        {/* Tracking Scope Segmented Toggle: Full-Body+Face vs Face-Only */}
        <div
          className="grid grid-cols-2 gap-1 p-0.5 rounded-[11px]"
          style={{
            background: 'var(--md-sys-color-surface-container-high)',
            border: '1px solid var(--md-sys-color-outline-variant)',
          }}
        >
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
                className="md3-interactive h-7 rounded-[9px] text-[11px] font-semibold cursor-pointer flex items-center justify-center gap-1"
                style={{
                  background: active ? 'var(--md-sys-color-primary)' : 'transparent',
                  color: active
                    ? 'var(--md-sys-color-on-primary)'
                    : 'var(--md-sys-color-on-surface-variant)',
                }}
              >
                {opt.id === 'holistic' && <UserCheck className="w-3 h-3" />}
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        {/* Camera / Holistic Skeleton Privacy Viewport */}
        <div
          className="relative w-full aspect-[16/10] rounded-[13px] overflow-hidden shrink-0"
          style={{
            background:
              telemetry.active && trackingConfig.privacyMode
                ? 'radial-gradient(circle at 50% 45%, #1c1824 0%, #090a0f 100%)'
                : 'var(--md-sys-color-surface-container-highest)',
            border: '1px solid var(--md-sys-color-outline-variant)',
          }}
        >
          <video
            ref={videoRef}
            playsInline
            muted
            className="w-full h-full object-cover transition-opacity duration-200"
            style={{
              transform: trackingConfig.mirror ? 'scaleX(-1)' : 'none',
              opacity: telemetry.active && !trackingConfig.privacyMode ? 1 : 0,
            }}
          />
          <canvas
            ref={overlayCanvasRef}
            width={320}
            height={200}
            className="absolute inset-0 w-full h-full pointer-events-none"
            style={{
              transform: trackingConfig.mirror ? 'scaleX(-1)' : 'none',
              opacity:
                telemetry.active && (trackingConfig.showLandmarks || trackingConfig.privacyMode)
                  ? 1
                  : 0,
            }}
          />

          {telemetry.active && trackingConfig.privacyMode && (
            <div
              className="absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10px] font-medium flex items-center gap-1 pointer-events-none"
              style={{
                background: 'rgba(12, 13, 18, 0.78)',
                color: '#E0B868',
                border: '1px solid rgba(224, 184, 104, 0.32)',
              }}
            >
              <Shield className="w-2.5 h-2.5" />
              <span>{t.privacyLandmarksOnly}</span>
            </div>
          )}

          {telemetry.active && telemetry.poseDetected && (
            <div
              className="absolute bottom-1.5 right-2 px-1.5 py-0.5 rounded-full text-[9.5px] font-mono-num font-semibold pointer-events-none"
              style={{
                background: 'rgba(12, 13, 18, 0.72)',
                color: '#6DE096',
                border: '1px solid rgba(109, 224, 150, 0.35)',
              }}
            >
              {t.poseLocked}
            </div>
          )}

          {!telemetry.active && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-1.5">
              <VideoOff className="w-4 h-4 text-[var(--md-sys-color-on-surface-variant)] opacity-70" />
              <span className="text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
                {t.cameraOff}
              </span>
            </div>
          )}
        </div>

        {telemetry.error && (
          <div
            className="flex items-start gap-1.5 p-2 rounded-[11px] text-[11px] leading-snug"
            style={{
              background: 'var(--md-sys-color-error-container)',
              color: 'var(--md-sys-color-on-error-container)',
            }}
          >
            <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{telemetry.error}</span>
          </div>
        )}

        <button
          type="button"
          onClick={onToggleCamera}
          disabled={cameraStarting}
          className="md3-interactive w-full h-8.5 rounded-full text-[12px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
          style={{
            background: telemetry.active
              ? 'var(--md-sys-color-error-container)'
              : 'var(--md-sys-color-primary)',
            color: telemetry.active
              ? 'var(--md-sys-color-on-error-container)'
              : 'var(--md-sys-color-on-primary)',
          }}
        >
          {cameraStarting ? (
            <span>{t.startingCamera}</span>
          ) : telemetry.active ? (
            <>
              <VideoOff className="w-3.5 h-3.5" />
              <span>{t.stopTracking}</span>
            </>
          ) : (
            <>
              <Video className="w-3.5 h-3.5" />
              <span>{t.startTracking}</span>
            </>
          )}
        </button>

        <div className="grid grid-cols-2 gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => onChangeTrackingConfig({ privacyMode: !trackingConfig.privacyMode })}
            className="md3-interactive h-7.5 px-2 rounded-[10px] text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer"
            style={{
              background: trackingConfig.privacyMode
                ? 'var(--md-sys-color-primary-container)'
                : 'var(--md-sys-color-surface-container)',
              color: trackingConfig.privacyMode
                ? 'var(--md-sys-color-on-primary-container)'
                : 'var(--md-sys-color-on-surface)',
              border: '1px solid var(--md-sys-color-outline-variant)',
            }}
          >
            <Shield className="w-3 h-3" />
            <span className="truncate">{t.privacy}</span>
          </button>

          <button
            type="button"
            onClick={onCalibrate}
            disabled={!telemetry.active}
            className="md3-interactive h-7.5 px-2 rounded-[10px] text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45"
            style={{
              background: 'var(--md-sys-color-surface-container)',
              color: 'var(--md-sys-color-on-surface)',
              border: '1px solid var(--md-sys-color-outline-variant)',
            }}
          >
            <Crosshair className="w-3 h-3" />
            <span className="truncate">{t.calibrate}</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeTrackingConfig({ mirror: !trackingConfig.mirror })}
            className="md3-interactive h-7.5 px-2 rounded-[10px] text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer"
            style={{
              background: trackingConfig.mirror
                ? 'var(--md-sys-color-surface-container-high)'
                : 'var(--md-sys-color-surface-container)',
              color: 'var(--md-sys-color-on-surface)',
              border: '1px solid var(--md-sys-color-outline-variant)',
            }}
          >
            <FlipHorizontal2 className="w-3 h-3" />
            <span className="truncate">{t.mirror}</span>
          </button>

          <button
            type="button"
            onClick={onToggleAudioLipSync}
            className="md3-interactive h-7.5 px-2 rounded-[10px] text-[11px] font-medium flex items-center justify-center gap-1 cursor-pointer"
            style={{
              background: audioActive
                ? 'var(--md-sys-color-tertiary-container)'
                : 'var(--md-sys-color-surface-container)',
              color: audioActive
                ? 'var(--md-sys-color-on-tertiary-container)'
                : 'var(--md-sys-color-on-surface)',
              border: '1px solid var(--md-sys-color-outline-variant)',
            }}
          >
            {audioActive ? <Mic className="w-3 h-3" /> : <MicOff className="w-3 h-3" />}
            <span className="truncate">{t.audioLipSync}</span>
          </button>
        </div>

        <details className="pt-1 border-t" style={{ borderColor: 'var(--hig-separator)' }}>
          <summary className="text-[11px] font-medium text-[var(--md-sys-color-on-surface-variant)] cursor-pointer select-none flex items-center justify-between py-1">
            <span>{t.sensitivity}</span>
            <Eye className="w-3 h-3 opacity-70" />
          </summary>
          <div className="pt-1.5 flex flex-col gap-1">
            <StudioSlider
              label={t.smoothing}
              value={trackingConfig.smoothing}
              min={0}
              max={0.9}
              step={0.02}
              defaultValue={0.35}
              onChange={(v) => onChangeTrackingConfig({ smoothing: v })}
            />
            <StudioSlider
              label={t.headGain}
              value={trackingConfig.headSensitivity}
              min={0.5}
              max={2.0}
              step={0.05}
              defaultValue={1.15}
              onChange={(v) => onChangeTrackingConfig({ headSensitivity: v })}
            />
            <StudioSlider
              label={t.bodyGain}
              value={trackingConfig.bodySensitivity}
              min={0.5}
              max={2.0}
              step={0.05}
              defaultValue={1.15}
              onChange={(v) => onChangeTrackingConfig({ bodySensitivity: v })}
            />
            <StudioSlider
              label={t.exprGain}
              value={trackingConfig.eyeSensitivity}
              min={0.6}
              max={2.0}
              step={0.05}
              defaultValue={1.15}
              onChange={(v) =>
                onChangeTrackingConfig({ eyeSensitivity: v, mouthSensitivity: v })
              }
            />
          </div>
        </details>
      </section>
    </aside>
  );
};
