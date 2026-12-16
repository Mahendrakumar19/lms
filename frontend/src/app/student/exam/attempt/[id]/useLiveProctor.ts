'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { liveExamSocketUrl, lmsApi } from '@/services/api';

type Event = { id: string; kind: 'tab_hidden' | 'camera_disabled' | 'camera_restored' };

export function useLiveProctor(id: string, active: boolean) {
  const [status, setStatus] = useState<'connecting' | 'connected' | 'reconnecting'>('connecting');
  const [cameraError, setCameraError] = useState('');
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const events = useRef<Event[]>([]);
  const mounted = useRef(false);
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
      if (document.hidden) record('tab_hidden');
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
      stream.current?.getTracks().forEach(track => track.stop());
      stream.current = null;
    };
  }, [active, id, key, record, store]);

  async function startCamera() {
    try {
      const next = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      if (!mounted.current) { next.getTracks().forEach(track => track.stop()); return; }
      stream.current?.getTracks().forEach(track => track.stop());
      stream.current = next;
      if (video.current) video.current.srcObject = next;
      next.getVideoTracks().forEach(track => track.addEventListener('ended', () => {
        record('camera_disabled');
        setCameraError('Camera disconnected. Reconnect it to restore your preview.');
      }, { once: true }));
      record('camera_restored');
      setCameraError('');
    } catch {
      record('camera_disabled');
      setCameraError('Camera access is unavailable. Check browser permissions.');
    }
  }

  return { status, cameraError, video, startCamera, pendingEvents };
}
