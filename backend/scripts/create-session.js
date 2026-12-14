require('dotenv').config();
const { lmsDB, admissionDB } = require('../dist/dbPostgres');

(async () => {
  // Create online exam session
  const session = await admissionDB.createOnlineExamSession({
    admitCardId: '543ed68a-0720-4bd7-b27a-f86d2c770656',
    formId: 'c6e0fc22-31db-4beb-bbb6-511ed66e1d4c',
    examShiftId: '566e1370-4a24-4043-8f0a-48890e40c120',
    userAgent: 'Mozilla/5.0 (Test)',
    ipAddress: '127.0.0.1',
    screenResolution: '1920x1080',
    timezone: 'Asia/Kolkata',
    browserFingerprint: 'test_fingerprint',
    deviceId: 'test_device',
    scheduledEndTime: new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString(),
    timeRemainingSeconds: 3 * 60 * 60
  });
  console.log('Session created:', session.id);
  console.log('Session token:', session.session_token);
  console.log('Status:', session.status);
})().catch(e => { console.error('ERR:', e.message); process.exit(1); });