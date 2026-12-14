require('dotenv').config();
const { lmsDB, admissionDB } = require('../dist/dbPostgres');

(async () => {
  // Create a test student
  const form = await admissionDB.createAdmissionForm({
    examId: '36c40896-ac79-4d18-aff7-35e29d620a0e',
    fullName: 'Test Student',
    email: 'teststudent' + Date.now() + '@example.com',
    mobile: '9876543210',
    dob: '2005-01-01',
    gender: 'male',
    category: 'general',
    nationality: 'Indian',
    pwdPercentage: 0,
    addressLine1: 'Test Address',
    addressLine2: '',
    city: 'Patna',
    state: 'Bihar',
    pincode: '800001',
    permanentAddressSame: true,
    qualifyingExam: '12th',
    boardUniversity: 'CBSE',
    passingYear: 2022,
    rollNumber: '789012',
    marksObtained: 400,
    totalMarks: 500,
    percentage: 80,
    physicsMarks: 90,
    chemistryMarks: 85,
    mathematicsMarks: 95,
    examCenterPreference1: 'b0dee037-2606-420e-8672-69cac04bba6b',
    examCenterPreference2: null,
    examCenterPreference3: null,
    status: 'SUBMITTED'
  });
  console.log('Form created:', form.formNumber);
  console.log('Form ID:', form.id);
})().catch(e => { console.error('ERR:', e.message); process.exit(1); });