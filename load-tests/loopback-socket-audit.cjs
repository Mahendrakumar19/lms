const { execFile } = require('node:child_process');
const { setTimeout: sleep } = require('node:timers/promises');

// Linux ss reads kernel socket queues. Keep the sample confined to stage ports.
async function sampleLoopbackQueues(barrier, dueMs, ports, signal) {
  await sleep(Math.max(0, barrier + dueMs - Date.now()), undefined, { signal });
  const began = Date.now();
  const stagePorts = new Set(ports.map(String));
  const portFilter = ports.flatMap(port => [`sport = :${port}`, `dport = :${port}`]).join(' or ');
  const filter = `src 127.0.0.1 and dst 127.0.0.1 and ( ${portFilter} )`;
  const stdout = await new Promise((resolve, reject) => {
    execFile('ss', ['-Htn', 'state', 'established', filter], { timeout: 3000, maxBuffer: 2 ** 20 }, (error, output) => {
      if (error) reject(error);
      else resolve(output);
    });
  });
  const snapshot = {
    dueMs, beganMs: began - barrier, finishedMs: Date.now() - barrier,
    receiverSockets: 0, receiversWithQueuedBytes: 0, receiverQueuedBytes: 0,
    senderSockets: 0, sendersWithQueuedBytes: 0, senderQueuedBytes: 0,
  };
  for (const line of stdout.split('\n')) {
    const [receiveQueue, sendQueue, local, peer] = line.trim().split(/\s+/).slice(-4);
    if (!/^\d+$/.test(receiveQueue) || !/^\d+$/.test(sendQueue) || !local || !peer) continue;
    if (stagePorts.has(local.split(':').at(-1))) {
      const bytes = Number(receiveQueue);
      snapshot.receiverSockets++;
      if (bytes > 0) snapshot.receiversWithQueuedBytes++;
      snapshot.receiverQueuedBytes += bytes;
    } else if (stagePorts.has(peer.split(':').at(-1))) {
      const bytes = Number(sendQueue);
      snapshot.senderSockets++;
      if (bytes > 0) snapshot.sendersWithQueuedBytes++;
      snapshot.senderQueuedBytes += bytes;
    }
  }
  return snapshot;
}

module.exports = { sampleLoopbackQueues };
