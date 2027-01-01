const phases = ['start', 'save', 'submit'];
const liveOperation = /^\/api\/exams\/live\/[0-9a-f-]{36}\/(answers|submit)$/i;

function createArrivalAudit({ course, schedule, tokens }) {
  const startPath = `/api/exams/modules/${encodeURIComponent(course)}/sessions/${encodeURIComponent(schedule)}/conduct`;
  const candidates = new Map(tokens.map((token, index) => [token, index]));
  let barriers;
  const windows = Object.fromEntries(phases.map(phase => [phase, {
    seen: new Uint8Array(tokens.length), distinctArrivals: 0, early: 0, withinFirstSecond: 0, late: 0, duplicateRequests: 0,
  }]));

  return {
    configure(plan, now = Date.now()) {
      if (barriers) throw new Error('This fixture already has an arrival plan.');
      if (!plan || phases.some(phase => !Number.isSafeInteger(plan[phase])) ||
          plan.start <= now || plan.save - plan.start < 10000 || plan.submit - plan.save < 10000) {
        throw new Error('Use future epoch-millisecond barriers at least ten seconds apart.');
      }
      barriers = Object.fromEntries(phases.map(phase => [phase, plan[phase]]));
    },

    record(method, path, authorization, at) {
      if (!barriers || typeof authorization !== 'string' || !authorization.startsWith('Bearer ')) return;
      const start = method === 'POST' && path === startPath;
      const route = start ? null : liveOperation.exec(path)?.[1];
      const phase = start ? 'start'
        : method === 'PUT' && route === 'answers' ? 'save'
          : method === 'POST' && route === 'submit' ? 'submit' : null;
      if (!phase) return;
      const index = candidates.get(authorization.slice(7));
      if (index === undefined) return;
      const window = windows[phase];
      if (window.seen[index]) {
        window.duplicateRequests++;
        return;
      }
      window.seen[index] = 1;
      window.distinctArrivals++;
      if (at < barriers[phase]) window.early++;
      else if (at < barriers[phase] + 1000) window.withinFirstSecond++;
      else window.late++;
    },

    snapshot(now = Date.now()) {
      if (!barriers) return { status: 'unconfigured', expected: candidates.size };
      const finished = now >= barriers.submit + 1000;
      const results = Object.fromEntries(phases.map(phase => {
        const { seen, ...counts } = windows[phase];
        return [phase, { barrier: barriers[phase], missing: candidates.size - counts.distinctArrivals, ...counts }];
      }));
      return {
        status: finished ? 'complete' : 'collecting',
        expected: candidates.size,
        passedIngressWindow: finished && phases.every(phase => results[phase].withinFirstSecond === candidates.size),
        phases: results,
      };
    },
  };
}

module.exports = { createArrivalAudit };
