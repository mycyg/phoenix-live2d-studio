import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Box, Maximize2, ZoomIn, ZoomOut, Feather } from 'lucide-react';
import {
  createDefaultParams,
  EXPRESSION_PRESETS,
  PARAM_DEFINITIONS,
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
import { MotionPlayer } from './engine/motion';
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

const POSE_CONNECTIONS: Array<[number, number]> = [
  [11, 12], [11, 23], [12, 24], [23, 24],
  [11, 13], [13, 15], [12, 14], [14, 16],
  [23, 25], [25, 27], [24, 26], [26, 28],
];

const FACE_OVAL_INDICES = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288,
  397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136,
  172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109, 10,
];

// A selected action owns the skeleton. Retain the user's manual pose
// for the next time they switch back to the sliders.
const bodyControls = PARAM_DEFINITIONS.filter(def => def.group === 'body' && def.id !== 'ParamBreath');

const speechEngine = getSpeechEngine();
const speechMouth: MouthShape = { open: 0, form: 0.12, funnel: 0, pucker: 0 };

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function clampPan(panX: number, panY: number, zoom: number): { panX: number; panY: number } {
  const maxX = Math.max(0.55, (zoom - 0.35) * 0.95);
  const maxY = Math.max(0.65, (zoom - 0.35) * 1.25);
  return {
    panX: clamp(panX, -maxX, maxX),
    panY: clamp(panY, -maxY, maxY),
  };
}

