import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Maximize2, ZoomIn, ZoomOut, Feather } from 'lucide-react';
import {
  createDefaultParams,
  EXPRESSION_PRESETS,
  STUDIO_CHARACTERS,
  type ActionMotionId,
  type FaceTrackingConfig,
  type ParamId,
  type ParamValues,
  type PhysicsConfig,
  type RenderOptions,
  type RigManifest,
  type StudioCharacter,
  type TrackingMode,
  type TrackingTelemetry,
  type VowelPreset,
} from './types/live2d';
import { Live2DPhysicsEngine } from './engine/physics';
import { Live2DWebGLRenderer } from './engine/webglRenderer';
import { AudioLipSyncAnalyzer, WebcamFaceTracker, type Landmark3D } from './engine/faceTracker';
import { getSpeechEngine, type MouthShape } from './engine/speech';
import { TopToolbar } from './components/TopToolbar';
import { TrackingDock } from './components/TrackingDock';
import { InspectorPanel } from './components/InspectorPanel';
import { MobileStudioChrome, type MobileSheetId } from './components/MobileStudioChrome';
import { useI18n } from './i18n/translations';

const IDLE_TELEMETRY: TrackingTelemetry = {
  active: false,
  fps: 0,
  faceDetected: false,
  poseDetected: false,
  confidence: 0,
  headYaw: 0,
  headPitch: 0,
  headRoll: 0,
  jawOpen: 0,
  eyeBlinkL: 0,
  eyeBlinkR: 0,
  wingSpreadAvg: 0,
};

// MediaPipe 33-point full-body skeleton bone segments for Privacy Mode wireframe rendering
const POSE_CONNECTIONS: Array<[number, number]> = [
  [11, 12], // shoulders
  [11, 23], // left torso
  [12, 24], // right torso
  [23, 24], // pelvis
  [11, 13], [13, 15], // left arm / wing
  [12, 14], [14, 16], // right arm / wing
  [23, 25], [25, 27], // left leg
  [24, 26], [26, 28], // right leg
];

const FACE_OVAL_INDICES = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288,
  397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136,
  172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109, 10,
];

const speechEngine = getSpeechEngine();
const speechMouth: MouthShape = { open: 0, form: 0.12, funnel: 0, pucker: 0 };

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function getIsMobileViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerWidth < 1024;
}

/**
 * Evaluates full-body procedural motion curves for all 6 bespoke White Phoenix actions.
 */
