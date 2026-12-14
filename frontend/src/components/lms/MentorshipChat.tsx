'use client';

import { useState, useEffect } from 'react';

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
  const [user, setUser] = useState<any>(null);

  useEffect(() => {
    // Get user from localStorage
    const storedUser = localStorage.getItem('user');
    if (storedUser) {
      setUser(JSON.parse(storedUser));
    }
    loadMessages();
  }, [courseId]);

  const loadMessages = async () => {
    try {
      const token = localStorage.getItem('token');
      const res = await fetch(`http://localhost:5000/api/chat/messages/${courseId}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      }).then(r => r.json());

      if (res.success && Array.isArray(res.data)) {
        setMessages(res.data);
      }
    } catch (e) {
      console.error('Failed to load messages', e);
    } finally {
      setLoading(false);
    }
  };

  const sendMessage = async () => {
    if (!newMessage.trim() || !user) return;

    try {
      const token = localStorage.getItem('token');
      await fetch(`http://localhost:5000/api/chat/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ courseId, content: newMessage.trim() })
      });
      setNewMessage('');
      loadMessages();
    } catch (e) {
      console.error('Failed to send message', e);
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
            disabled={!newMessage.trim()}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Send
          </button>
        </div>
      </div>
    </div>
  );
}