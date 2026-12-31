'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { liveExamSocketUrl, lmsApi } from '@/services/api';
import { examCameraError, openExamCamera } from '@/lib/examCamera';

type Event = { id: string; kind: 'tab_hidden' | 'camera_disabled' | 'camera_restored' };

export function useLiveProctor(id: string, active: boolean, requiresCamera: boolean) {
  const [status, setStatus] = useState<'connecting' | 'connected' | 'reconnecting'>('connecting');
  const [cameraStatus, setCameraStatus] = useState<'idle' | 'checking' | 'live' | 'off'>('idle');
  const [cameraError, setCameraError] = useState('');
  const [tabLeaves, setTabLeaves] = useState(0);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const events = useRef<Event[]>([]);
  const mounted = useRef(false);
  const cameraRequest = useRef<AbortController | null>(null);
  const key = `exam-presence:${id}`;

  const store = useCallback(() => {
    try { sessionStorage.setItem(key, JSON.stringify(events.current)); } catch { /* in-memory queue remains available */ }
  }, [key]);

  const record = useCallback((kind: Event['kind']) => {
    events.current.push({ id: crypto.randomUUID(), kind });
    store();
  }, [store]);
  const pendingEvents = useCallback(() => events.current.slice(0, 50), []);

  useEffect(() => {
    if (!active) return;
    mounted.current = true;
    try { events.current = JSON.parse(sessionStorage.getItem(key) ?? '[]'); } catch { events.current = []; }
    let timer: ReturnType<typeof setTimeout> | undefined;
    let reconnect: ReturnType<typeof setTimeout> | undefined;
    let pending = false;
    let stopped = false;

    const socket = io(liveExamSocketUrl(), {
      transports: ['websocket'], reconnection: true, reconnectionDelay: 1000, reconnectionDelayMax: 10000,
      auth: callback => callback({ token: localStorage.getItem('token'), attemptId: id }),
    });

    async function heartbeat() {
      if (stopped || pending) return;
      if (timer) clearTimeout(timer);
      pending = true;
      const batch = events.current.slice(0, 50);
      try {
        const reply = socket.connected
          ? await socket.timeout(5000).emitWithAck('presence', batch)
          : await lmsApi.syncLiveProctor(id, batch);
        if (!stopped && reply.success) {
          const accepted = new Set<string>(reply.data.acknowledged);
          events.current = events.current.filter(event => !accepted.has(event.id));
          store();
          setStatus(socket.connected ? 'connected' : 'reconnecting');
        }
      } catch { if (!stopped) setStatus('reconnecting'); }
      finally {
        pending = false;
        if (!stopped) timer = setTimeout(heartbeat, (socket.connected ? 20000 : 3000) + Math.random() * 6000);
      }
    }

    const recover = () => {
      setStatus('reconnecting');
      if (!socket.active && !reconnect) reconnect = setTimeout(() => { reconnect = undefined; socket.connect(); }, 3000 + Math.random() * 6000);
      void heartbeat();
    };
    const visibility = () => {
      if (document.hidden) {
        record('tab_hidden');
        setTabLeaves(count => count + 1);
      } else if (events.current.length) {
        void heartbeat();
      }
    };
    socket.on('connect', () => { setStatus('connected'); void heartbeat(); });
    socket.on('disconnect', recover);
    socket.on('connect_error', recover);
    window.addEventListener('online', heartbeat);
    document.addEventListener('visibilitychange', visibility);
    timer = setTimeout(heartbeat, 3000 + Math.random() * 4000);
    return () => {
      stopped = true;
      mounted.current = false;
      clearTimeout(timer);
      clearTimeout(reconnect);
      socket.removeAllListeners();
      socket.disconnect();
      window.removeEventListener('online', heartbeat);
      document.removeEventListener('visibilitychange', visibility);
      cameraRequest.current?.abort();
      cameraRequest.current = null;
      const previous = stream.current;
      stream.current = null;
      previous?.getTracks().forEach(track => track.stop());
      if (video.current) video.current.srcObject = null;
    };
  }, [active, id, key, record, store]);

  const startCamera = useCallback(async () => {
    if (!mounted.current || cameraRequest.current) return;
    const request = new AbortController();
    cameraRequest.current = request;
    setCameraStatus('checking');
    setCameraError('');
    try {
      const next = await openExamCamera();
      if (request.signal.aborted) { next.getTracks().forEach(track => track.stop()); return; }
      const previous = stream.current;
      stream.current = next;
      previous?.getTracks().forEach(track => track.stop());
      if (video.current) video.current.srcObject = next;
      const tracks = next.getVideoTracks();
      let wasLive: boolean | undefined;
      const refreshCamera = () => {
        if (stream.current !== next) return;
        const live = tracks.some(track => track.readyState === 'live' && track.enabled && !track.muted);
        if (live === wasLive) return;
        wasLive = live;
        record(live ? 'camera_restored' : 'camera_disabled');
        setCameraStatus(live ? 'live' : 'off');
        setCameraError(live ? '' : 'Camera feed interrupted. Reconnect your camera to continue editing.');
      };
      for (const track of tracks) {
        track.addEventListener('ended', refreshCamera);
        track.addEventListener('mute', refreshCamera);
        track.addEventListener('unmute', refreshCamera);
      }
      refreshCamera();
    } catch (error) {
      if (request.signal.aborted) return;
      const previous = stream.current;
      stream.current = null;
      previous?.getTracks().forEach(track => track.stop());
      if (video.current) video.current.srcObject = null;
      record('camera_disabled');
      setCameraStatus('off');
      setCameraError(examCameraError(error));
    } finally {
      if (cameraRequest.current === request) cameraRequest.current = null;
    }
  }, [record]);

  useEffect(() => {
    if (active && requiresCamera) void startCamera();
  }, [active, requiresCamera, startCamera]);

  return { status, cameraStatus, cameraError, tabLeaves, video, startCamera, pendingEvents };
}