function evaluateActionMotion(action: ActionMotionId, t: number): Partial<ParamValues> {
  if (action === 'idle') {
    // Serene gallery standing poise with subtle ambient breath sway
    return {
      ParamHipX: Math.sin(t * 0.65) * 0.04,
      ParamHipY: 0,
      ParamWingLSpread: 0.02 + Math.sin(t * 1.48) * 0.03,
      ParamWingRSpread: 0.02 + Math.sin(t * 1.48) * 0.03,
      ParamWingLFlap: Math.sin(t * 1.48 - 0.5) * 0.06,
      ParamWingRFlap: Math.sin(t * 1.48 - 0.5) * 0.06,
      ParamLegL: 0,
      ParamLegR: 0,
      ParamKneeL: 0,
      ParamKneeR: 0,
      ParamTailSpread: 0.16 + Math.sin(t * 1.48 - 0.4) * 0.08,
    };
  }

  if (action === 'spread') {
    // Grand 2-joint wing spread & primary feather fan cycle!
    const beat = 0.5 + 0.5 * Math.sin(t * 1.65 - Math.PI / 2);
    const flapWave = Math.sin(t * 1.65 - 0.65);
    return {
      ParamHipY: 0.12 + beat * 0.22,
      ParamBodyAngleY: -2.5 + beat * 5.5,
      ParamWingLSpread: 0.35 + beat * 0.92,
      ParamWingRSpread: 0.35 + beat * 0.92,
      ParamWingLFlap: 0.25 + flapWave * 0.62,
      ParamWingRFlap: 0.25 + flapWave * 0.62,
      ParamFeatherFluff: 1.28,
      ParamTailSpread: 0.45 + beat * 0.78,
      ParamFlameGlow: 1.25 + beat * 0.35,
      ParamLegL: -0.08 * beat,
      ParamLegR: -0.08 * beat,
      ParamKneeL: beat * 0.15,
      ParamKneeR: beat * 0.15,
    };
  }

  if (action === 'hover') {
    // Weightless celestial levitation with slow majestic wingbeats & graceful avian knee tuck!
    const floatWave = Math.sin(t * 1.35);
    const wingStroke = Math.sin(t * 1.35 - 0.55);
    return {
      ParamHipX: Math.sin(t * 0.7) * 0.12,
      ParamHipY: 0.58 + floatWave * 0.22,
      ParamBodyAngleZ: Math.sin(t * 0.7) * 3.8,
      ParamBodyAngleY: 3.5 + floatWave * 2.5,
      ParamWingLSpread: 0.52 + wingStroke * 0.42,
      ParamWingRSpread: 0.52 + wingStroke * 0.42,
      ParamWingLFlap: Math.sin(t * 1.35 - 1.05) * 0.72,
      ParamWingRFlap: Math.sin(t * 1.35 - 1.05) * 0.72,
      ParamFeatherFluff: 1.18,
      ParamLegL: 0.18 + Math.sin(t * 1.35) * 0.08,
      ParamLegR: -0.14 - Math.sin(t * 1.35) * 0.06,
      ParamKneeL: 0.48 + Math.sin(t * 1.35) * 0.14,
      ParamKneeR: 0.24 - Math.sin(t * 1.35) * 0.1,
      ParamTailSpread: 0.55 + Math.abs(wingStroke) * 0.35,
      ParamFlameGlow: 1.25,
    };
  }

  if (action === 'bow') {
    // Aristocratic divine bow: head & torso incline, wings fold softly inward
    const s = 0.5 + 0.5 * Math.sin(t * 1.15 - Math.PI / 2);
    const hold = Math.pow(s, 0.75);
    return {
      ParamAngleY: -hold * 16,
      ParamAngleZ: hold * 4.5,
      ParamBodyAngleY: -hold * 8.5,
      ParamBodyAngleZ: hold * 3.2,
      ParamHipY: -hold * 0.18,
      ParamWingLSpread: -hold * 0.28,
      ParamWingRSpread: -hold * 0.28,
      ParamWingLFlap: -hold * 0.35,
      ParamWingRFlap: -hold * 0.35,
      ParamTailSpread: 0.1 - hold * 0.22,
      ParamEyeLOpen: 1 - hold * 0.85,
      ParamEyeROpen: 1 - hold * 0.85,
      ParamEyeLSmile: hold * 0.65,
      ParamEyeRSmile: hold * 0.65,
    };
  }

  if (action === 'awakening') {
    // Blazing Phoenix Flame Awakening!
    const surge = 0.5 + 0.5 * Math.sin(t * 2.1);
    return {
      ParamHipY: 0.42 + surge * 0.18,
      ParamAngleY: 7 + surge * 5,
      ParamBodyAngleY: 5 + surge * 3,
      ParamWingLSpread: 1.05 + surge * 0.35,
      ParamWingRSpread: 1.05 + surge * 0.35,
      ParamWingLFlap: 0.55 + Math.sin(t * 2.1 - 0.5) * 0.42,
      ParamWingRFlap: 0.55 + Math.sin(t * 2.1 - 0.5) * 0.42,
      ParamFeatherFluff: 1.48,
      ParamTailSpread: 1.1 + surge * 0.25,
      ParamFlameGlow: 1.65 + surge * 0.15,
      ParamEyeStarry: 0.92,
      ParamKneeL: 0.22,
      ParamKneeR: 0.14,
    };
  }

  // 'salute' — Graceful asymmetric single-wing flourish
  const wave = 0.5 + 0.5 * Math.sin(t * 1.4 - Math.PI / 2);
  return {
    ParamAngleX: -10 * wave,
    ParamAngleZ: 9 * wave,
    ParamBodyAngleX: -6 * wave,
    ParamBodyAngleZ: 5 * wave,
    ParamHipX: -0.14 * wave,
    ParamWingLSpread: 0.15 + wave * 0.98,
    ParamWingLFlap: 0.25 + Math.sin(t * 1.4 - 0.5) * 0.55,
    ParamWingRSpread: -0.15 * wave,
    ParamWingRFlap: -0.18 * wave,
    ParamLegL: 0.16 * wave,
    ParamKneeL: 0.22 * wave,
    ParamTailSpread: 0.35 + wave * 0.48,
    ParamFeatherFluff: 1.15,
  };
}

