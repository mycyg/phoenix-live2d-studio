import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Focus, Maximize, Minus, Pause, Play, Plus } from 'lucide-react';
import { useI18n } from '../i18n/translations';
import { createGallery, poses, type Pose, type View } from './scene';
import './gallery.css';

export default function PhoenixStage() {
  const { locale, t } = useI18n();
  const zh = locale.startsWith('zh');
  const labels = zh
    ? { Poise: '凌空', Idle: '静立', Walk: '行走', Wave: '招手', Spread: '展翼' }
    : { Poise: 'Soar', Idle: 'Idle', Walk: 'Walk', Wave: 'Wave', Spread: 'Spread' };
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
        const player = createGallery(canvas.current!, reduced.current);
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
  const pauseLabel = paused ? (zh ? '继续' : 'Play') : (zh ? '暂停' : 'Pause');
  const closeLabel = zh ? '面部特写' : 'Portrait';
  return (
    <main className="phoenix-gallery">
      <header>
        <a href="#2d"><ArrowLeft size={17} aria-hidden="true" /> Live2D</a>
        <h1>{title}<span>3D</span></h1>
      </header>
      <div className="phoenix-view">
        <canvas ref={canvas} role="img" aria-label={title + ' · ' + labels[pose]} aria-describedby="view-gestures" />
        {status === 'loading' && (
          <label className="phoenix-message">{zh ? '正在载入白凰 3D…' : 'Loading Celestial Phoenix 3D…'}<progress /></label>
        )}
        {status === 'failed' && (
          <div className="phoenix-message" role="alert">
            {zh ? '模型载入失败，请检查网络和 WebGL 支持。' : 'Check your connection and WebGL support.'}
            <button onClick={() => { setStatus('loading'); setAttempt(a => a + 1); }}>
              {zh ? '重新载入' : 'Retry'}
            </button>
          </div>
        )}
      </div>
      <footer>
        <p id="view-gestures">{zh ? '拖动旋转 · 滚轮或双指缩放 · 右键或双指平移' :
          'Drag to orbit · Scroll or pinch to zoom · Right-drag or use two fingers to pan'}</p>
        <div className="phoenix-controls">
          <fieldset disabled={status !== 'ready'} aria-label={zh ? '动作' : 'Motion'}>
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
      </footer>
    </main>
  );
}
