// Start a fresh -DistributedPilot stage and build local-burst.go to
// .local-exam-staging/local-multi-burst.exe (Windows) or
// .local-exam-staging/local-multi-burst-linux (Linux) before running this coordinator.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { readFileSync, writeFileSync } = require('node:fs');
const { cpus, freemem, totalmem } = require('node:os');
const { join } = require('node:path');
const { setTimeout: sleep } = require('node:timers/promises');
const { sampleLoopbackQueues } = require('./loopback-socket-audit.cjs');

const work = join(__dirname, '../.local-exam-staging');
const base = 'http://127.0.0.1:55445';
const fixture = JSON.parse(readFileSync(join(work, 'distributed-pilot-fixture.json')));
assert.equal(fixture.base, base);
assert(fixture.tokens.length > 0 && fixture.tokens.length <= 30000);
assert.equal(new Set(fixture.tokens).size, fixture.tokens.length);
assert(Date.now() - Date.parse(fixture.seededAt) < 5 * 60 * 1000, 'Use a fresh fixture');
const executable = join(work, process.platform === 'win32' ? 'local-multi-burst.exe' : 'local-multi-burst-linux');
const generators = Number(process.env.NG_LMS_MULTI_GENERATORS || 2);
const connections = Number(process.env.NG_LMS_MULTI_CONNECTIONS || 1024);
const openLoop = process.env.EXAM_LOCAL_OPEN_LOOP !== '0';
const pipelineDepth = Number(process.env.EXAM_LOCAL_PIPELINE_DEPTH || 1);
const fullWave = process.env.EXAM_LOCAL_FULL_WAVE === '1';
const generatorCpuList = process.env.NG_LMS_GENERATOR_CPUS;
const sampleTcpQueues = process.env.NG_LMS_SAMPLE_TCP_QUEUES === '1';
assert(!generatorCpuList || (process.platform === 'linux' && /^\d+(?:-\d+)?(?:,\d+(?:-\d+)?)*$/.test(generatorCpuList)),
  'Generator CPU affinity requires a Linux CPU list.');
assert(!sampleTcpQueues || process.platform === 'linux', 'TCP queue sampling requires Linux ss.');
const targets = fixture.apiTargets ?? [base];
assert(Number.isInteger(generators) && generators >= 2 && generators <= Math.min(8, fixture.tokens.length));
assert(Number.isInteger(connections) && connections >= 1 && connections <= 4096 && generators * connections <= 8192);
assert(Number.isInteger(pipelineDepth) && pipelineDepth >= 1 && pipelineDepth <= 16);
assert(pipelineDepth === 1 || (openLoop && generators * connections * pipelineDepth <= 8192));
assert(!fullWave || (openLoop && pipelineDepth === 1 && targets.length === generators),
  'Full-wave load requires one generator per isolated API and no fixed pipeline depth.');
assert(targets.length >= 1 && targets.length <= 6);
assert.deepEqual(targets, Array.from({ length: targets.length }, (_, index) => `http://127.0.0.1:${55445 + index}`));
assert(targets.length === 1 || generators === targets.length, 'Use one generator per isolated API process.');
const independent = Array.isArray(fixture.attemptIds);
const submitOnly = process.env.EXAM_LOCAL_SUBMIT_ONLY === '1';
const startOnly = process.env.NG_LMS_MULTI_START_ONLY === '1';
assert(!submitOnly || independent);
assert(!startOnly || !independent, 'The start diagnostic requires a fresh end-to-end fixture.');
const timestamp = Date.now();
const filename = name => join(work, 'multi-ingress-' + timestamp + '-' + name);
const reportName = process.env.NG_LMS_MULTI_REPORT_NAME ?? 'desktop-exam-multiprocess-ingress.json';
assert.match(reportName, /^[a-z0-9-]+\.json$/i);

async function control(target, path, method = 'GET', data) {
  const response = await fetch(target + '/__stage/' + path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: data === undefined ? undefined : JSON.stringify(data),
    signal: AbortSignal.timeout(30000),
  });
  assert(response.ok, path + ' returned ' + response.status);
  if (response.status !== 204) return response.json();
}