export function App() {
  const { t } = useI18n();
  const [activeCharacterId, setActiveCharacterId] = useState<StudioCharacter['id']>('phoenix');
  const [isMobile, setIsMobile] = useState<boolean>(getIsMobileViewport);
  const [mobileSheet, setMobileSheet] = useState<MobileSheetId>(null);
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [manifest, setManifest] = useState<RigManifest | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [trackingMode, setTrackingMode] = useState<TrackingMode>('cursor');
  const [activeActionId, setActiveActionId] = useState<ActionMotionId>('idle');
  const [activeExpressionId, setActiveExpressionId] = useState<string>('default');
  const [activeVowelId, setActiveVowelId] = useState<VowelPreset['id'] | null>('REST');
  const [renderOptions, setRenderOptions] = useState<RenderOptions>(() => ({
    showMeshWireframe: false,
    showPivots: false,
    showBounds: false,
    backgroundStyle: 'studio',
    zoom: getIsMobileViewport() ? 1.02 : 0.94,
    panX: 0,
    panY: getIsMobileViewport() ? 0.0 : -0.02,
  }));

  const [physicsConfig, setPhysicsConfig] = useState<PhysicsConfig>({
    enabled: true,
    hairStiffness: 1.0,
    hairDamping: 0.72,
    eyeJellyIntensity: 1.15,
    clothIntensity: 1.2,
    featherDynamics: 1.25,
    breathEnabled: true,
    breathSpeed: 1.0,
    breathAmp: 1.0,
    autoBlink: true,
    blinkInterval: 3.8,
    flamePulse: true,
  });

  const [trackingConfig, setTrackingConfig] = useState<FaceTrackingConfig>({
    mode: 'cursor',
    trackingScope: 'holistic',
    mirror: true,
    privacyMode: false,
    smoothing: 0.35,
    headSensitivity: 1.15,
    eyeSensitivity: 1.15,
    mouthSensitivity: 1.15,
    bodySensitivity: 1.15,
    showLandmarks: true,
    audioLipSync: false,
  });

  const [partStates, setPartStates] = useState<Record<string, { visible: boolean; opacity: number }>>({});
  const [uiParams, setUiParams] = useState<ParamValues>(() => createDefaultParams());
  const [renderFps, setRenderFps] = useState(60);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [audioActive, setAudioActive] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<TrackingTelemetry>(IDLE_TELEMETRY);

  const stageRef = useRef<HTMLElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const rendererRef = useRef<Live2DWebGLRenderer | null>(null);
  const physicsRef = useRef<Live2DPhysicsEngine>(new Live2DPhysicsEngine());
  const trackerRef = useRef<WebcamFaceTracker>(new WebcamFaceTracker());
  const cameraStartRef = useRef<Promise<void> | null>(null);
  const audioRef = useRef<AudioLipSyncAnalyzer>(new AudioLipSyncAnalyzer());

  const manualParamsRef = useRef<ParamValues>(createDefaultParams());
  const targetExprRef = useRef<Partial<ParamValues> | null>(null);
  const liveParamsRef = useRef<ParamValues>(createDefaultParams());
  const actionStartRef = useRef<number>(performance.now() * 0.001);
  const cursorTargetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const cursorSmoothRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const isDraggingRef = useRef(false);
  const dragStartRef = useRef({ x: 0, y: 0, panX: 0, panY: 0 });
  const sheetAutoOffsetRef = useRef({ panY: 0, zoomAdd: 0 });

  const mockTrackingRef = useRef<{
    enabled: boolean;
    params: Partial<ParamValues>;
    telemetry: TrackingTelemetry;
    faceLandmarks: Landmark3D[];
    poseLandmarks: Landmark3D[];
  } | null>(null);

  const isMobileRef = useRef(isMobile);
  isMobileRef.current = isMobile;
  const mobileSheetRef = useRef(mobileSheet);
  mobileSheetRef.current = mobileSheet;
  const trackingModeRef = useRef(trackingMode);
  trackingModeRef.current = trackingMode;
  const activeActionRef = useRef(activeActionId);
  activeActionRef.current = activeActionId;
  const physicsConfigRef = useRef(physicsConfig);
  physicsConfigRef.current = physicsConfig;
  const trackingConfigRef = useRef(trackingConfig);
  trackingConfigRef.current = trackingConfig;
  const renderOptionsRef = useRef(renderOptions);
  renderOptionsRef.current = renderOptions;
  const audioActiveRef = useRef(audioActive);
  audioActiveRef.current = audioActive;

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? null : cur));
    }, 2400);
  }, []);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1023px)');
    const onChange = (e: MediaQueryListEvent) => {
      setIsMobile(e.matches);
      setRenderOptions((p) => ({
        ...p,
        zoom: e.matches ? 1.02 : 0.94,
        panX: 0,
        panY: e.matches ? 0.0 : -0.02,
      }));
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    if (canvasRef.current && !rendererRef.current) {
      try {
        rendererRef.current = new Live2DWebGLRenderer(canvasRef.current);
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : String(err));
        setLoading(false);
      }
    }
    return () => {
      rendererRef.current?.dispose();
      rendererRef.current = null;
      cameraStartRef.current = null;
      trackerRef.current.stop();
      audioRef.current.stop();
      speechEngine.stop();
    };
  }, []);

  useEffect(() => {
    document.title = t.charNames[activeCharacterId].studioTitle;
  }, [activeCharacterId, t]);

  useEffect(() => {
    let cancelled = false;
    const activeChar = STUDIO_CHARACTERS.find((c) => c.id === activeCharacterId) ?? STUDIO_CHARACTERS[0];

    async function loadCharacter() {
      setLoading(true);
      setLoadError(null);
      try {
        const res = await fetch(activeChar.rigUrl);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data: RigManifest = await res.json();
        if (cancelled) return;

        setManifest(data);
        const initialParts: Record<string, { visible: boolean; opacity: number }> = {};
        for (const p of data.parts) {
          initialParts[p.id] = { visible: p.visible, opacity: p.opacity };
        }
        setPartStates(initialParts);
        physicsRef.current.reset();

        if (rendererRef.current) {
          await rendererRef.current.loadRig(data);
        }
        if (!cancelled) setLoading(false);
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : String(err));
          setLoading(false);
        }
      }
    }
    void loadCharacter();
    return () => {
      cancelled = true;
    };
  }, [activeCharacterId]);

  const stopCamera = useCallback(() => {
    cameraStartRef.current = null;
    trackerRef.current.stop();
    setTelemetry(IDLE_TELEMETRY);
    setCameraStarting(false);
  }, []);

  const startCamera = useCallback(async () => {
    if (trackerRef.current.isRunning()) {
      setTrackingMode('webcam');
      return;
    }
    if (cameraStartRef.current) return cameraStartRef.current;

    let startTask: Promise<void> | null = null;
    startTask = (async () => {
      setCameraStarting(true);
      setTelemetry((prev) => ({ ...prev, error: undefined }));
      try {
        await new Promise((r) => requestAnimationFrame(r));
        const video = videoRef.current;
        if (!video) throw new Error('Video element unavailable');
        await trackerRef.current.start(video, t.cameraUnsupported);
        if (!trackerRef.current.isRunning()) return;
        setTrackingMode('webcam');
        setTrackingConfig((prev) => ({ ...prev, mode: 'webcam' }));
        showToast(t.toastTrackingOn);
      } catch (err) {
        const msg = err instanceof Error ? err.message : t.toastCameraFailed;
        setTelemetry({ ...IDLE_TELEMETRY, error: msg });
        showToast(t.toastCameraFailed);
      } finally {
        if (cameraStartRef.current === startTask) cameraStartRef.current = null;
        setCameraStarting(false);
      }
    })();

    cameraStartRef.current = startTask;
    return startTask;
  }, [showToast, t]);

  useEffect(() => {
    if (videoRef.current && trackerRef.current.isRunning()) {
      void trackerRef.current.attachVideo(videoRef.current);
    }
  }, [isMobile, mobileSheet]);

  const handleToggleCamera = useCallback(() => {
    if (trackerRef.current.isRunning()) {
      stopCamera();
      setTrackingMode('cursor');
      showToast(t.toastTrackingOff);
    } else {
      void startCamera();
    }
  }, [startCamera, stopCamera, showToast, t]);

  const handleChangeMode = useCallback(
    (mode: TrackingMode) => {
      setTrackingMode(mode);
      setTrackingConfig((prev) => ({ ...prev, mode }));
      if (mode === 'webcam' && !trackerRef.current.isRunning()) {
        void startCamera();
      } else if (mode !== 'webcam' && trackerRef.current.isRunning()) {
        stopCamera();
      }
    },
    [startCamera, stopCamera]
  );

  const handleSelectAction = useCallback((id: ActionMotionId) => {
    setActiveActionId(id);
    actionStartRef.current = performance.now() * 0.001;
    if (id === 'awakening') {
      const div = EXPRESSION_PRESETS.find((e) => e.id === 'divine');
      if (div) {
        setActiveExpressionId('divine');
        targetExprRef.current = { ...div.params };
      }
    }
  }, []);

  const handleSelectExpression = useCallback((id: string) => {
    const preset = EXPRESSION_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    setActiveExpressionId(id);
    setActiveVowelId(null);
    targetExprRef.current = { ...preset.params };
  }, []);

  const handleSelectVowel = useCallback((vowel: VowelPreset) => {
    setActiveVowelId(vowel.id);
    targetExprRef.current = {
      ...(targetExprRef.current ?? {}),
      ...vowel.params,
    };
  }, []);

  const handleChangeParam = useCallback((id: ParamId, value: number) => {
    targetExprRef.current = null;
    manualParamsRef.current[id] = value;
    setUiParams((prev) => ({ ...prev, [id]: value }));
  }, []);

  const handleResetParams = useCallback(() => {
    const def = createDefaultParams();
    manualParamsRef.current = def;
    targetExprRef.current = null;
    setActiveExpressionId('default');
    setActiveActionId('idle');
    setActiveVowelId('REST');
    setUiParams(def);
    physicsRef.current.reset();
    showToast(t.toastParamsReset);
  }, [showToast, t]);

  const handleChangePartState = useCallback(
    (id: string, patch: { visible?: boolean; opacity?: number }) => {
      rendererRef.current?.setPartState(id, patch);
      setPartStates((prev) => ({
        ...prev,
        [id]: {
          visible: patch.visible ?? prev[id]?.visible ?? true,
          opacity: patch.opacity ?? prev[id]?.opacity ?? 1,
        },
      }));
    },
    []
  );

  const handleToggleAudioLipSync = useCallback(async () => {
    if (audioActiveRef.current) {
      audioRef.current.stop();
      setAudioActive(false);
      showToast(t.toastAudioOff);
      return;
    }
    try {
      await audioRef.current.start();
      setAudioActive(true);
      showToast(t.toastAudioOn);
    } catch {
      showToast(t.toastMicDenied);
    }
  }, [showToast, t]);

  const handleSnapshot = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `phoenix-live2d-${Date.now()}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
    showToast(t.toastSnapshotSaved);
  }, [showToast, t]);

  const handleExportRigJson = useCallback(() => {
    if (!manifest) return;
    const blob = new Blob([JSON.stringify(manifest, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.download = 'phoenix-78part-rig.json';
    link.href = url;
    link.click();
    URL.revokeObjectURL(url);
    showToast(t.toastExported);
  }, [manifest, showToast, t]);

  const handleResetView = useCallback(() => {
    setRenderOptions((prev) => ({
      ...prev,
      zoom: isMobileRef.current ? 1.02 : 0.94,
      panX: 0,
      panY: isMobileRef.current ? 0.0 : -0.02,
    }));
    showToast(t.toastViewReset);
  }, [showToast, t]);

  // Holistic Privacy Mode Overlay Renderer (draws BOTH 468-pt face contours & 33-pt full-body skeleton!)
  const drawHolisticOverlay = useCallback(
    (faceLm: Landmark3D[], poseLm: Landmark3D[], privacyMode: boolean) => {
      const ov = overlayCanvasRef.current;
      if (!ov) return;
      const ctx = ov.getContext('2d');
      if (!ctx) return;
      const w = ov.width;
      const h = ov.height;
      ctx.clearRect(0, 0, w, h);

      if (privacyMode) {
        ctx.strokeStyle = 'rgba(224, 184, 104, 0.09)';
        ctx.lineWidth = 1;
        for (let gx = 20; gx < w; gx += 20) {
          ctx.beginPath();
          ctx.moveTo(gx, 0);
          ctx.lineTo(gx, h);
          ctx.stroke();
        }
        for (let gy = 20; gy < h; gy += 20) {
          ctx.beginPath();
          ctx.moveTo(0, gy);
          ctx.lineTo(w, gy);
          ctx.stroke();
        }
      }

      // 1. 33-point Full-Body Skeleton (luminous gold torso + crimson-gold wing-arms!)
      if (poseLm.length >= 29) {
        ctx.lineCap = 'round';
        for (const [a, b] of POSE_CONNECTIONS) {
          const pa = poseLm[a];
          const pb = poseLm[b];
          if (!pa || !pb) continue;
          if ((pa.visibility ?? 1) < 0.3 || (pb.visibility ?? 1) < 0.3) continue;
          const isArm = a === 11 || a === 12 || a === 13 || a === 14;
          ctx.strokeStyle = isArm ? 'rgba(235, 192, 96, 0.92)' : 'rgba(116, 212, 165, 0.85)';
          ctx.lineWidth = isArm ? 2.6 : 2.0;
          ctx.beginPath();
          ctx.moveTo(pa.x * w, pa.y * h);
          ctx.lineTo(pb.x * w, pb.y * h);
          ctx.stroke();
        }
        for (const idx of [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28]) {
          const pt = poseLm[idx];
          if (!pt || (pt.visibility ?? 1) < 0.3) continue;
          ctx.fillStyle = idx <= 16 ? '#FFE299' : '#8CF0B6';
          ctx.beginPath();
          ctx.arc(pt.x * w, pt.y * h, 3.0, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 2. 468-point Facial Contour Mesh
      if (faceLm.length >= 400) {
        ctx.strokeStyle = 'rgba(232, 198, 122, 0.85)';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        FACE_OVAL_INDICES.forEach((idx, i) => {
          const pt = faceLm[idx];
          if (!pt) return;
          if (i === 0) ctx.moveTo(pt.x * w, pt.y * h);
          else ctx.lineTo(pt.x * w, pt.y * h);
        });
        ctx.stroke();

        ctx.fillStyle = 'rgba(255, 230, 160, 0.78)';
        for (let i = 0; i < faceLm.length; i += 6) {
          const pt = faceLm[i];
          ctx.fillRect(pt.x * w - 0.8, pt.y * h - 0.8, 1.6, 1.6);
        }
      }
    },
    []
  );

  // Main 60 FPS WebGL2 + Action Motion + 18-Channel Physics3 + Holistic Mocap Render Loop
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let fpsCounter = 0;
    let fpsMark = lastTime;
    let uiSyncMark = lastTime;

    const frame = (now: number) => {
      const dt = Math.min(Math.max((now - lastTime) / 1000, 0.001), 0.05);
      lastTime = now;

      fpsCounter++;
      if (now - fpsMark >= 600) {
        setRenderFps(Math.round((fpsCounter * 1000) / (now - fpsMark)));
        fpsCounter = 0;
        fpsMark = now;
      }

      // 1. Smoothly blend expression preset targets into manualParamsRef
      if (targetExprRef.current) {
        let settled = true;
        const speed = Math.min(1, dt * 11);
        for (const [k, v] of Object.entries(targetExprRef.current) as Array<[ParamId, number]>) {
          const cur = manualParamsRef.current[k] ?? 0;
          const next = lerp(cur, v, speed);
          manualParamsRef.current[k] = next;
          if (Math.abs(next - v) > 0.004) settled = false;
        }
        if (settled) {
          for (const [k, v] of Object.entries(targetExprRef.current) as Array<[ParamId, number]>) {
            manualParamsRef.current[k] = v;
          }
          targetExprRef.current = null;
        }
      }

      const mode = trackingModeRef.current;
      const base: ParamValues = { ...manualParamsRef.current };
      let allowAutoBlink = true;

      // 2. Blend active Action Motion preset (works cleanly in cursor & demo modes!)
      const actionId = activeActionRef.current;
      if (mode === 'cursor' || mode === 'demo') {
        const actElapsed = now * 0.001 - actionStartRef.current;
        const actPose = evaluateActionMotion(actionId, actElapsed);
        for (const [k, v] of Object.entries(actPose) as Array<[ParamId, number]>) {
          if (k === 'ParamEyeLOpen' || k === 'ParamEyeROpen' || k === 'ParamEyeStarry') {
            base[k] = v;
          } else if (k === 'ParamAngleY' || k === 'ParamAngleZ' || k === 'ParamAngleX') {
            base[k] = (base[k] ?? 0) + v;
          } else {
            base[k] = v;
          }
        }
      }

      // 3. Apply Active Tracking Mode
      if (mode === 'cursor') {
        cursorSmoothRef.current.x = lerp(cursorSmoothRef.current.x, cursorTargetRef.current.x, Math.min(1, dt * 9));
        cursorSmoothRef.current.y = lerp(cursorSmoothRef.current.y, cursorTargetRef.current.y, Math.min(1, dt * 9));
        const cx = cursorSmoothRef.current.x;
        const cy = cursorSmoothRef.current.y;
        base.ParamAngleX += cx * 24;
        base.ParamAngleY += -cy * 18;
        base.ParamAngleZ += cx * -8;
        base.ParamEyeBallX = cx * 0.92;
        base.ParamEyeBallY = -cy * 0.78;
        base.ParamBodyAngleX += cx * 9;
        base.ParamBodyAngleY += -cy * 5;
        base.ParamBodyAngleZ += cx * -5;
        base.ParamHipX += cx * 0.12;
      } else if (mode === 'demo') {
        const tSec = now * 0.001;
        base.ParamAngleX += Math.sin(tSec * 0.85) * 18;
        base.ParamAngleY += Math.sin(tSec * 1.15 + 0.5) * 11;
        base.ParamAngleZ += Math.sin(tSec * 0.62) * 8;
        base.ParamEyeBallX = Math.sin(tSec * 1.35) * 0.72;
        base.ParamEyeBallY = Math.cos(tSec * 0.95) * 0.42;
        base.ParamBodyAngleX += Math.sin(tSec * 0.85 - 0.3) * 8;
        base.ParamBodyAngleZ += Math.sin(tSec * 0.62 - 0.25) * 5;
        if (actionId === 'idle') {
          // Showcase gentle poetic wing breathing & slight spread in demo mode!
          const wBeat = 0.5 + 0.5 * Math.sin(tSec * 1.1);
          base.ParamWingLSpread = 0.14 + wBeat * 0.42;
          base.ParamWingRSpread = 0.14 + wBeat * 0.42;
          base.ParamWingLFlap = Math.sin(tSec * 1.1 - 0.5) * 0.35;
          base.ParamWingRFlap = Math.sin(tSec * 1.1 - 0.5) * 0.35;
          base.ParamTailSpread = 0.28 + wBeat * 0.36;
        }
      } else if (mode === 'webcam') {
        if (mockTrackingRef.current?.enabled) {
          const mock = mockTrackingRef.current;
          Object.assign(base, mock.params);
          allowAutoBlink = false;
          drawHolisticOverlay(mock.faceLandmarks, mock.poseLandmarks, trackingConfigRef.current.privacyMode);
          if (now - uiSyncMark > 120) setTelemetry(mock.telemetry);
        } else if (trackerRef.current.isRunning()) {
          const { params: tracked, telemetry: tel } = trackerRef.current.step(trackingConfigRef.current);
          if (tracked) {
            Object.assign(base, tracked);
            if (tel.faceDetected) allowAutoBlink = false;
          }
          if (trackingConfigRef.current.showLandmarks || trackingConfigRef.current.privacyMode) {
            drawHolisticOverlay(
              trackerRef.current.getLandmarks(),
              trackerRef.current.getPoseLandmarks(),
              trackingConfigRef.current.privacyMode
            );
          }
          if (now - uiSyncMark > 120) setTelemetry(tel);
        }
      }

      // 4. Audio Mic Lip-Sync or Web Speech TTS Lip-Sync
      if (audioActiveRef.current) {
        const vol = audioRef.current.getMouthOpen();
        if (vol > 0.04) {
          base.ParamMouthOpenY = Math.max(base.ParamMouthOpenY, vol);
        }
      }
      if (speechEngine.sampleMouth(speechMouth, dt)) {
        base.ParamMouthOpenY = Math.max(base.ParamMouthOpenY, speechMouth.open);
        base.ParamMouthForm = speechMouth.form;
        base.ParamMouthFunnel = speechMouth.funnel;
        base.ParamMouthPucker = speechMouth.pucker;
      }

      // 5. Step 18-channel White Phoenix Physics3 + Synchronized 3-Stage Feather Breathing!
      const finalParams = physicsRef.current.update(dt, base, physicsConfigRef.current, allowAutoBlink);
      liveParamsRef.current = finalParams;

      // 6. Responsive Mobile Sheet Camera Framing Offset
      const wantPanY = isMobileRef.current && mobileSheetRef.current ? 0.32 : 0;
      const wantZoomAdd = isMobileRef.current && mobileSheetRef.current ? 0.14 : 0;
      sheetAutoOffsetRef.current.panY = lerp(sheetAutoOffsetRef.current.panY, wantPanY, Math.min(1, dt * 10));
      sheetAutoOffsetRef.current.zoomAdd = lerp(sheetAutoOffsetRef.current.zoomAdd, wantZoomAdd, Math.min(1, dt * 10));

      // 7. Render 78 HD Parts via WebGL2
      const canvas = canvasRef.current;
      const renderer = rendererRef.current;
      if (canvas && renderer) {
        const rect = canvas.getBoundingClientRect();
        renderer.resize(rect.width, rect.height, Math.min(window.devicePixelRatio || 1, 2));
        const ro = renderOptionsRef.current;
        renderer.render(finalParams, {
          ...ro,
          zoom: ro.zoom + sheetAutoOffsetRef.current.zoomAdd,
          panY: ro.panY + sheetAutoOffsetRef.current.panY,
        });
      }

      if (now - uiSyncMark >= 80) {
        uiSyncMark = now;
        setUiParams({ ...finalParams });
      }

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [drawHolisticOverlay]);

  // Pointer & Wheel Stage Interaction (Cursor Tracking + Drag Pan + Wheel Zoom)
  const handleStagePointerMove = useCallback((e: React.PointerEvent) => {
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    cursorTargetRef.current = {
      x: ((e.clientX - rect.left) / rect.width) * 2 - 1,
      y: ((e.clientY - rect.top) / rect.height) * 2 - 1,
    };
    if (isDraggingRef.current) {
      const dx = ((e.clientX - dragStartRef.current.x) / rect.width) * 2;
      const dy = -((e.clientY - dragStartRef.current.y) / rect.height) * 2;
      setRenderOptions((p) => ({
        ...p,
        panX: Math.max(-1.2, Math.min(1.2, dragStartRef.current.panX + dx)),
        panY: Math.max(-1.2, Math.min(1.2, dragStartRef.current.panY + dy)),
      }));
    }
  }, []);

  const handleStagePointerDown = useCallback((e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button, input, aside, header, nav')) return;
    isDraggingRef.current = true;
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      panX: renderOptionsRef.current.panX,
      panY: renderOptionsRef.current.panY,
    };
  }, []);

  const handleStagePointerUp = useCallback(() => {
    isDraggingRef.current = false;
  }, []);

  const handleStageWheel = useCallback((e: React.WheelEvent) => {
    const delta = e.deltaY < 0 ? 0.1 : -0.1;
    setRenderOptions((p) => ({
      ...p,
      zoom: Math.max(0.55, Math.min(3.4, +(p.zoom + delta).toFixed(2))),
    }));
  }, []);

  // Deterministic QA & Automation Hook (`window.__LIVE2D_STUDIO__`)
  useEffect(() => {
    (window as unknown as Record<string, unknown>).__LIVE2D_STUDIO__ = {
      setMode: (m: TrackingMode) => setTrackingMode(m),
      setAction: (a: ActionMotionId) => handleSelectAction(a),
      setExpression: (id: string) => handleSelectExpression(id),
      setBg: (bg: RenderOptions['backgroundStyle']) =>
        setRenderOptions((p) => ({ ...p, backgroundStyle: bg })),
      setTheme: (th: 'light' | 'dark') => setTheme(th),
      setWireframe: (v: boolean) => setRenderOptions((p) => ({ ...p, showMeshWireframe: v })),
      setZoomPan: (zoom: number, panX = 0, panY = 0) =>
        setRenderOptions((p) => ({ ...p, zoom, panX, panY })),
      setParams: (patch: Partial<ParamValues>) => {
        targetExprRef.current = null;
        Object.assign(manualParamsRef.current, patch);
      },
      setMockHolisticTracking: (cfg: {
        enabled: boolean;
        privacyMode?: boolean;
        params?: Partial<ParamValues>;
        faceLandmarks?: Landmark3D[];
        poseLandmarks?: Landmark3D[];
      }) => {
        if (!cfg.enabled) {
          mockTrackingRef.current = null;
          setTelemetry(IDLE_TELEMETRY);
          return;
        }
        setTrackingMode('webcam');
        setTrackingConfig((p) => ({
          ...p,
          mode: 'webcam',
          trackingScope: 'holistic',
          privacyMode: cfg.privacyMode ?? true,
        }));
        const tel: TrackingTelemetry = {
          active: true,
          fps: 60,
          faceDetected: true,
          poseDetected: (cfg.poseLandmarks?.length ?? 0) > 0,
          confidence: 0.99,
          headYaw: cfg.params?.ParamAngleX ?? 0,
          headPitch: cfg.params?.ParamAngleY ?? 0,
          headRoll: cfg.params?.ParamAngleZ ?? 0,
          jawOpen: cfg.params?.ParamMouthOpenY ?? 0,
          eyeBlinkL: 0,
          eyeBlinkR: 0,
          wingSpreadAvg: ((cfg.params?.ParamWingLSpread ?? 0) + (cfg.params?.ParamWingRSpread ?? 0)) * 0.5,
        };
        mockTrackingRef.current = {
          enabled: true,
          params: cfg.params ?? {},
          telemetry: tel,
          faceLandmarks: cfg.faceLandmarks ?? [],
          poseLandmarks: cfg.poseLandmarks ?? [],
        };
        setTelemetry(tel);
      },
      getState: () => ({
        partCount: manifest?.parts.length ?? 0,
        trackingMode: trackingModeRef.current,
        action: activeActionRef.current,
        params: liveParamsRef.current,
      }),
    };
  }, [handleSelectAction, handleSelectExpression, manifest]);

  const bgClass =
    renderOptions.backgroundStyle === 'dark'
      ? 'stage-bg-dark'
      : renderOptions.backgroundStyle === 'crimson'
        ? 'stage-bg-crimson'
        : renderOptions.backgroundStyle === 'transparent'
          ? 'stage-bg-transparent'
          : renderOptions.backgroundStyle === 'chroma'
            ? 'stage-bg-chroma'
            : 'stage-bg-studio';

  return (
    <main
      ref={stageRef}
      className={`relative w-full h-full overflow-hidden ${bgClass}`}
      onPointerMove={handleStagePointerMove}
      onPointerDown={handleStagePointerDown}
      onPointerUp={handleStagePointerUp}
      onPointerLeave={handleStagePointerUp}
      onWheel={handleStageWheel}
    >
      {/* Full-Bleed WebGL2 Live2D Canvas */}
      <canvas ref={canvasRef} className="block w-full h-full cursor-grab active:cursor-grabbing" />

      {/* Loading / Error Overlay */}
      {(loading || loadError) && (
        <div className="fixed inset-0 z-40 flex items-center justify-center pointer-events-none">
          <div className="hig-material-elevated px-5 py-3.5 rounded-[18px] flex items-center gap-3 pointer-events-auto">
            <Feather className="w-4 h-4 text-[var(--md-sys-color-primary)] animate-pulse" />
            <span className="text-[13px] font-medium">
              {loadError ? `${t.loadFailed}: ${loadError}` : t.loadingModel}
            </span>
          </div>
        </div>
      )}

      {/* Desktop Studio Chrome */}
      {!isMobile && (
        <>
          <TopToolbar
            activeCharacterId={activeCharacterId}
            onSelectCharacter={setActiveCharacterId}
            trackingMode={trackingMode}
            onChangeMode={handleChangeMode}
            renderOptions={renderOptions}
            onChangeRenderOptions={(patch) => setRenderOptions((p) => ({ ...p, ...patch }))}
            theme={theme}
            onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
            onSnapshot={handleSnapshot}
            faceDetected={telemetry.faceDetected}
            poseDetected={telemetry.poseDetected}
          />

          <TrackingDock
            activeActionId={activeActionId}
            onSelectAction={handleSelectAction}
            activeExpressionId={activeExpressionId}
            onSelectExpression={handleSelectExpression}
            activeVowelId={activeVowelId}
            onSelectVowel={handleSelectVowel}
            trackingConfig={trackingConfig}
            onChangeTrackingConfig={(patch) => setTrackingConfig((p) => ({ ...p, ...patch }))}
            telemetry={telemetry}
            cameraStarting={cameraStarting}
            onToggleCamera={handleToggleCamera}
            onCalibrate={() => {
              trackerRef.current.calibrateNeutral();
              showToast(t.toastCalibrated);
            }}
            onToggleAudioLipSync={() => void handleToggleAudioLipSync()}
            audioActive={audioActive}
            videoRef={videoRef}
            overlayCanvasRef={overlayCanvasRef}
          />

          <InspectorPanel
            params={uiParams}
            onChangeParam={handleChangeParam}
            onResetParams={handleResetParams}
            manifest={manifest}
            partStates={partStates}
            onChangePartState={handleChangePartState}
            physicsConfig={physicsConfig}
            onChangePhysics={(patch) => setPhysicsConfig((p) => ({ ...p, ...patch }))}
            onExportRigJson={handleExportRigJson}
          />

          {/* Bottom-Center Floating Stage Zoom Pill */}
          <div className="fixed bottom-3.5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 px-2.5 py-1.5 rounded-full hig-material">
            <button
              type="button"
              onClick={() =>
                setRenderOptions((p) => ({ ...p, zoom: Math.max(0.55, +(p.zoom - 0.15).toFixed(2)) }))
              }
              className="md3-interactive w-7 h-7 rounded-full flex items-center justify-center cursor-pointer hover:bg-black/5"
              title={t.zoomOut}
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="font-mono-num text-[11px] font-medium px-1 min-w-[44px] text-center">
              {Math.round(renderOptions.zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() =>
                setRenderOptions((p) => ({ ...p, zoom: Math.min(3.4, +(p.zoom + 0.15).toFixed(2)) }))
              }
              className="md3-interactive w-7 h-7 rounded-full flex items-center justify-center cursor-pointer hover:bg-black/5"
              title={t.zoomIn}
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <div className="w-px h-4 mx-0.5" style={{ background: 'var(--hig-separator)' }} />
            <button
              type="button"
              onClick={handleResetView}
              className="md3-interactive h-7 px-2.5 rounded-full text-[11px] font-medium flex items-center gap-1 cursor-pointer hover:bg-black/5"
              title={t.recenter}
            >
              <Maximize2 className="w-3 h-3" />
              <span>{t.recenter}</span>
            </button>
            <div className="w-px h-4 mx-0.5" style={{ background: 'var(--hig-separator)' }} />
            <span className="font-mono-num text-[10.5px] text-[var(--md-sys-color-on-surface-variant)] pr-1">
              {renderFps} FPS
            </span>
          </div>
        </>
      )}

      {/* Mobile Responsive Chrome */}
      {isMobile && (
        <MobileStudioChrome
          activeCharacterId={activeCharacterId}
          onSelectCharacter={setActiveCharacterId}
          activeSheet={mobileSheet}
          onChangeSheet={setMobileSheet}
          trackingMode={trackingMode}
          onChangeMode={handleChangeMode}
          renderOptions={renderOptions}
          onChangeRenderOptions={(patch) => setRenderOptions((p) => ({ ...p, ...patch }))}
          onResetView={handleResetView}
          theme={theme}
          onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
          onSnapshot={handleSnapshot}
          renderFps={renderFps}
          activeActionId={activeActionId}
          onSelectAction={handleSelectAction}
          activeExpressionId={activeExpressionId}
          onSelectExpression={handleSelectExpression}
          activeVowelId={activeVowelId}
          onSelectVowel={handleSelectVowel}
          trackingConfig={trackingConfig}
          onChangeTrackingConfig={(patch) => setTrackingConfig((p) => ({ ...p, ...patch }))}
          telemetry={telemetry}
          cameraStarting={cameraStarting}
          onToggleCamera={handleToggleCamera}
          onCalibrate={() => {
            trackerRef.current.calibrateNeutral();
            showToast(t.toastCalibrated);
          }}
          onToggleAudioLipSync={() => void handleToggleAudioLipSync()}
          audioActive={audioActive}
          videoRef={videoRef}
          overlayCanvasRef={overlayCanvasRef}
          params={uiParams}
          onChangeParam={handleChangeParam}
          onResetParams={handleResetParams}
          manifest={manifest}
          partStates={partStates}
          onChangePartState={handleChangePartState}
          physicsConfig={physicsConfig}
          onChangePhysics={(patch) => setPhysicsConfig((p) => ({ ...p, ...patch }))}
          onExportRigJson={handleExportRigJson}
        />
      )}

      {/* Ephemeral Toast Notification */}
      {toastMsg && (
        <div className="fixed top-[72px] left-1/2 -translate-x-1/2 z-50 px-3.5 py-1.5 rounded-full hig-material-elevated text-[12px] font-medium pointer-events-none">
          {toastMsg}
        </div>
      )}
    </main>
  );
}

export default App;
