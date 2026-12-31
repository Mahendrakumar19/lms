const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync, writeFileSync } = require('node:fs');
const https = require('node:https');
const { join, resolve } = require('node:path');

const work = resolve(__dirname, '../.local-exam-staging');
const fixture = JSON.parse(readFileSync(join(work, 'seb-pilot-fixture.json')));
const [key] = JSON.parse(readFileSync(join(work, 'seb-pilot-keys.json')));
const ca = readFileSync(join(work, 'seb-pilot-tls.pem'));
assert.equal(fixture.base, 'https://127.0.0.1:55443');

function call(method, path, body, proof) {
  return new Promise((resolve, reject) => {
    const headers = { Authorization: `Bearer ${fixture.tokens[0]}`, 'Content-Type': 'application/json' };
    if (proof) headers['X-SafeExamBrowser-RequestHash'] = createHash('sha256').update(fixture.base + path + proof).digest('hex');
    const request = https.request(fixture.base + path, { method, ca, headers, timeout: 5000 }, response => {
      let content = '';
      response.setEncoding('utf8');
      response.on('data', chunk => { content += chunk; });
      response.on('error', reject);
      response.on('end', () => {
        try {
          const parsed = JSON.parse(content);
          resolve({ status: response.statusCode, data: parsed.data, counts: parsed.counts });
        }
        catch (error) { reject(error); }
      });
    });
    request.on('timeout', () => request.destroy(new Error('Loopback pilot request timed out')));
    request.on('error', reject);
    request.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

async function run() {
  const basePath = '/api/exams';
  const path = `${basePath}/modules/${fixture.course}/sessions/${fixture.schedule}/conduct`;
  const start = { quizId: fixture.quiz };
  const missingProof = await call('POST', path, start);
  const wrongProof = await call('POST', path, start, key === 'f'.repeat(64) ? '0'.repeat(64) : 'f'.repeat(64));
  assert.equal(missingProof.status, 403);
  assert.equal(wrongProof.status, 403);
  const accepted = await call('POST', path, start, key);
  assert.equal(accepted.status, 200);

  const attempt = `${basePath}/live/${accepted.data.attemptId}`;
  const paper = await call('GET', attempt, undefined, key);
  assert.equal(paper.status, 200);
  const question = paper.data.questions[0];
  const draft = { revision: paper.data.revision, answers: { [question.id]: [question.options[0].id] } };
  const saved = await call('PUT', attempt + '/answers', draft, key);
  assert.equal(saved.status, 200);
  assert.equal(saved.data.revision, draft.revision + 1);
  draft.revision = saved.data.revision;
  const receipt = await call('POST', attempt + '/submit', { draft }, key);
  assert.equal(receipt.status, 200);
  assert.equal(receipt.data.submitted, true);
  assert.equal(receipt.data.attemptId, accepted.data.attemptId);

  const reconciliation = await call('GET', '/__stage/reconcile');
  assert.equal(reconciliation.status, 200);
  assert.equal(reconciliation.counts.started, 1);
  assert.equal(reconciliation.counts.saved, 1);
  assert.equal(reconciliation.counts.submitted, 1);
  assert.equal(reconciliation.counts.grade_rows, 1);
  const report = {
    mode: 'HTTPS fixture with synthetic Browser Exam Key proof',
    origin: fixture.base, missingProof: missingProof.status, wrongProof: wrongProof.status,
    approvedStart: accepted.status, autosave: saved.status, submit: receipt.status,
    database: reconciliation.counts,
  };
  writeFileSync(join(work, 'seb-https-smoke-results.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
}

run().catch(error => { console.error(error.message); process.exitCode = 1; });
