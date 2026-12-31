'use client';

import { useCallback, useEffect, useState } from 'react';
import { fetchWithAuth } from '@/services/api';

interface Message {
  id: string;
  userId: string;
  userName: string;
  userRole: string;
  content: string;
  createdAt: string;
}

export default function MentorshipChat({ courseId, courseTitle }: { courseId: string; courseTitle: string }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [user, setUser] = useState<any>(null);
  const endpoint = `/chats/${encodeURIComponent(courseId)}/messages`;

  const loadMessages = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await fetchWithAuth(endpoint, { signal });
      if (signal?.aborted) return;
      const rows: { id: string; user_id: string; full_name: string; role: string; message: string; created_at: string }[] = res.data;
      setMessages(rows.map(row => ({
        id: row.id, userId: row.user_id, userName: row.full_name, userRole: row.role,
        content: row.message, createdAt: row.created_at,
      })));
    } catch (failure) {
      if (!signal?.aborted) setError(failure instanceof Error ? failure.message : 'Could not load discussion.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [endpoint]);

  useEffect(() => {
    const controller = new AbortController();
    try { setUser(JSON.parse(localStorage.getItem('user') ?? 'null')); } catch { setUser(null); }
    setLoading(true);
    setError('');
    void loadMessages(controller.signal);
    return () => controller.abort();
  }, [loadMessages]);

  const sendMessage = async () => {
    const message = newMessage.trim();
    if (!message || !user || sending) return;

    setSending(true);
    setError('');
    try {
      await fetchWithAuth(endpoint, {
        method: 'POST',
        body: JSON.stringify({ message }),
      });
      setNewMessage(value => value.trim() === message ? '' : value);
      await loadMessages();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not send message.');
    } finally {
      setSending(false);
    }
  };

  if (loading) {
    return (
      <div className="h-96 flex items-center justify-center text-black/60">
        <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-blue-600"></div>
      </div>
    );
  }

  return (
    <div className="h-96 flex flex-col bg-white rounded-2xl border border-black/20 overflow-hidden">
      <div className="p-4 border-b border-black/20 flex items-center justify-between">
        <h3 className="font-bold text-black">💬 {courseTitle} - Discussion</h3>
        <span className="text-xs text-black/50">{messages.length} messages</span>
      </div>
      {error && <p className="border-b border-red-200 bg-red-50 px-4 py-2 text-sm text-red-700" role="alert">{error}</p>}

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.length === 0 ? (
          <div className="text-center text-black/50 py-12">
            <p className="text-sm">No messages yet. Start the discussion!</p>
          </div>
        ) : (
          messages.map((msg) => (
            <div key={msg.id} className={`flex gap-3 ${msg.userId === user?.id ? 'flex-row-reverse' : ''}`}>
              <div className="w-8 h-8 rounded-full bg-blue-600 flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
                {msg.userName.charAt(0).toUpperCase()}
              </div>
              <div className={`max-w-[70%] ${msg.userId === user?.id ? 'text-right' : ''}`}>
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-xs font-bold text-black">{msg.userName}</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-white text-black/60 capitalize">{msg.userRole}</span>
                  <span className="text-[10px] text-black/50">{new Date(msg.createdAt).toLocaleTimeString()}</span>
                </div>
                <div className={`inline-block p-3 rounded-2xl text-sm ${
                  msg.userId === user?.id
                    ? 'bg-blue-600 text-white rounded-tr-none'
                    : 'bg-white text-black rounded-tl-none'
                }`}>
                  {msg.content}
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      <div className="p-4 border-t border-black/20">
        <div className="flex gap-2">
          <input
            type="text"
            value={newMessage}
            onChange={(e) => setNewMessage(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && sendMessage()}
            placeholder="Type a message..."
            className="flex-1 bg-white border border-black/20 rounded-xl px-4 py-2 text-black text-sm focus:border-blue-500 focus:outline-none"
          />
          <button
            onClick={sendMessage}
            disabled={!newMessage.trim() || !user || sending}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Send
          </button>
        </div>
      </div>
    </div>
  );
}