function getIsMobileViewport(): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerWidth < 1024;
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
  const motionRef = useRef(new MotionPlayer());
  const cursorTargetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const cursorSmoothRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const sheetAutoOffsetRef = useRef({ panY: 0, zoomAdd: 0 });

  // Unified Multi-Pointer Touch & Mouse Gesture Engine (1-finger drag + 2-finger pinch-zoom + double-tap!)
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const gestureStartRef = useRef<{
    mode: 'none' | 'drag' | 'pinch';
    cx: number;
    cy: number;
    dist: number;
    zoom: number;
    panX: number;
    panY: number;
    lastTapMs: number;
    moved: boolean;
  }>({
    mode: 'none',
    cx: 0,
    cy: 0,
    dist: 1,
    zoom: 1,
    panX: 0,
    panY: 0,
    lastTapMs: 0,
    moved: false,
  });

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

  const selectMode = useCallback((mode: TrackingMode) => {
    if (mode === 'webcam' && trackingModeRef.current !== mode) setActiveActionId('idle');
    trackingModeRef.current = mode;
    setTrackingMode(mode);
    setTrackingConfig((prev) => ({ ...prev, mode }));
  }, []);

  const startCamera = useCallback(async () => {
    if (trackerRef.current.isRunning()) {
      selectMode('webcam');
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
        selectMode('webcam');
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
  }, [showToast, t, selectMode]);

  useEffect(() => {
    if (videoRef.current && trackerRef.current.isRunning()) {
      void trackerRef.current.attachVideo(videoRef.current);
    }
  }, [isMobile, mobileSheet]);

  const handleToggleCamera = useCallback(() => {
    if (trackerRef.current.isRunning()) {
      stopCamera();
      selectMode('cursor');
      showToast(t.toastTrackingOff);
    } else {
      void startCamera();
    }
  }, [startCamera, stopCamera, showToast, t, selectMode]);

  const handleChangeMode = useCallback(
    (mode: TrackingMode) => {
      selectMode(mode);
      if (mode === 'webcam' && !trackerRef.current.isRunning()) {
        void startCamera();
      } else if (mode !== 'webcam' && trackerRef.current.isRunning()) {
        stopCamera();
      }
    },
    [startCamera, stopCamera, selectMode]
  );

  const handleSelectAction = useCallback((id: ActionMotionId) => {
    setActiveActionId(id);
    if (trackingModeRef.current === 'manual') selectMode('cursor');
  }, [selectMode]);

  const handleSelectExpression = useCallback((id: string) => {
    const preset = EXPRESSION_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    setActiveExpressionId(id);
    setActiveVowelId(null);
    targetExprRef.current = { ...preset.params };
  }, []);

  const handleSelectVowel = useCallback((vowel: VowelPreset) => {
    setActiveVowelId(vowel.id);
    targetExprRef.current = { ...(targetExprRef.current ?? {}), ...vowel.params };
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
    link.download = 'phoenix-82part-rig.json';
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

  // Compose tracking, action and speech before stepping the secondary motion.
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

      const actionId = activeActionRef.current;
      let trackedParams: Partial<ParamValues> | undefined;
      if (mode !== 'manual' && actionId !== 'idle') {
        for (const { id, defaultValue } of bodyControls) base[id] = defaultValue;
      }
      if (mode === 'cursor') {
        cursorSmoothRef.current.x = lerp(cursorSmoothRef.current.x, cursorTargetRef.current.x, Math.min(1, dt * 9));
        cursorSmoothRef.current.y = lerp(cursorSmoothRef.current.y, cursorTargetRef.current.y, Math.min(1, dt * 9));
        const cx = cursorSmoothRef.current.x;
        const cy = cursorSmoothRef.current.y;
        base.ParamAngleX += cx * 22;
        base.ParamAngleY += -cy * 16;
        base.ParamAngleZ += cx * -7;
        base.ParamEyeBallX = cx * 0.92;
        base.ParamEyeBallY = -cy * 0.78;
        base.ParamBodyAngleX += cx * 8;
        base.ParamBodyAngleY += -cy * 4;
        base.ParamBodyAngleZ += cx * -4.5;
      } else if (mode === 'demo') {
        const tSec = now * 0.001;
        base.ParamAngleX += Math.sin(tSec * 0.85) * 18;
        base.ParamAngleY += Math.sin(tSec * 1.15 + 0.5) * 11;
        base.ParamAngleZ += Math.sin(tSec * 0.62) * 8;
        base.ParamEyeBallX = Math.sin(tSec * 1.35) * 0.72;
        base.ParamEyeBallY = Math.cos(tSec * 0.95) * 0.42;
        base.ParamBodyAngleX += Math.sin(tSec * 0.85 - 0.3) * 8;
        base.ParamBodyAngleZ += Math.sin(tSec * 0.62 - 0.25) * 5;
      } else if (mode === 'webcam') {
        if (mockTrackingRef.current?.enabled) {
          const mock = mockTrackingRef.current;
          trackedParams = mock.params;
          allowAutoBlink = false;
          drawHolisticOverlay(mock.faceLandmarks, mock.poseLandmarks, trackingConfigRef.current.privacyMode);
          if (now - uiSyncMark > 120) setTelemetry(mock.telemetry);
        } else if (trackerRef.current.isRunning()) {
          const { params: tracked, telemetry: tel } = trackerRef.current.step(trackingConfigRef.current);
          if (tracked) {
            trackedParams = tracked;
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

      motionRef.current.apply(dt, actionId, mode, base, now * 0.001, trackedParams);

      if (audioActiveRef.current) {
        const vol = audioRef.current.getMouthOpen();
        if (vol > 0.04) base.ParamMouthOpenY = Math.max(base.ParamMouthOpenY, vol);
      }
      if (speechEngine.sampleMouth(speechMouth, dt)) {
        base.ParamMouthOpenY = Math.max(base.ParamMouthOpenY, speechMouth.open);
        base.ParamMouthForm = speechMouth.form;
        base.ParamMouthFunnel = speechMouth.funnel;
        base.ParamMouthPucker = speechMouth.pucker;
      }

      const finalParams = physicsRef.current.update(dt, base, physicsConfigRef.current, allowAutoBlink);
      liveParamsRef.current = finalParams;

      const wantPanY = isMobileRef.current && mobileSheetRef.current ? 0.32 : 0;
      const wantZoomAdd = isMobileRef.current && mobileSheetRef.current ? 0.14 : 0;
      sheetAutoOffsetRef.current.panY = lerp(sheetAutoOffsetRef.current.panY, wantPanY, Math.min(1, dt * 10));
      sheetAutoOffsetRef.current.zoomAdd = lerp(sheetAutoOffsetRef.current.zoomAdd, wantZoomAdd, Math.min(1, dt * 10));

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

  // === ROCK-SOLID UNIFIED MULTI-TOUCH PINCH-ZOOM + 1-FINGER MOBILE DRAG + CURSOR-FOCAL WHEEL ZOOM ===
  const snapshotGesture = useCallback(() => {
    const pts = Array.from(pointersRef.current.values());
    const ro = renderOptionsRef.current;
    if (pts.length === 1) {
      gestureStartRef.current = {
        ...gestureStartRef.current,
        mode: 'drag',
        cx: pts[0].x,
        cy: pts[0].y,
        dist: 1,
        zoom: ro.zoom,
        panX: ro.panX,
        panY: ro.panY,
      };
    } else if (pts.length >= 2) {
      const cx = (pts[0].x + pts[1].x) * 0.5;
      const cy = (pts[0].y + pts[1].y) * 0.5;
      const dist = Math.max(12, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      gestureStartRef.current = {
        ...gestureStartRef.current,
        mode: 'pinch',
        cx,
        cy,
        dist,
        zoom: ro.zoom,
        panX: ro.panX,
        panY: ro.panY,
        moved: true,
      };
    } else {
      gestureStartRef.current.mode = 'none';
    }
  }, []);

  const handleStagePointerDown = useCallback(
    (e: React.PointerEvent) => {
      if ((e.target as HTMLElement).closest('button, input, aside, header, nav, section')) return;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointersRef.current.size === 1) {
        gestureStartRef.current.moved = false;
      }
      snapshotGesture();
    },
    [snapshotGesture]
  );

  const handleStagePointerMove = useCallback((e: React.PointerEvent) => {
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();

    // Update gaze cursor only when mouse hovering (not while actively dragging on touch!)
    if (e.pointerType === 'mouse' && pointersRef.current.size === 0) {
      cursorTargetRef.current = {
        x: ((e.clientX - rect.left) / rect.width) * 2 - 1,
        y: ((e.clientY - rect.top) / rect.height) * 2 - 1,
      };
    }

    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    const gs = gestureStartRef.current;
    const pts = Array.from(pointersRef.current.values());

    if (gs.mode === 'drag' && pts.length === 1) {
      const dxPx = pts[0].x - gs.cx;
      const dyPx = pts[0].y - gs.cy;
      if (Math.hypot(dxPx, dyPx) > 4) gs.moved = true;
      // Exact 1:1 NDC mapping: full viewport width = 2.0 NDC, full viewport height = 2.0 NDC!
      const nx = gs.panX + (dxPx / rect.width) * 2;
      const ny = gs.panY - (dyPx / rect.height) * 2;
      const clamped = clampPan(nx, ny, gs.zoom);
      setRenderOptions((p) => ({ ...p, panX: clamped.panX, panY: clamped.panY }));
    } else if (gs.mode === 'pinch' && pts.length >= 2) {
      const cx = (pts[0].x + pts[1].x) * 0.5;
      const cy = (pts[0].y + pts[1].y) * 0.5;
      const dist = Math.max(12, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const ratio = dist / gs.dist;
      const nextZoom = clamp(+(gs.zoom * ratio).toFixed(3), 0.55, 4.0);
      const actualRatio = nextZoom / gs.zoom;

      // Zoom cleanly around the pinch midpoint AND allow simultaneous 2-finger pan!
      const startNdcX = ((gs.cx - rect.left) / rect.width) * 2 - 1;
      const startNdcY = -(((gs.cy - rect.top) / rect.height) * 2 - 1);
      const curNdcX = ((cx - rect.left) / rect.width) * 2 - 1;
      const curNdcY = -(((cy - rect.top) / rect.height) * 2 - 1);

      const nextPanX = curNdcX + (gs.panX - startNdcX) * actualRatio;
      const nextPanY = curNdcY + (gs.panY - startNdcY) * actualRatio;
      const clamped = clampPan(nextPanX, nextPanY, nextZoom);
      setRenderOptions((p) => ({
        ...p,
        zoom: nextZoom,
        panX: clamped.panX,
        panY: clamped.panY,
      }));
    }
  }, []);

  const handleStagePointerUp = useCallback(
    (e: React.PointerEvent) => {
      if (!pointersRef.current.has(e.pointerId)) return;
      const wasSingleTap = pointersRef.current.size === 1 && !gestureStartRef.current.moved;
      pointersRef.current.delete(e.pointerId);

      // Double-tap on mobile/desktop canvas toggles between full-body fit & 2.2x HD face/wing close-up!
      if (wasSingleTap) {
        const nowMs = performance.now();
        if (nowMs - gestureStartRef.current.lastTapMs < 310) {
          gestureStartRef.current.lastTapMs = 0;
          setRenderOptions((p) => {
            if (p.zoom > 1.5) {
              return { ...p, zoom: isMobileRef.current ? 1.02 : 0.94, panX: 0, panY: isMobileRef.current ? 0 : -0.02 };
            }
            return { ...p, zoom: 2.2, panX: 0, panY: -1.15 };
          });
        } else {
          gestureStartRef.current.lastTapMs = nowMs;
        }
      }

      snapshotGesture();
    },
    [snapshotGesture]
  );

  // Focal-point mouse wheel zoom (zooms smoothly toward cursor position, clamped gracefully!)
  const handleStageWheel = useCallback((e: React.WheelEvent) => {
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const curNdcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const curNdcY = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;

    setRenderOptions((p) => {
      const nextZoom = clamp(+(p.zoom * factor).toFixed(3), 0.55, 4.0);
      const r = nextZoom / p.zoom;
      const rawPanX = curNdcX + (p.panX - curNdcX) * r;
      const rawPanY = curNdcY + (p.panY - curNdcY) * r;
      const clamped = clampPan(rawPanX, rawPanY, nextZoom);
      return { ...p, zoom: nextZoom, panX: clamped.panX, panY: clamped.panY };
    });
  }, []);

  // Deterministic QA & Automation Hook
  useEffect(() => {
    (window as unknown as Record<string, unknown>).__LIVE2D_STUDIO__ = {
      setMode: selectMode,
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
        selectMode('webcam');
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
        renderOptions: renderOptionsRef.current,
        params: liveParamsRef.current,
      }),
    };
  }, [handleSelectAction, handleSelectExpression, manifest, selectMode]);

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
      className={`relative w-full h-full overflow-hidden touch-none ${bgClass}`}
      onPointerMove={handleStagePointerMove}
      onPointerDown={handleStagePointerDown}
      onPointerUp={handleStagePointerUp}
      onPointerCancel={handleStagePointerUp}
      onWheel={handleStageWheel}
    >
      <canvas ref={canvasRef} className="block w-full h-full touch-none cursor-grab active:cursor-grabbing" />

      {(!isMobile || !mobileSheet) && (
        <a
          href="#3d"
          onPointerDown={(event) => event.stopPropagation()}
          className="phoenix-entry hig-material-elevated"
        >
          <Box size={16} aria-hidden="true" /> 3D
        </a>
      )}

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

          <div className="fixed bottom-3.5 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 px-2.5 py-1.5 rounded-full hig-material">
            <button
              type="button"
              onClick={() =>
                setRenderOptions((p) => {
                  const z = clamp(+(p.zoom - 0.18).toFixed(2), 0.55, 4.0);
                  return { ...p, zoom: z, ...clampPan(p.panX, p.panY, z) };
                })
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
                setRenderOptions((p) => {
                  const z = clamp(+(p.zoom + 0.18).toFixed(2), 0.55, 4.0);
                  return { ...p, zoom: z, ...clampPan(p.panX, p.panY, z) };
                })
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

      {toastMsg && (
        <div className="fixed top-[72px] left-1/2 -translate-x-1/2 z-50 px-3.5 py-1.5 rounded-full hig-material-elevated text-[12px] font-medium pointer-events-none">
          {toastMsg}
        </div>
      )}
    </main>
  );
}

export default App;
