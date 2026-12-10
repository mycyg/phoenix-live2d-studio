import React, { useState } from 'react';
import {
  Download,
  Eye,
  EyeOff,
  Layers,
  RotateCcw,
  Sliders,
  Wind,
  ChevronDown,
  ChevronRight,
  ZoomIn,
  Volume2,
} from 'lucide-react';
import {
  PARAM_DEFINITIONS,
  type Live2DPartMeta,
  type ParamGroupId,
  type ParamId,
  type ParamValues,
  type PhysicsConfig,
  type RigManifest,
} from '../types/live2d';
import { StudioSlider } from './StudioSlider';
import { useI18n } from '../i18n/translations';
import { PartPreviewModal } from './PartPreviewModal';
import { SpeechPanel, useSpeechDict } from './SpeechPanel';

type InspectorTab = 'params' | 'parts' | 'physics' | 'speech';
type PartFilter = 'all' | 'face' | 'hair' | 'feathers' | 'wings' | 'body' | 'accessory';

interface InspectorPanelProps {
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

export const InspectorPanel: React.FC<InspectorPanelProps> = ({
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
  const { t, getPartLabel } = useI18n();
  const speechDict = useSpeechDict();
  const [tab, setTab] = useState<InspectorTab>('params');
  const [partFilter, setPartFilter] = useState<PartFilter>('all');
  const [previewPartId, setPreviewPartId] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({
    brows: true,
    mouth: true,
    physics: true,
  });

  const toggleGroup = (id: string) =>
    setCollapsed((prev) => ({ ...prev, [id]: !prev[id] }));

  const sortedParts: Live2DPartMeta[] = manifest
    ? [...manifest.parts]
        .sort((a, b) => b.zIndex - a.zIndex)
        .filter((p) => {
          if (partFilter === 'all') return true;
          if (partFilter === 'face') return p.group === 'face' || p.group === 'head';
          return p.group === partFilter;
        })
    : [];

  return (
    <>
      <aside className="fixed top-[76px] bottom-3 right-3 z-20 w-[332px] rounded-[20px] hig-material flex flex-col overflow-hidden">
        {/* Segmented Inspector Tabs */}
        <div
          className="p-2 border-b flex items-center gap-1"
          style={{ borderColor: 'var(--hig-separator)' }}
        >
          {(
            [
              { id: 'params', label: t.tabParams, icon: <Sliders className="w-3 h-3" /> },
              { id: 'parts', label: t.tabParts, icon: <Layers className="w-3 h-3" /> },
              { id: 'physics', label: t.tabPhysics, icon: <Wind className="w-3 h-3" /> },
              { id: 'speech', label: speechDict.tab, icon: <Volume2 className="w-3 h-3" /> },
            ] as const
          ).map((tItem) => {
            const active = tab === tItem.id;
            return (
              <button
                key={tItem.id}
                type="button"
                onClick={() => setTab(tItem.id)}
                className="md3-interactive flex-1 min-w-0 h-8 px-1 rounded-full text-[11.5px] font-semibold flex items-center justify-center gap-1 cursor-pointer"
                style={{
                  background: active
                    ? 'var(--md-sys-color-primary-container)'
                    : 'transparent',
                  color: active
                    ? 'var(--md-sys-color-on-primary-container)'
                    : 'var(--md-sys-color-on-surface-variant)',
                }}
              >
                <span className="shrink-0">{tItem.icon}</span>
                <span className="truncate">{tItem.label}</span>
              </button>
            );
          })}
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto studio-scroll p-3">
          {tab === 'params' && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between px-0.5">
                <span className="text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
                  {t.doubleClickReset}
                </span>
                <button
                  type="button"
                  onClick={onResetParams}
                  className="md3-interactive flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium cursor-pointer shrink-0"
                  style={{
                    background: 'var(--md-sys-color-surface-container-high)',
                    color: 'var(--md-sys-color-on-surface)',
                  }}
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>{t.reset}</span>
                </button>
              </div>

              {PARAM_GROUPS.map((groupId) => {
                const items = PARAM_DEFINITIONS.filter((d) => d.group === groupId);
                const isCollapsed = !!collapsed[groupId];
                return (
                  <div
                    key={groupId}
                    className="rounded-[14px] overflow-hidden"
                    style={{
                      background: 'var(--md-sys-color-surface-container-low)',
                      border: '1px solid var(--md-sys-color-outline-variant)',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => toggleGroup(groupId)}
                      className="w-full px-3 py-2 flex items-center justify-between text-left cursor-pointer hover:opacity-90"
                      style={{ background: 'var(--md-sys-color-surface-container)' }}
                    >
                      <span className="text-[12px] font-semibold">{t.paramGroups[groupId]}</span>
                      {isCollapsed ? (
                        <ChevronRight className="w-3.5 h-3.5 text-[var(--md-sys-color-on-surface-variant)]" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5 text-[var(--md-sys-color-on-surface-variant)]" />
                      )}
                    </button>

                    {!isCollapsed && (
                      <div className="px-3 py-2 flex flex-col gap-1">
                        {items.map((def) => (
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
                            onChange={(val) => onChangeParam(def.id, val)}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'parts' && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-[11.5px] font-medium text-[var(--md-sys-color-on-surface-variant)]">
                  {manifest?.parts.length ?? 0} {t.layersCount}
                </span>
                <button
                  type="button"
                  onClick={onExportRigJson}
                  className="md3-interactive flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium cursor-pointer"
                  style={{
                    background: 'var(--md-sys-color-primary-container)',
                    color: 'var(--md-sys-color-on-primary-container)',
                  }}
                >
                  <Download className="w-3 h-3" />
                  <span>{t.exportJson}</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1">
                {PART_FILTERS.map((f) => {
                  const active = partFilter === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setPartFilter(f.id)}
                      className="md3-interactive px-2.5 py-1 rounded-full text-[11px] font-medium cursor-pointer"
                      style={{
                        background: active
                          ? 'var(--md-sys-color-primary)'
                          : 'var(--md-sys-color-surface-container)',
                        color: active
                          ? 'var(--md-sys-color-on-primary)'
                          : 'var(--md-sys-color-on-surface-variant)',
                      }}
                    >
                      {String(t[f.key])}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-col gap-1.5">
                {sortedParts.map((part) => {
                  const st = partStates[part.id] ?? { visible: part.visible, opacity: part.opacity };
                  return (
                    <div
                      key={part.id}
                      className="flex items-center gap-2 p-2 rounded-[12px]"
                      style={{
                        background: 'var(--md-sys-color-surface-container-low)',
                        border: '1px solid var(--md-sys-color-outline-variant)',
                        opacity: st.visible ? 1 : 0.55,
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => setPreviewPartId(part.id)}
                        className="group relative w-9 h-9 rounded-[8px] shrink-0 overflow-hidden flex items-center justify-center cursor-pointer"
                        style={{
                          background: 'var(--md-sys-color-surface-container-highest)',
                          border: '1px solid var(--md-sys-color-outline-variant)',
                        }}
                        title={t.previewLayer}
                      >
                        <img
                          src={part.src}
                          alt={getPartLabel(part)}
                          className="w-full h-full object-contain"
                          loading="lazy"
                        />
                        <span className="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                          <ZoomIn className="w-3.5 h-3.5" />
                        </span>
                      </button>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[12px] font-medium truncate">
                            {getPartLabel(part)}
                          </span>
                          <span className="font-mono-num text-[10px] text-[var(--md-sys-color-on-surface-variant)] shrink-0">
                            Z{part.zIndex}
                          </span>
                          {part.clipBy && (
                            <span
                              className="text-[9.5px] px-1.5 py-0.2 rounded-full shrink-0"
                              style={{
                                background: 'var(--md-sys-color-secondary-container)',
                                color: 'var(--md-sys-color-on-secondary-container)',
                              }}
                            >
                              {t.maskBadge}
                            </span>
                          )}
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={1}
                          step={0.02}
                          value={st.opacity}
                          onChange={(e) =>
                            onChangePartState(part.id, { opacity: Number(e.target.value) })
                          }
                          className="studio-slider !h-4 mt-0.5"
                          aria-label={`${getPartLabel(part)} opacity`}
                        />
                      </div>

                      <button
                        type="button"
                        onClick={() => onChangePartState(part.id, { visible: !st.visible })}
                        className="md3-interactive w-7.5 h-7.5 rounded-full flex items-center justify-center cursor-pointer shrink-0"
                        style={{
                          background: st.visible
                            ? 'var(--md-sys-color-surface-container-high)'
                            : 'var(--md-sys-color-error-container)',
                          color: st.visible
                            ? 'var(--md-sys-color-on-surface)'
                            : 'var(--md-sys-color-on-error-container)',
                        }}
                        aria-label={`Toggle ${getPartLabel(part)}`}
                      >
                        {st.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'physics' && (
            <div className="flex flex-col gap-2.5">
              <div
                className="rounded-[14px] p-3 flex flex-col gap-2"
                style={{
                  background: 'var(--md-sys-color-surface-container-low)',
                  border: '1px solid var(--md-sys-color-outline-variant)',
                }}
              >
                {(
                  [
                    { key: 'enabled', label: t.physicsEngine },
                    { key: 'breathEnabled', label: t.autoBreath },
                    { key: 'autoBlink', label: t.autoBlink },
                    { key: 'flamePulse', label: t.flamePulse },
                  ] as const
                ).map((item) => {
                  const checked = physicsConfig[item.key];
                  return (
                    <label
                      key={item.key}
                      className="flex items-center justify-between gap-2 py-0.5 cursor-pointer"
                    >
                      <span className="text-[12px] font-medium">{item.label}</span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={checked}
                        onClick={() => onChangePhysics({ [item.key]: !checked })}
                        className="relative w-10 h-5.5 rounded-full transition-colors cursor-pointer"
                        style={{
                          background: checked
                            ? 'var(--md-sys-color-primary)'
                            : 'var(--md-sys-color-surface-container-highest)',
                        }}
                      >
                        <span
                          className="absolute top-0.5 left-0.5 w-4.5 h-4.5 rounded-full bg-white shadow transition-transform"
                          style={{ transform: checked ? 'translateX(18px)' : 'translateX(0)' }}
                        />
                      </button>
                    </label>
                  );
                })}
              </div>

              <div
                className="rounded-[14px] p-3 flex flex-col gap-1"
                style={{
                  background: 'var(--md-sys-color-surface-container-low)',
                  border: '1px solid var(--md-sys-color-outline-variant)',
                }}
              >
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
                  label={t.hairDamping}
                  value={physicsConfig.hairDamping}
                  min={0.35}
                  max={1.4}
                  step={0.05}
                  defaultValue={0.72}
                  onChange={(v) => onChangePhysics({ hairDamping: v })}
                />
                <StudioSlider
                  label={t.eyeJelly}
                  value={physicsConfig.eyeJellyIntensity}
                  min={0}
                  max={2.0}
                  step={0.05}
                  defaultValue={1.15}
                  onChange={(v) => onChangePhysics({ eyeJellyIntensity: v })}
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
                <StudioSlider
                  label={t.blinkInterval}
                  value={physicsConfig.blinkInterval}
                  min={1.4}
                  max={6.5}
                  step={0.1}
                  defaultValue={3.8}
                  unit="s"
                  onChange={(v) => onChangePhysics({ blinkInterval: v })}
                />
              </div>
            </div>
          )}

          {tab === 'speech' && <SpeechPanel />}
        </div>
      </aside>

      <PartPreviewModal
        parts={sortedParts}
        activePartId={previewPartId}
        onSelectPart={setPreviewPartId}
        onClose={() => setPreviewPartId(null)}
      />
    </>
  );
};