function combineArrivals(audits) {
  if (audits.length === 1) return audits[0];
  const phases = {};
  for (const phase of ['start', 'save', 'submit']) {
    const first = audits[0].phases[phase];
    phases[phase] = Object.fromEntries(Object.entries(first).map(([key, value]) => [key,
      key === 'barrier' ? value : audits.reduce((sum, audit) => sum + audit.phases[phase][key], 0)]));
  }
  const complete = audits.every(audit => audit.status === 'complete');
  return {
    status: complete ? 'complete' : 'collecting',
    expected: audits.reduce((sum, audit) => sum + audit.expected, 0),
    passedIngressWindow: complete && audits.every(audit => audit.passedIngressWindow),
    phases,
  };
}

function cpuTicks() {
  return cpus().reduce(({ busy, idle }, { times }) => ({
    busy: busy + times.user + times.nice + times.sys + times.irq,
    idle: idle + times.idle,
  }), { busy: 0, idle: 0 });
}

async function run() {
  const start = Date.now() + 40000;
  const saveToSubmit = Number(process.env.NG_LMS_SAVE_TO_SUBMIT_MS || 85000);
  const phaseGap = Number(process.env.NG_LMS_PHASE_GAP_MS || 95000);
  assert(Number.isSafeInteger(saveToSubmit) && saveToSubmit >= 10000 && saveToSubmit <= 180000);
  assert(Number.isSafeInteger(phaseGap) && phaseGap >= 10000 && phaseGap <= 180000);
  const plan = independent ? { start, open: start + 10000, save: start + 20000, submit: start + 20000 + saveToSubmit }
    : { start, open: start + phaseGap, save: start + 2 * phaseGap, submit: start + 3 * phaseGap };
  const planFile = filename('plan.json');
  writeFileSync(planFile, JSON.stringify(plan));
  await Promise.all(targets.map(target => control(target, 'arrival-plan', 'POST', plan)));
  await Promise.all(targets.map(target => control(target, 'begin', 'POST')));
  const socketSamples = [];
  const sampling = new AbortController();
  if (sampleTcpQueues) {
    const ports = targets.map(target => Number(new URL(target).port));
    const phases = startOnly ? ['start'] : submitOnly ? ['submit'] : independent ? ['save', 'submit'] : ['start', 'save', 'submit'];
    for (const phase of phases) for (const dueMs of [250, 750, 1500]) {
      socketSamples.push((async () => {
        try {
          return { phase, ...await sampleLoopbackQueues(plan[phase], dueMs, ports, sampling.signal) };
        } catch (error) {
          return { phase, dueMs, error: error.message };
        }
      })());
    }
  }
  const children = new Set();
  const initialFree = freemem();
  let minimumFree = initialFree;
  let lowSamples = 0;
  let memoryGuardTripped = false;
  let lastSample = Date.now();
  let maximumSampleGapMs = 0;
  let interrupted = false;
  let previousCpu = cpuTicks();
  const hostCpu = [];
  const samples = setInterval(() => {
    const now = Date.now();
    const cpu = cpuTicks();
    const busy = cpu.busy - previousCpu.busy;
    const idle = cpu.idle - previousCpu.idle;
    if (busy + idle > 0) hostCpu.push({ from: lastSample, at: now, busyPercent: Math.round(100 * busy / (busy + idle)) });
    previousCpu = cpu;
    maximumSampleGapMs = Math.max(maximumSampleGapMs, now - lastSample);
    lastSample = now;
    const free = freemem();
    minimumFree = Math.min(minimumFree, free);
    lowSamples = free < 350 * 1024 * 1024 ? lowSamples + 1 : 0;
    if (lowSamples < 3 && maximumSampleGapMs < 15000) return;
    memoryGuardTripped ||= lowSamples >= 3;
    interrupted ||= maximumSampleGapMs >= 15000;
    for (const child of children) child.kill();
  }, 1000);
  console.log(JSON.stringify({ generators, apiProcesses: targets.length, connectionsPerGenerator: connections, candidates: fixture.tokens.length, independent, openLoop, pipelineDepth, fullWave, plan }));
  let outcomes;
  try {
    outcomes = await Promise.all(Array.from({ length: generators }, (_, index) => {
      const lower = Math.floor(index * fixture.tokens.length / generators);
      const upper = Math.floor((index + 1) * fixture.tokens.length / generators);
      const input = filename('shard-' + (index + 1) + '.json');
      const output = filename('shard-' + (index + 1) + '-results.json');
      writeFileSync(input, JSON.stringify({
        ...fixture, base: targets[index % targets.length], tokens: fixture.tokens.slice(lower, upper), attemptIds: fixture.attemptIds?.slice(lower, upper),
      }), { mode: 0o600 });
      return new Promise((resolve, reject) => {
        const command = generatorCpuList ? 'taskset' : executable;
        const args = generatorCpuList ? ['--cpu-list', generatorCpuList, executable, input, output] : [input, output];
        const child = spawn(command, args, { windowsHide: true, env: {
          ...process.env, EXAM_LOCAL_BARRIER_FILE: planFile, EXAM_LOCAL_CONNECTIONS: String(connections),
          EXAM_LOCAL_WARM_LEAD_MS: String(8000 + Math.ceil(connections / 8) * 10 + (generators - 1 - index) * 4000),
          EXAM_LOCAL_OPEN_LOOP: openLoop ? '1' : '0', EXAM_LOCAL_PIPELINE_DEPTH: String(pipelineDepth),
          EXAM_LOCAL_FULL_WAVE: fullWave ? '1' : '0', EXAM_START_ONLY: startOnly ? '1' : '0', GOMAXPROCS: fullWave ? '1' : '2',
        } });
        const shard = index + 1;
        children.add(child);
        child.stdout.on('data', buffer => console.log('Shard ' + shard + ' ' + buffer.toString().trim()));
        child.stderr.on('data', buffer => console.error('Shard ' + shard + ' ' + buffer.toString().trim()));
        child.once('error', reject);
        child.once('exit', (code, signal) => {
          children.delete(child);
          resolve({ shard, code, signal, report: code === 0 ? JSON.parse(readFileSync(output)) : null });
        });
      });
    }));
  } finally {
    clearInterval(samples);
    for (const child of children) child.kill();
    sampling.abort();
  }
  if (!startOnly && !memoryGuardTripped && !interrupted && outcomes.some(outcome => outcome.code === 0)) {
    await sleep(Math.max(0, plan.submit + 1000 - Date.now()));
  }
  const audits = await Promise.all(targets.map(target => control(target, 'arrivals')));
  const arrivals = combineArrivals(audits);
  // The DB reconciliation counts the common schedule once; timing is local to each process.
  const apiReconciliations = await Promise.all(targets.map(target => control(target, 'reconcile')));
  const reconciliation = apiReconciliations[0];
  const expected = fixture.tokens.length;
  const counts = reconciliation.counts;
  const passedExamFlow = !independent && outcomes.every(({ report }) => report?.phases.length === 4 &&
    report.phases.every(phase => phase.codes['200'] === report.candidates)) &&
    ['started', 'saved', 'submitted', 'grade_rows', 'distinct_candidates'].every(key => counts[key] === expected) &&
    counts.deadline_fallback === 0;
  const passedStartFlow = startOnly && counts.started === expected && outcomes.every(({ report }) =>
    report?.phases[0]?.codes['200'] === report?.candidates && report?.phases.length === 1);
  const hostCpuAtIntake = Object.fromEntries(Object.entries(plan).map(([phase, release]) => [phase,
    hostCpu.filter(sample => sample.at >= release && sample.from < release + 5000)]));
  const report = {
    mode: 'Independent generator processes on one PC; loopback staging only',
    independentPreseededSaveAndSubmit: independent,
    submitOnly, startOnly, openLoop, pipelineDepth, fullWave,
    hardware: { platform: process.platform, cpu: cpus()[0].model.trim(), logicalCpus: cpus().length, ramBytes: totalmem(), initialFree, minimumFree },
    generators, connectionsPerGenerator: connections, totalConnectionLimit: generators * connections,
    generatorCpuList, socketQueueSamples: await Promise.all(socketSamples),
    memoryGuardTripped, interrupted, maximumSampleGapMs, hostCpuAtIntake,
    arrivals, reconciliation, apiReconciliations, passedExamFlow, passedStartFlow, generatorsResults: outcomes,
  };
  writeFileSync(join(work, reportName), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ arrivals, counts, passedExamFlow, passedStartFlow, minimumFree, memoryGuardTripped, interrupted, maximumSampleGapMs,
    shardExitCodes: outcomes.map(x => x.code) }));
  if (memoryGuardTripped || interrupted || outcomes.some(outcome => outcome.code !== 0) ||
      (startOnly && (!passedStartFlow || arrivals.phases.start.withinFirstSecond !== expected)) ||
      (!startOnly && !independent && (!passedExamFlow || !arrivals.passedIngressWindow))) process.exitCode = 2;
}
run().catch(error => { console.error(error.message); process.exitCode = 1; });
