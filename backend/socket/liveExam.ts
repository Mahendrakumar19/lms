import type { Server } from 'socket.io';
import { z } from 'zod';
import { resolveTokenUser } from '../middleware/auth';
import { proctorEvents } from '../routes/liveExam';
import { recordLivePresence } from '../services/liveExam';

export function attachLiveExamSocket(io: Server) {
  const namespace = io.of('/live-exam');
  namespace.use(async (socket, next) => {
    try {
      const input = z.object({ token: z.string().min(1), attemptId: z.uuid() }).parse(socket.handshake.auth);
      const user = await resolveTokenUser(input.token);
      if (user.role !== 'student' || !user.organizationId) throw new Error('Student required');
      const candidate = { userId: user.userId, organizationId: user.organizationId };
      await recordLivePresence(input.attemptId, candidate, []);
      socket.data.liveExam = { candidate, attemptId: input.attemptId };
      next();
    } catch {
      next(new Error('Live exam connection unavailable'));
    }
  });
  namespace.on('connection', socket => {
    let pending = false;
    let lastRequest = 0;
    socket.on('presence', async (payload, ack) => {
      if (typeof ack !== 'function') return;
      const events = proctorEvents.safeParse(payload);
      if (!events.success || pending || Date.now() - lastRequest < 1000) {
        ack({ success: false });
        return;
      }
      pending = true;
      lastRequest = Date.now();
      try {
        const { candidate, attemptId } = socket.data.liveExam;
        ack({ success: true, data: await recordLivePresence(attemptId, candidate, events.data) });
      } catch {
        ack({ success: false });
      } finally { pending = false; }
    });
  });
}
