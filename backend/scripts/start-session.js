require('dotenv').config();
const { lmsDB, admissionDB } = require('../dist/dbPostgres');

(async () => {
  // Start the exam session
  const session = await admissionDB.getOnlineExamSessionById('d5c1b469-1b54-4588-96f9-cac189115ed0');
  console.log('Session status before:', session.status);

  await admissionDB.updateOnlineExamSession('d5c1b469-1b54-4588-96f9-cac189115ed0', {
    status: 'IN_PROGRESS',
    examStartTime: new Date().toISOString()
  });

  const updated = await admissionDB.getOnlineExamSessionById('d5c1b469-1b54-4588-96f9-cac189115ed0');
  console.log('Session status after:', updated.status);
  console.log('Exam start time:', updated.exam_start_time);
})().catch(e => { console.error('ERR:', e.message); process.exit(1); });