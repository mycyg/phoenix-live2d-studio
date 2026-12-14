import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Focus, Maximize, Minus, Pause, Play, Plus } from 'lucide-react';
import { useI18n } from '../i18n/translations';
import { createGallery, lighting, phoenixAssetVersion, poses, type Lighting, type Pose, type TraceStatus, type View } from './scene';
import './gallery.css';

export default function PhoenixStage() {
  const { locale, t } = useI18n();
  const zh = locale.startsWith('zh');
  const labels = zh
    ? { Poise: '凌空', Idle: '静立', Walk: '行走', Wave: '招手', Spread: '展翼' }
    : { Poise: 'Soar', Idle: 'Idle', Walk: 'Walk', Wave: 'Wave', Spread: 'Spread' };
  const lights = zh
    ? { natural: '自然光', warm: '暖顶光', moon: '冷月', studio: '棚拍' }
    : { natural: 'Daylight', warm: 'Warm top', moon: 'Moon', studio: 'Studio' };
  const [light, setLight] = useState<Lighting>('natural');
  const [still, setStill] = useState<Lighting | null>(null);
  const [missingFrame, setMissingFrame] = useState(false);
  const [shadows, setShadows] = useState(true);
  const [trace, setTrace] = useState<TraceStatus>('off');
  const tracing = typeof trace === 'object';
  const reduced = useRef(matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [pose, setPose] = useState<Pose>('Poise');
  const [paused, setPaused] = useState(reduced.current);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading');
  const [attempt, setAttempt] = useState(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const gallery = useRef<ReturnType<typeof createGallery> | null>(null);
  const title = zh ? '白凰' : 'Celestial Phoenix';
  useEffect(() => {
    const previous = document.title;
    document.title = title + ' · 3D';
    return () => { document.title = previous; };
  }, [title]);

  useEffect(() => {
    let mounted = true;
    async function start() {
      try {
        const player = createGallery(canvas.current!, reduced.current, setTrace);
        gallery.current = player;
        await player.load();
        if (mounted) setStatus('ready');
      } catch (error) {
        if (!mounted) return;
        console.error(error);
        setStatus('failed');
      }
    }
    void start();
    return () => {
      mounted = false;
      gallery.current?.dispose();
      gallery.current = null;
    };
  }, [attempt]);

  function select(next: Pose) {
    gallery.current?.play(next);
    gallery.current?.pause(false);
    setPaused(false);
    setPose(next);
  }
  function changeView(view: View) {
    gallery.current?.view(view);
  }
  function selectLight(name: Lighting) {
    if (still) {
      setMissingFrame(false);
      setStill(name);
    } else {
      gallery.current?.illuminate(name);
      setLight(name);
    }
  }
  function changeMode(mode: 'live' | 'trace' | 'still') {
    const player = gallery.current;
    if (mode === 'trace') void player?.startTrace();
    else player?.stopTrace();
    player?.pause(mode === 'still' || paused);
    setMissingFrame(false);
    setStill(mode === 'still' ? still ?? (light === 'natural' ? 'studio' : light) : null);
  }
  const pauseLabel = paused ? (zh ? '继续' : 'Play') : (zh ? '暂停' : 'Pause');
  const closeLabel = zh ? '面部特写' : 'Portrait';
  const traceMessage = trace === 'unsupported'
    ? (zh ? 'WebGPU 和 WebGL 光追均不可用，已保留实时渲染。' : 'WebGPU and WebGL path tracing unavailable. Using real-time rendering.')
    : trace === 'failed' ? (zh ? '光追加载或渲染失败，已切回实时渲染。' : 'Path tracing failed. Switched to real-time rendering.')
    : '';
  return (
    <main className="phoenix-gallery" data-light={still ?? light}>
      <header>
        <a href="#2d"><ArrowLeft size={17} aria-hidden="true" /> Live2D</a>
        <h1>{title}<span>3D</span></h1>
        <div className="phoenix-controls phoenix-lights">
          <fieldset disabled={!still && status !== 'ready'}>
            <legend className="sr-only">{zh ? '灯光' : 'Lighting'}</legend>
            {(Object.keys(lighting) as Lighting[]).map(name => still && name === 'natural' ? null : (
              <button key={name} aria-pressed={(still ?? light) === name} onClick={() => selectLight(name)}>
                <span aria-hidden="true" className={`light-swatch ${name}`} />{lights[name]}
              </button>
            ))}
            {!still && <button aria-pressed={shadows} className="phoenix-shadow"
              onClick={() => { gallery.current?.shadows(!shadows); setShadows(!shadows); }}>
              {zh ? '阴影' : 'Shadows'}
            </button>}
          </fieldset>
          <fieldset>
            <legend className="sr-only">{zh ? '渲染' : 'Rendering'}</legend>
            <button aria-pressed={!tracing && !still} onClick={() => changeMode('live')}>
              {zh ? '实时' : 'Real-time'}
            </button>
            <button disabled={status !== 'ready'} aria-pressed={tracing} aria-describedby="trace-state"
              onClick={() => changeMode('trace')}>
              {zh ? '光追' : 'Path trace'}
            </button>
            <button aria-pressed={!!still} onClick={() => changeMode('still')}>
              {zh ? 'Cycles 静帧' : 'Cycles stills'}
            </button>
          </fieldset>
        </div>
      </header>
      <div className="phoenix-view">
        <canvas ref={canvas} role="img" aria-label={title + ' · ' + labels[pose]} aria-describedby="view-gestures"
          style={{ visibility: still ? 'hidden' : 'visible' }} />
        {still && (missingFrame
          ? <p className="phoenix-message" role="alert">{zh ? '静帧加载失败，请重新选择灯光。' : 'Image unavailable. Select a light to retry.'}</p>
          : <img key={still} src={`./phoenix/lighting/cycles-${still}.webp?v=${phoenixAssetVersion}`} alt={title + ' · ' + lights[still]}
              onError={() => setMissingFrame(true)} />)}
        {!still && status === 'loading' && (
          <label className="phoenix-message" htmlFor="phoenix-loading">
            {zh ? '正在载入白凰 3D…' : 'Loading Celestial Phoenix 3D…'}<progress id="phoenix-loading" />
          </label>
        )}
        {!still && status === 'failed' && (
          <div className="phoenix-message" role="alert">
            {zh ? '无法载入 3D，请检查网络和 WebGL 支持，或选择 Cycles 静帧。' : 'Check your connection and WebGL support, or view Cycles stills.'}
            <button onClick={() => { setStatus('loading'); setAttempt(a => a + 1); }}>
              {zh ? '重新载入' : 'Retry'}
            </button>
          </div>
        )}
      </div>
      {still ? (
        <footer><p>{zh ? 'Blender Cycles 离线渲染 · 凌空' : 'Rendered offline in Blender Cycles · Soar'}</p></footer>
      ) : <footer>
        <div id="trace-state" aria-live={tracing ? 'off' : 'polite'}>
          {tracing ? <>
            <span>{trace.backend === 'WebGPU' ? 'WebGPU' : (zh ? 'WebGPU 不可用，已切换至 WebGL' : 'WebGPU unavailable · Using WebGL')} · {zh ? '路径追踪' : 'Path tracing'}</span>
            <span className="phoenix-samples">{trace.samples === null ? (zh ? '正在准备…' : 'Preparing…')
              : trace.samples === 0 ? (zh ? '定格预览，正在采样' : 'Frozen preview')
              : zh ? `每像素 ${trace.samples} 次采样` : `${trace.samples} spp`}</span>
            <span>{zh ? '选择「实时」恢复动作控制' : 'Select Real-time to restore motion controls'}</span>
          </> : traceMessage}
        </div>
        <p id="view-gestures">{zh ? '拖动旋转 · 滚轮或双指缩放 · 右键或双指平移' :
          'Drag to orbit · Scroll or pinch to zoom · Right-drag or use two fingers to pan'}</p>
        <div className="phoenix-controls">
          <fieldset disabled={status !== 'ready' || tracing} aria-label={zh ? '动作' : 'Motion'}>
            {poses.map(name => (
              <button key={name} aria-pressed={pose === name} onClick={() => select(name)}>{labels[name]}</button>
            ))}
            <button aria-label={pauseLabel} title={pauseLabel}
              onClick={() => { gallery.current?.pause(!paused); setPaused(!paused); }}>
              {paused ? <Play size={16} aria-hidden="true" /> : <Pause size={16} aria-hidden="true" />}
            </button>
          </fieldset>
          <fieldset disabled={status !== 'ready'} aria-label={zh ? '视角' : 'View'}>
            <button onClick={() => changeView('front')}>{zh ? '正面' : 'Front'}</button>
            <button onClick={() => changeView('side')}>{zh ? '侧面' : 'Side'}</button>
            <button onClick={() => changeView('back')}>{zh ? '背面' : 'Back'}</button>
            <button aria-label={closeLabel} title={closeLabel} onClick={() => changeView('face')}>
              <Focus aria-hidden="true" size={17} />
            </button>
            <button aria-label={t.zoomOut} title={t.zoomOut} onClick={() => gallery.current?.magnify(.8)}>
              <Minus aria-hidden="true" size={17} />
            </button>
            <button aria-label={t.zoomIn} title={t.zoomIn} onClick={() => gallery.current?.magnify(1.25)}>
              <Plus aria-hidden="true" size={17} />
            </button>
            <button aria-label={t.recenter} title={t.recenter} onClick={() => changeView('reset')}>
              <Maximize aria-hidden="true" size={16} />
            </button>
          </fieldset>
        </div>
      </footer>}
    </main>
  );
}
