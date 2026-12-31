'use client';

import { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { lmsApi } from '@/services/api';

interface FormData {
  // Step 1: Basic Details
  fullName: string;
  email: string;
  emailOtp: string;
  emailVerified: boolean;
  mobile: string;
  mobileOtp: string;
  mobileVerified: boolean;
  dob: string;
  gender: string;
  category: string;
  pwdPercentage: string;

  // Step 2: Academic Details
  qualifyingExam: string;
  boardUniversity: string;
  passingYear: string;
  rollNumber: string;
  totalMarks: string;
  marksObtained: string;
  percentage: string;
  physicsMarks: string;
  chemistryMarks: string;
  mathematicsMarks: string;

  // Step 3: Center Preferences
  centerPreference1: string;
  centerPreference2: string;
  centerPreference3: string;
  shiftPreference: string;

  // Step 4: Documents
  photoFile: File | null;
  signatureFile: File | null;
  idProofFile: File | null;
  marksheetFile: File | null;
  categoryCertFile: File | null;
  pwdCertFile: File | null;
  domicileCertFile: File | null;

  // Step 5: Payment
  paymentId: string;
  paymentStatus: string;
}

const initialFormData: FormData = {
  fullName: '', email: '', emailOtp: '', emailVerified: false,
  mobile: '', mobileOtp: '', mobileVerified: false,
  dob: '', gender: '', category: 'GEN', pwdPercentage: '',
  qualifyingExam: '12th', boardUniversity: '', passingYear: '',
  rollNumber: '', totalMarks: '', marksObtained: '', percentage: '',
  physicsMarks: '', chemistryMarks: '', mathematicsMarks: '',
  centerPreference1: '', centerPreference2: '', centerPreference3: '', shiftPreference: 'morning',
  photoFile: null, signatureFile: null, idProofFile: null, marksheetFile: null,
  categoryCertFile: null, pwdCertFile: null, domicileCertFile: null,
  paymentId: '', paymentStatus: ''
};

const steps = [
  { key: 'basic', label: 'Basic Details', icon: '👤', description: 'Personal information & contact verification' },
  { key: 'academic', label: 'Academic Details', icon: '📚', description: 'Qualification & marks details' },
  { key: 'centers', label: 'Center Preferences', icon: '📍', description: 'Choose your preferred exam centers' },
  { key: 'documents', label: 'Upload Documents', icon: '📄', description: 'Photo, signature & certificates' },
  { key: 'payment', label: 'Fee Payment', icon: '💳', description: 'Pay application fee' },
  { key: 'review', label: 'Review & Submit', icon: '✅', description: 'Final review before submission' }
];

const categories = [
  { value: 'GEN', label: 'General (GEN)', fee: 1000 },
  { value: 'EWS', label: 'EWS', fee: 1000 },
  { value: 'OBC', label: 'OBC-NCL', fee: 1000 },
  { value: 'SC', label: 'SC', fee: 500 },
  { value: 'ST', label: 'ST', fee: 500 },
  { value: 'PWD', label: 'PwD', fee: 500 }
];

const qualifyingExams = ['12th', 'Diploma (3-year)', 'Equivalent'];
const boards = ['BSEB', 'CBSE', 'ICSE', 'NIOS', 'Other State Board', 'Other'];

const districts = [
  'Patna', 'Gaya', 'Muzaffarpur', 'Bhagalpur', 'Darbhanga', 'Purnia',
  'Arrah', 'Begusarai', 'Katihar', 'Munger', 'Saharsa', 'Sasaram',
  'Sitamarhi', 'Siwan', 'Bettiah', 'Motihari', 'Hajipur', 'Buxar',
  'Jehanabad', 'Aurangabad', 'Nawada', 'Sheikhpura', 'Lakhisarai',
  'Jamui', 'Banka', 'Madhepura', 'Supaul', 'Madhubani', 'Samastipur',
  'Khagaria', 'Kishanganj', 'Araria', 'Sheohar', 'Rohtas', 'Kaimur',
  'Bhojpur', 'Saran', 'Vaishali', 'Nalanda', 'Gopalganj'
];

const centersByDistrict: Record<string, Array<{id: string, name: string, capacity: number, allocated: number}>> = {
  'Patna': [
    { id: 'patna-1', name: 'Patna Center 1 - RKM College', capacity: 500, allocated: 320 },
    { id: 'patna-2', name: 'Patna Center 2 - AN College', capacity: 400, allocated: 280 },
    { id: 'patna-3', name: 'Patna Center 3 - Science College', capacity: 300, allocated: 150 }
  ],
  'Gaya': [
    { id: 'gaya-1', name: 'Gaya Center - GAYA College', capacity: 300, allocated: 180 }
  ],
  'Muzaffarpur': [
    { id: 'muz-1', name: 'Muzaffarpur Center - LS College', capacity: 400, allocated: 250 }
  ],
  'Bhagalpur': [
    { id: 'bhag-1', name: 'Bhagalpur Center - TNB College', capacity: 350, allocated: 200 }
  ],
  'Darbhanga': [
    { id: 'dar-1', name: 'Darbhanga Center - CM Science College', capacity: 300, allocated: 160 }
  ],
  'Purnia': [
    { id: 'pur-1', name: 'Purnia Center - Purnia College', capacity: 250, allocated: 120 }
  ]
};

function ExamRegistrationPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [currentStep, setCurrentStep] = useState(0);
  const [formData, setFormData] = useState<FormData>(initialFormData);
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [centers, setCenters] = useState<Array<{id: string, name: string, capacity: number, allocated: number}>>([]);
  const [otpTimers, setOtpTimers] = useState({ email: 0, mobile: 0 });
  const [submitted, setSubmitted] = useState(false);
  const [formNumber, setFormNumber] = useState('');

  // Initialize from URL params if coming from payment callback
  useEffect(() => {
    const paymentId = searchParams.get('payment_id');
    const status = searchParams.get('status');
    if (paymentId && status === 'success') {
      setFormData(prev => ({ ...prev, paymentId, paymentStatus: 'PAID' }));
      setCurrentStep(5); // Go to review step
    }
  }, [searchParams]);

  // OTP Timers
  useEffect(() => {
    const interval = setInterval(() => {
      setOtpTimers(prev => ({
        email: prev.email > 0 ? prev.email - 1 : 0,
        mobile: prev.mobile > 0 ? prev.mobile - 1 : 0
      }));
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const validateStep = (step: number): boolean => {
    const newErrors: Record<string, string> = {};

    switch (step) {
      case 0: // Basic Details
        if (!formData.fullName.trim()) newErrors.fullName = 'Full name is required';
        if (!formData.email.trim()) newErrors.email = 'Email is required';
        else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(formData.email)) newErrors.email = 'Invalid email format';
        if (!formData.emailVerified) newErrors.email = 'Please verify your email with OTP';
        if (!formData.mobile.trim()) newErrors.mobile = 'Mobile number is required';
        else if (!/^[6-9]\d{9}$/.test(formData.mobile)) newErrors.mobile = 'Invalid mobile number';
        if (!formData.mobileVerified) newErrors.mobile = 'Please verify your mobile with OTP';
        if (!formData.dob) newErrors.dob = 'Date of birth is required';
        else {
          const age = new Date().getFullYear() - new Date(formData.dob).getFullYear();
          if (age < 17) newErrors.dob = 'Minimum age is 17 years as on 31 Dec 2025';
        }
        if (!formData.gender) newErrors.gender = 'Gender is required';
        if (!formData.category) newErrors.category = 'Category is required';
        if (formData.category === 'PWD' && !formData.pwdPercentage) newErrors.pwdPercentage = 'PwD percentage is required';
        break;

      case 1: // Academic Details
        if (!formData.qualifyingExam) newErrors.qualifyingExam = 'Qualifying exam is required';
        if (!formData.boardUniversity) newErrors.boardUniversity = 'Board/University is required';
        if (!formData.passingYear) newErrors.passingYear = 'Passing year is required';
        if (!formData.rollNumber.trim()) newErrors.rollNumber = 'Roll number is required';
        if (!formData.totalMarks || parseInt(formData.totalMarks) <= 0) newErrors.totalMarks = 'Total marks required';
        if (!formData.marksObtained || parseInt(formData.marksObtained) < 0) newErrors.marksObtained = 'Marks obtained required';
        if (!formData.percentage || parseFloat(formData.percentage) < 0) newErrors.percentage = 'Percentage required';
        else {
          const pct = parseFloat(formData.percentage);
          const minPct = ['SC', 'ST', 'OBC', 'PWD'].includes(formData.category) ? 40 : 45;
          if (pct < minPct) newErrors.percentage = `Minimum ${minPct}% required for your category`;
        }
        if (!formData.physicsMarks) newErrors.physicsMarks = 'Physics marks required';
        if (!formData.chemistryMarks) newErrors.chemistryMarks = 'Chemistry marks required';
        if (!formData.mathematicsMarks) newErrors.mathematicsMarks = 'Mathematics marks required';
        break;

      case 2: // Center Preferences
        if (!formData.centerPreference1) newErrors.centerPreference1 = 'First preference is required';
        if (!formData.centerPreference2) newErrors.centerPreference2 = 'Second preference is required';
        if (!formData.centerPreference3) newErrors.centerPreference3 = 'Third preference is required';
        if (formData.centerPreference1 === formData.centerPreference2 ||
            formData.centerPreference1 === formData.centerPreference3 ||
            formData.centerPreference2 === formData.centerPreference3) {
          newErrors.centerPreference1 = 'All three preferences must be different';
        }
        if (!formData.shiftPreference) newErrors.shiftPreference = 'Shift preference is required';
        break;

      case 3: // Documents
        if (!formData.photoFile) newErrors.photoFile = 'Passport photo is mandatory';
        else if (formData.photoFile.size > 200 * 1024) newErrors.photoFile = 'Photo must be less than 200KB';
        if (!formData.signatureFile) newErrors.signatureFile = 'Signature is mandatory';
        else if (formData.signatureFile.size > 100 * 1024) newErrors.signatureFile = 'Signature must be less than 100KB';
        if (!formData.idProofFile) newErrors.idProofFile = 'ID proof is mandatory';
        if (!formData.marksheetFile) newErrors.marksheetFile = '12th marksheet is mandatory';
        if (['SC', 'ST', 'OBC', 'EWS'].includes(formData.category) && !formData.categoryCertFile) {
          newErrors.categoryCertFile = 'Category certificate is required for reserved category';
        }
        if (formData.category === 'PWD' && !formData.pwdCertFile) {
          newErrors.pwdCertFile = 'PwD certificate is required';
        }
        if (!formData.domicileCertFile) newErrors.domicileCertFile = 'Bihar domicile certificate is mandatory';
        break;

      case 4: // Payment
        if (!formData.paymentId || formData.paymentStatus !== 'PAID') {
          newErrors.payment = 'Payment must be completed to proceed';
        }
        break;
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleNext = () => {
    if (validateStep(currentStep)) {
      setCurrentStep(prev => prev + 1);
    }
  };

  const handleBack = () => {
    setCurrentStep(prev => prev - 1);
  };

  const sendOTP = async (type: 'email' | 'mobile') => {
    const value = type === 'email' ? formData.email : formData.mobile;
    if (!value) return;

    setLoading(true);
    try {
      const res = await lmsApi.sendOtp({ identifier: value, type, purpose: 'register' });
      if (res.success) {
        setOtpTimers(prev => ({ ...prev, [type]: 300 })); // 5 minutes
        alert(`${type === 'email' ? 'Email' : 'Mobile'} OTP sent successfully!`);
      } else {
        alert(res.error || 'Failed to send OTP');
      }
    } catch (err: any) {
      alert(err.message || 'Error sending OTP');
    } finally {
      setLoading(false);
    }
  };

  const verifyOTP = async (type: 'email' | 'mobile') => {
    const value = type === 'email' ? formData.email : formData.mobile;
    const otp = type === 'email' ? formData.emailOtp : formData.mobileOtp;

    if (!otp || otp.length !== 6) {
      alert('Please enter 6-digit OTP');
      return;
    }

    setLoading(true);
    try {
      const res = await lmsApi.verifyOtp({ identifier: value, otp, type, purpose: 'register' });
      if (res.success) {
        setFormData(prev => ({ ...prev, [`${type}Verified`]: true }));
        alert(`${type === 'email' ? 'Email' : 'Mobile'} verified successfully!`);
      } else {
        alert(res.error || 'Invalid OTP');
      }
    } catch (err: any) {
      alert(err.message || 'Error verifying OTP');
    } finally {
      setLoading(false);
    }
  };

  const handleFileChange = (field: string, file: File | null) => {
    setFormData(prev => ({ ...prev, [field]: file }));
  };

  const calculatePercentage = () => {
    if (formData.totalMarks && formData.marksObtained) {
      const pct = (parseFloat(formData.marksObtained) / parseFloat(formData.totalMarks)) * 100;
      setFormData(prev => ({ ...prev, percentage: pct.toFixed(2) }));
    }
  };

  const getFeeAmount = () => {
    const cat = categories.find(c => c.value === formData.category);
    return cat?.fee || 1000;
  };

  const initiatePayment = async () => {
    const amount = getFeeAmount();
    setLoading(true);
    try {
      const res = await lmsApi.createOrder({
        amount,
        courseId: 'btech-entrance-2025'
      });
      if (res.success && res.data) {
        const order = res.data;
        if (!order.key || !order.orderId) throw new Error('Checkout is unavailable. Please try again later.');
        if (typeof window.Razorpay !== 'function') {
          await new Promise<void>((resolve, reject) => {
            const script = document.createElement('script');
            script.src = 'https://checkout.razorpay.com/v1/checkout.js';
            script.onload = () => resolve();
            script.onerror = () => { script.remove(); reject(new Error('Could not load Razorpay checkout. Please try again.')); };
            document.body.appendChild(script);
          });
        }
        if (typeof window.Razorpay !== 'function') throw new Error('Razorpay checkout is unavailable.');
        const options = {
          key: order.key,
          amount: order.amount,
          currency: order.currency,
          name: 'BPTPIA B.Tech Entrance',
          description: 'Application Fee',
          order_id: order.orderId,
          handler: async (response: any) => {
            try {
              const verifyRes = await lmsApi.verifyPayment({
                razorpayOrderId: order.orderId,
                razorpayPaymentId: response.razorpay_payment_id,
                razorpaySignature: response.razorpay_signature
              });
              if (!verifyRes.success) throw new Error('Payment verification failed.');
              setFormData(prev => ({
                ...prev,
                paymentId: response.razorpay_payment_id,
                paymentStatus: 'PAID'
              }));
              alert('Payment successful!');
              setCurrentStep(5);
            } catch (failure) {
              alert(failure instanceof Error ? failure.message : 'Payment verification failed.');
            }
          },
          prefill: {
            name: formData.fullName,
            email: formData.email,
            contact: formData.mobile
          },
          theme: { color: '#2563EB' }
        };

        const checkout = new window.Razorpay(options);
        checkout.open();
      } else {
        alert(res.error || 'Failed to create payment order');
      }
    } catch (err: any) {
      alert(err.message || 'Payment initiation failed');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async () => {
    if (!validateStep(5)) return;

    setLoading(true);
    try {
      // Prepare form data for submission
      const submissionData = {
        examId: 'btech-entrance-2025',
        fullName: formData.fullName,
        dob: formData.dob,
        gender: formData.gender,
        category: formData.category,
        nationality: 'Indian',
        pwdPercentage: formData.pwdPercentage ? parseFloat(formData.pwdPercentage) : null,
        email: formData.email,
        mobile: formData.mobile,
        altMobile: '',
        addressLine1: '',
        addressLine2: '',
        city: '',
        state: 'Bihar',
        pincode: '',
        permanentAddressSame: true,
        qualifyingExam: formData.qualifyingExam,
        boardUniversity: formData.boardUniversity,
        passingYear: parseInt(formData.passingYear),
        rollNumber: formData.rollNumber,
        marksObtained: parseInt(formData.marksObtained),
        totalMarks: parseInt(formData.totalMarks),
        percentage: parseFloat(formData.percentage),
        physicsMarks: parseInt(formData.physicsMarks),
        chemistryMarks: parseInt(formData.chemistryMarks),
        mathematicsMarks: parseInt(formData.mathematicsMarks),
        examCenterPreference1: formData.centerPreference1,
        examCenterPreference2: formData.centerPreference2,
        examCenterPreference3: formData.centerPreference3,
        shiftPreference: formData.shiftPreference,
        photoUrl: '', // Would be uploaded to storage
        signatureUrl: '',
        idProofUrl: '',
        marksheetUrl: '',
        categoryCertUrl: formData.categoryCertFile ? '' : null,
        pwdCertUrl: formData.pwdCertFile ? '' : null,
        domicileCertUrl: '',
        status: 'SUBMITTED',
        applicationFee: getFeeAmount(),
        paymentId: formData.paymentId,
        paymentStatus: formData.paymentStatus
      };

      const res = await lmsApi.register(submissionData);
      if (res.success && res.data) {
        setSubmitted(true);
        setFormNumber(res.data.formNumber);
      } else {
        alert(res.error || 'Submission failed');
      }
    } catch (err: any) {
      alert(err.message || 'Submission error');
    } finally {
      setLoading(false);
    }
  };

  const renderStep = () => {
    switch (currentStep) {
      case 0: return renderBasicDetails();
      case 1: return renderAcademicDetails();
      case 2: return renderCenterPreferences();
      case 3: return renderDocuments();
      case 4: return renderPayment();
      case 5: return renderReview();
      default: return null;
    }
  };

  const renderBasicDetails = () => (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <FormField label="Full Name (as per 10th certificate)" required>
          <input
            type="text"
            value={formData.fullName}
            onChange={e => setFormData({ ...formData, fullName: e.target.value })}
            placeholder="Enter full name"
            className="input-field"
            maxLength={100}
          />
        </FormField>

        <FormField label="Date of Birth" required>
          <input
            type="date"
            value={formData.dob}
            onChange={e => setFormData({ ...formData, dob: e.target.value })}
            className="input-field"
            max={new Date().toISOString().split('T')[0]}
          />
        </FormField>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <FormField label="Gender" required>
          <select value={formData.gender} onChange={e => setFormData({ ...formData, gender: e.target.value })} className="input-field">
            <option value="">Select Gender</option>
            <option value="M">Male</option>
            <option value="F">Female</option>
            <option value="O">Other</option>
          </select>
        </FormField>

        <FormField label="Category" required>
          <select value={formData.category} onChange={e => {
            const val = e.target.value;
            setFormData({ ...formData, category: val });
            // Reset pwd percentage if not PWD
            if (val !== 'PWD') setFormData(prev => ({ ...prev, pwdPercentage: '' }));
          }} className="input-field">
            {categories.map(c => (
              <option key={c.value} value={c.value}>{c.label} {c.fee !== 1000 ? `(₹${c.fee})` : `(₹${c.fee})`}</option>
            ))}
          </select>
        </FormField>
      </div>

      {formData.category === 'PWD' && (
        <FormField label="PwD Percentage (%)" required>
          <input
            type="number"
            min="40"
            max="100"
            value={formData.pwdPercentage}
            onChange={e => setFormData({ ...formData, pwdPercentage: e.target.value })}
            placeholder="Enter PwD percentage"
            className="input-field"
          />
        </FormField>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <FormField label="Email Address" required>
          <div className="flex gap-2">
            <input
              type="email"
              value={formData.email}
              onChange={e => setFormData({ ...formData, email: e.target.value, emailVerified: false })}
              placeholder="you@example.com"
              className="input-field flex-1"
              disabled={formData.emailVerified}
            />
            {!formData.emailVerified ? (
              <>
                <button type="button" onClick={() => sendOTP('email')} disabled={loading || !formData.email || otpTimers.email > 0} className="btn-secondary px-4">
                  {otpTimers.email > 0 ? `Resend (${otpTimers.email}s)` : 'Send OTP'}
                </button>
                <button type="button" onClick={() => verifyOTP('email')} disabled={loading || !formData.emailOtp} className="btn-primary px-4">
                  Verify
                </button>
              </>
            ) : (
              <span className="flex items-center px-4 text-emerald-600 font-semibold bg-emerald-50 rounded-xl">Verified ✓</span>
            )}
          </div>
          {!formData.emailVerified && (
            <input
              type="text"
              placeholder="Enter 6-digit OTP"
              value={formData.emailOtp}
              onChange={e => setFormData({ ...formData, emailOtp: e.target.value })}
              className="input-field mt-2"
              maxLength={6}
            />
          )}
          {errors.email && <ErrorText>{errors.email}</ErrorText>}
        </FormField>

        <FormField label="Mobile Number" required>
          <div className="flex gap-2">
            <input
              type="tel"
              value={formData.mobile}
              onChange={e => setFormData({ ...formData, mobile: e.target.value, mobileVerified: false })}
              placeholder="9876543210"
              className="input-field flex-1"
              maxLength={10}
              disabled={formData.mobileVerified}
            />
            {!formData.mobileVerified ? (
              <>
                <button type="button" onClick={() => sendOTP('mobile')} disabled={loading || !formData.mobile || otpTimers.mobile > 0} className="btn-secondary px-4">
                  {otpTimers.mobile > 0 ? `Resend (${otpTimers.mobile}s)` : 'Send OTP'}
                </button>
                <button type="button" onClick={() => verifyOTP('mobile')} disabled={loading || !formData.mobileOtp} className="btn-primary px-4">
                  Verify
                </button>
              </>
            ) : (
              <span className="flex items-center px-4 text-emerald-600 font-semibold bg-emerald-50 rounded-xl">Verified ✓</span>
            )}
          </div>
          {!formData.mobileVerified && (
            <input
              type="text"
              placeholder="Enter 6-digit OTP"
              value={formData.mobileOtp}
              onChange={e => setFormData({ ...formData, mobileOtp: e.target.value })}
              className="input-field mt-2"
              maxLength={6}
            />
          )}
          {errors.mobile && <ErrorText>{errors.mobile}</ErrorText>}
        </FormField>
      </div>

      {errors.dob && <ErrorText className="ml-2">{errors.dob}</ErrorText>}
      {errors.gender && <ErrorText className="ml-2">{errors.gender}</ErrorText>}
      {errors.category && <ErrorText className="ml-2">{errors.category}</ErrorText>}
      {errors.pwdPercentage && <ErrorText className="ml-2">{errors.pwdPercentage}</ErrorText>}
    </div>
  );

  const renderAcademicDetails = () => (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <FormField label="Qualifying Exam" required>
          <select value={formData.qualifyingExam} onChange={e => setFormData({ ...formData, qualifyingExam: e.target.value })} className="input-field">
            {qualifyingExams.map(q => <option key={q} value={q}>{q}</option>)}
          </select>
        </FormField>

        <FormField label="Board / University" required>
          <select value={formData.boardUniversity} onChange={e => setFormData({ ...formData, boardUniversity: e.target.value })} className="input-field">
            <option value="">Select Board</option>
            {boards.map(b => <option key={b} value={b}>{b}</option>)}
          </select>
        </FormField>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <FormField label="Passing Year" required>
          <select value={formData.passingYear} onChange={e => setFormData({ ...formData, passingYear: e.target.value })} className="input-field">
            <option value="">Year</option>
            {Array.from({ length: 10 }, (_, i) => 2025 - i).map(y => <option key={y} value={y}>{y}</option>)}
          </select>
        </FormField>

        <FormField label="Roll Number" required>
          <input
            type="text"
            value={formData.rollNumber}
            onChange={e => setFormData({ ...formData, rollNumber: e.target.value })}
            placeholder="Roll number"
            className="input-field"
          />
        </FormField>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <FormField label="Total Marks" required>
          <input
            type="number"
            min="1"
            value={formData.totalMarks}
            onChange={e => { setFormData({ ...formData, totalMarks: e.target.value }); calculatePercentage(); }}
            placeholder="e.g. 500"
            className="input-field"
          />
        </FormField>

        <FormField label="Marks Obtained" required>
          <input
            type="number"
            min="0"
            value={formData.marksObtained}
            onChange={e => { setFormData({ ...formData, marksObtained: e.target.value }); calculatePercentage(); }}
            placeholder="e.g. 350"
            className="input-field"
          />
        </FormField>

        <FormField label="Percentage (%)" required>
          <input
            type="text"
            value={formData.percentage}
            onChange={e => setFormData({ ...formData, percentage: e.target.value })}
            placeholder="Auto-calculated"
            className="input-field bg-white"
            readOnly
          />
        </FormField>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <FormField label="Physics Marks" required>
          <input
            type="number"
            min="0"
            value={formData.physicsMarks}
            onChange={e => setFormData({ ...formData, physicsMarks: e.target.value })}
            placeholder="Physics marks"
            className="input-field"
          />
        </FormField>

        <FormField label="Chemistry Marks" required>
          <input
            type="number"
            min="0"
            value={formData.chemistryMarks}
            onChange={e => setFormData({ ...formData, chemistryMarks: e.target.value })}
            placeholder="Chemistry marks"
            className="input-field"
          />
        </FormField>

        <FormField label="Mathematics Marks" required>
          <input
            type="number"
            min="0"
            value={formData.mathematicsMarks}
            onChange={e => setFormData({ ...formData, mathematicsMarks: e.target.value })}
            placeholder="Mathematics marks"
            className="input-field"
          />
        </FormField>
      </div>

      {errors.qualifyingExam && <ErrorText className="ml-2">{errors.qualifyingExam}</ErrorText>}
      {errors.boardUniversity && <ErrorText className="ml-2">{errors.boardUniversity}</ErrorText>}
      {errors.passingYear && <ErrorText className="ml-2">{errors.passingYear}</ErrorText>}
      {errors.rollNumber && <ErrorText className="ml-2">{errors.rollNumber}</ErrorText>}
      {errors.totalMarks && <ErrorText className="ml-2">{errors.totalMarks}</ErrorText>}
      {errors.marksObtained && <ErrorText className="ml-2">{errors.marksObtained}</ErrorText>}
      {errors.percentage && <ErrorText className="ml-2">{errors.percentage}</ErrorText>}
      {errors.physicsMarks && <ErrorText className="ml-2">{errors.physicsMarks}</ErrorText>}
      {errors.chemistryMarks && <ErrorText className="ml-2">{errors.chemistryMarks}</ErrorText>}
      {errors.mathematicsMarks && <ErrorText className="ml-2">{errors.mathematicsMarks}</ErrorText>}
    </div>
  );

  const renderCenterPreferences = () => (
    <div className="space-y-6">
      <AlertBox type="info" title="Center Allocation">
        Centers are allotted based on your preferences and availability.
        85% seats reserved for Bihar domicile candidates.
        Select 3 different centers from the list below.
      </AlertBox>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <FormField label="Preferred District" required>
          <select
            value={formData.centerPreference1.split('-')[0] || ''}
            onChange={e => {
              const district = e.target.value;
              setCenters(districts.includes(district) ? centersByDistrict[district] || [] : []);
              setFormData(prev => ({ ...prev, centerPreference1: '' }));
            }}
            className="input-field"
          >
            <option value="">Select District</option>
            {districts.map(d => <option key={d} value={d}>{d}</option>)}
          </select>
        </FormField>

        <FormField label="Preferred Center (1st Choice)" required>
          <select value={formData.centerPreference1} onChange={e => setFormData({ ...formData, centerPreference1: e.target.value })} className="input-field">
            <option value="">Select District First</option>
            {centers.map(c => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.allocated}/{c.capacity} filled)
              </option>
            ))}
          </select>
        </FormField>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <FormField label="Preferred Center (2nd Choice)" required>
          <select value={formData.centerPreference2} onChange={e => setFormData({ ...formData, centerPreference2: e.target.value })} className="input-field">
            <option value="">Select 2nd Choice</option>
            {centers.filter(c => c.id !== formData.centerPreference1).map(c => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.allocated}/{c.capacity} filled)
              </option>
            ))}
          </select>
        </FormField>

        <FormField label="Preferred Center (3rd Choice)" required>
          <select value={formData.centerPreference3} onChange={e => setFormData({ ...formData, centerPreference3: e.target.value })} className="input-field">
            <option value="">Select 3rd Choice</option>
            {centers.filter(c => c.id !== formData.centerPreference1 && c.id !== formData.centerPreference2).map(c => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.allocated}/{c.capacity} filled)
              </option>
            ))}
          </select>
        </FormField>
      </div>

      <FormField label="Shift Preference" required>
        <div className="flex gap-4">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="radio" name="shift" value="morning" checked={formData.shiftPreference === 'morning'} onChange={e => setFormData({ ...formData, shiftPreference: e.target.value })} className="radio-input" />
            <span className="text-sm">Morning (9:00 AM - 10:30 AM)</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="radio" name="shift" value="afternoon" checked={formData.shiftPreference === 'afternoon'} onChange={e => setFormData({ ...formData, shiftPreference: e.target.value })} className="radio-input" />
            <span className="text-sm">Afternoon (2:00 PM - 3:30 PM)</span>
          </label>
        </div>
      </FormField>

      {errors.centerPreference1 && <ErrorText className="ml-2">{errors.centerPreference1}</ErrorText>}
      {errors.centerPreference2 && <ErrorText className="ml-2">{errors.centerPreference2}</ErrorText>}
      {errors.centerPreference3 && <ErrorText className="ml-2">{errors.centerPreference3}</ErrorText>}
      {errors.shiftPreference && <ErrorText className="ml-2">{errors.shiftPreference}</ErrorText>}
    </div>
  );

  const renderDocuments = () => (
    <div className="space-y-4">
      <AlertBox type="warning" title="Document Specifications">
        <ul className="list-disc list-inside text-sm space-y-1 mt-2">
          <li><strong>Photo:</strong> Passport size, white background, &lt; 200 KB (JPG/PNG)</li>
          <li><strong>Signature:</strong> Black ink on white paper, &lt; 100 KB (JPG/PNG)</li>
          <li><strong>ID Proof:</strong> Aadhaar/Voter ID/PAN/Driving License (PDF/JPG, &lt; 500 KB)</li>
          <li><strong>Marksheet:</strong> 12th/Diploma marksheet (PDF/JPG, &lt; 1 MB)</li>
          <li><strong>Category Cert:</strong> Valid caste/category certificate (PDF/JPG, &lt; 500 KB)</li>
          <li><strong>PwD Cert:</strong> Disability certificate from govt hospital (PDF/JPG, &lt; 500 KB)</li>
          <li><strong>Domicile:</strong> Bihar domicile certificate (PDF/JPG, &lt; 500 KB)</li>
        </ul>
      </AlertBox>

      <DocumentUpload
        label="Passport Photo *"
        field="photoFile"
        file={formData.photoFile}
        onChange={handleFileChange}
        accept="image/*"
        maxSize={200}
        required
        error={errors.photoFile}
      />

      <DocumentUpload
        label="Signature *"
        field="signatureFile"
        file={formData.signatureFile}
        onChange={handleFileChange}
        accept="image/*"
        maxSize={100}
        required
        error={errors.signatureFile}
      />

      <DocumentUpload
        label="ID Proof (Aadhaar/Voter/PAN) *"
        field="idProofFile"
        file={formData.idProofFile}
        onChange={handleFileChange}
        accept=".pdf,.jpg,.jpeg,.png"
        maxSize={500}
        required
        error={errors.idProofFile}
      />

      <DocumentUpload
        label="12th/Diploma Marksheet *"
        field="marksheetFile"
        file={formData.marksheetFile}
        onChange={handleFileChange}
        accept=".pdf,.jpg,.jpeg,.png"
        maxSize={1024}
        required
        error={errors.marksheetFile}
      />

      {['SC', 'ST', 'OBC', 'EWS'].includes(formData.category) && (
        <DocumentUpload
          label="Category Certificate *"
          field="categoryCertFile"
          file={formData.categoryCertFile}
          onChange={handleFileChange}
          accept=".pdf,.jpg,.jpeg,.png"
          maxSize={500}
          required
          error={errors.categoryCertFile}
        />
      )}

      {formData.category === 'PWD' && (
        <DocumentUpload
          label="PwD Certificate *"
          field="pwdCertFile"
          file={formData.pwdCertFile}
          onChange={handleFileChange}
          accept=".pdf,.jpg,.jpeg,.png"
          maxSize={500}
          required
          error={errors.pwdCertFile}
        />
      )}

      <DocumentUpload
        label="Bihar Domicile Certificate *"
        field="domicileCertFile"
        file={formData.domicileCertFile}
        onChange={handleFileChange}
        accept=".pdf,.jpg,.jpeg,.png"
        maxSize={500}
        required
        error={errors.domicileCertFile}
      />
    </div>
  );

  const renderPayment = () => (
    <div className="space-y-6">
      <AlertBox type="info" title="Application Fee">
        <div className="text-center py-4">
          <p className="text-3xl font-black text-black">₹{getFeeAmount()}</p>
          <p className="text-black/60 mt-1">
            {categories.find(c => c.value === formData.category)?.label} Category
          </p>
        </div>
        <p className="text-sm text-black/50 text-center mt-2">
          Payment via UPI, Net Banking, Credit/Debit Card, or Wallet
        </p>
      </AlertBox>

      {formData.paymentStatus === 'PAID' ? (
        <div className="p-6 bg-emerald-50 border border-emerald-200 rounded-2xl text-center">
          <div className="w-16 h-16 rounded-full bg-emerald-100 flex items-center justify-center mx-auto mb-4 text-emerald-600 text-3xl">✓</div>
          <h3 className="text-lg font-bold text-emerald-800">Payment Successful!</h3>
          <p className="text-emerald-600 mt-1">Transaction ID: {formData.paymentId}</p>
          <p className="text-sm text-emerald-500 mt-2">You can now proceed to review and submit your application.</p>
        </div>
      ) : (
        <button
          onClick={initiatePayment}
          disabled={loading}
          className="w-full py-4 px-6 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-lg transition-all shadow-lg shadow-blue-600/20 disabled:opacity-50 flex items-center justify-center gap-3"
        >
          <span className="text-2xl">💳</span>
          <span>Pay ₹{getFeeAmount()} Now</span>
        </button>
      )}

      {errors.payment && <ErrorText className="text-center">{errors.payment}</ErrorText>}
    </div>
  );

  const renderReview = () => (
    <div className="space-y-6 max-w-3xl mx-auto">
      <AlertBox type="warning" title="Final Declaration">
        <p className="text-sm text-black/70">
          I hereby declare that all information provided is true and correct to the best of my knowledge.
          I understand that any false information may lead to cancellation of my candidature.
          I have read and understood the exam guidelines and proctoring rules.
        </p>
      </AlertBox>

      <ReviewSection title="Personal Details" icon="👤" items={[
        { label: 'Full Name', value: formData.fullName },
        { label: 'Email', value: formData.email },
        { label: 'Mobile', value: formData.mobile },
        { label: 'Date of Birth', value: formData.dob },
        { label: 'Gender', value: formData.gender === 'M' ? 'Male' : formData.gender === 'F' ? 'Female' : 'Other' },
        { label: 'Category', value: categories.find(c => c.value === formData.category)?.label || formData.category },
        { label: 'PwD %', value: formData.pwdPercentage || 'N/A' }
      ]} />

      <ReviewSection title="Academic Details" icon="📚" items={[
        { label: 'Qualifying Exam', value: formData.qualifyingExam },
        { label: 'Board/University', value: formData.boardUniversity },
        { label: 'Passing Year', value: formData.passingYear },
        { label: 'Roll Number', value: formData.rollNumber },
        { label: 'Total Marks', value: formData.totalMarks },
        { label: 'Marks Obtained', value: formData.marksObtained },
        { label: 'Percentage', value: formData.percentage + '%' },
        { label: 'Physics', value: formData.physicsMarks },
        { label: 'Chemistry', value: formData.chemistryMarks },
        { label: 'Mathematics', value: formData.mathematicsMarks }
      ]} />

      <ReviewSection title="Center Preferences" icon="📍" items={[
        { label: '1st Choice', value: centers.find(c => c.id === formData.centerPreference1)?.name || formData.centerPreference1 },
        { label: '2nd Choice', value: centers.find(c => c.id === formData.centerPreference2)?.name || formData.centerPreference2 },
        { label: '3rd Choice', value: centers.find(c => c.id === formData.centerPreference3)?.name || formData.centerPreference3 },
        { label: 'Shift', value: formData.shiftPreference === 'morning' ? 'Morning (9:00 AM)' : 'Afternoon (2:00 PM)' }
      ]} />

      <ReviewSection title="Documents" icon="📄" items={[
        { label: 'Photo', value: formData.photoFile ? `${formData.photoFile.name} (${(formData.photoFile.size/1024).toFixed(1)} KB)` : 'Not uploaded' },
        { label: 'Signature', value: formData.signatureFile ? `${formData.signatureFile.name} (${(formData.signatureFile.size/1024).toFixed(1)} KB)` : 'Not uploaded' },
        { label: 'ID Proof', value: formData.idProofFile ? formData.idProofFile.name : 'Not uploaded' },
        { label: 'Marksheet', value: formData.marksheetFile ? formData.marksheetFile.name : 'Not uploaded' },
        { label: 'Category Cert', value: formData.categoryCertFile ? formData.categoryCertFile.name : 'Not required' },
        { label: 'PwD Cert', value: formData.pwdCertFile ? formData.pwdCertFile.name : 'Not required' },
        { label: 'Domicile Cert', value: formData.domicileCertFile ? formData.domicileCertFile.name : 'Not uploaded' }
      ]} />

      <ReviewSection title="Payment" icon="💳" items={[
        { label: 'Fee Amount', value: `₹${getFeeAmount()}` },
        { label: 'Status', value: formData.paymentStatus === 'PAID' ? 'Paid ✓' : 'Pending' },
        { label: 'Transaction ID', value: formData.paymentId || 'N/A' }
      ]} />

      <div className="flex items-center gap-3 p-4 bg-white rounded-xl">
        <input
          type="checkbox"
          id="declaration"
          required
          className="w-5 h-5 text-blue-600 border-black/30 rounded focus:ring-blue-500"
        />
        <label htmlFor="declaration" className="text-sm text-black/70 cursor-pointer">
          I agree to the above declaration and confirm all information is correct.
        </label>
      </div>

      <button
        onClick={handleSubmit}
        disabled={loading || !(document.getElementById('declaration') as HTMLInputElement | null)?.checked}
        className="w-full py-4 px-6 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-lg transition-all shadow-lg shadow-emerald-600/20 disabled:opacity-50 flex items-center justify-center gap-3"
      >
        {loading ? (
          <>
            <span className="animate-spin">⏳</span>
            <span>Submitting Application...</span>
          </>
        ) : (
          <>
            <span className="text-2xl">✅</span>
            <span>Submit Application</span>
          </>
        )}
      </button>
    </div>
  );

  // Success Screen
  if (submitted) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-md bg-white border border-black/20 p-8 rounded-2xl shadow-xl text-center">
          <div className="w-24 h-24 rounded-full bg-emerald-100 flex items-center justify-center mx-auto mb-6 text-emerald-600 text-4xl">✅</div>
          <h1 className="text-2xl font-bold text-black mb-2">Application Submitted Successfully!</h1>
          <p className="text-black/60 mb-6">Your BPTPIA B.Tech Entrance Exam application has been received.</p>

          <div className="p-4 bg-blue-50 border border-blue-200 rounded-xl mb-6 text-left">
            <p className="font-semibold text-blue-800 mb-2">Your Form Number:</p>
            <p className="text-2xl font-black text-blue-600 tracking-wider">{formNumber}</p>
            <p className="text-sm text-blue-600 mt-2">Save this number for all future references.</p>
          </div>

          <div className="space-y-3 text-sm text-black/60">
            <p>📧 Confirmation email sent to <strong>{formData.email}</strong></p>
            <p>📱 SMS sent to <strong>{formData.mobile}</strong></p>
            <p>🎫 Admit card will be available for download from <strong>1st August 2025</strong></p>
          </div>

          <div className="mt-8 flex gap-3">
            <Link href="/auth/login" className="flex-1 py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold transition-all">
              Login to Dashboard
            </Link>
            <Link href="/" className="flex-1 py-3 px-4 rounded-xl border border-black/30 hover:bg-white text-black/70 font-semibold transition-all">
              Back to Home
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white">
      {/* Progress Header */}
      <header className="bg-white border-b border-black/20 sticky top-0 z-40">
        <div className="max-w-4xl mx-auto px-4 py-4">
          {/* Progress Steps */}
          <div className="flex items-center justify-between mb-4">
            {steps.map((step, index) => (
              <div key={step.key} className="flex flex-col items-center flex-1 relative">
                <div className={`relative w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm z-10 transition-all ${
                  index < currentStep
                    ? 'bg-emerald-600 text-white'
                    : index === currentStep
                      ? 'bg-blue-600 text-white ring-4 ring-blue-100'
                      : 'bg-white text-black/40'
                }`}>
                  {index < currentStep ? '✓' : step.icon}
                </div>
                <div className={`absolute top-5 left-1/2 -translate-x-1/2 w-full h-1.5 z-0 ${index < steps.length - 1 ? '' : 'hidden'} ${
                  index < currentStep ? 'bg-emerald-500' : 'bg-black/20'
                }`} />
                <span className={`text-xs font-medium mt-2 text-center w-24 ${index <= currentStep ? 'text-black' : 'text-black/40'}`}>
                  {step.label}
                </span>
              </div>
            ))}
          </div>

          {/* Current Step Info */}
          <div className="p-4 bg-white rounded-xl">
            <h2 className="font-bold text-black">{steps[currentStep].label}</h2>
            <p className="text-sm text-black/60">{steps[currentStep].description}</p>
          </div>
        </div>
      </header>

      {/* Form Content */}
      <main className="max-w-4xl mx-auto px-4 py-8">
        <form onSubmit={e => { e.preventDefault(); handleNext(); }} className="space-y-6">
          <div className="p-6 bg-white border border-black/20 rounded-2xl shadow-sm">
            {renderStep()}
          </div>

          {/* Navigation Buttons */}
          <div className="flex justify-between">
            <button
              type="button"
              onClick={handleBack}
              disabled={currentStep === 0}
              className="px-6 py-3 rounded-xl border border-black/30 hover:bg-white text-black/70 font-semibold transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              ← Previous
            </button>

            {currentStep < steps.length - 1 ? (
              <button
                type="submit"
                disabled={loading}
                className="px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold transition-all shadow-lg shadow-blue-600/20 disabled:opacity-50"
              >
                Next →
              </button>
            ) : null}
          </div>
        </form>
      </main>
    </div>
  );
}

// ============ HELPER COMPONENTS ============

function FormField({ label, required, children, className = '' }: any) {
  return (
    <div className={className}>
      <label className="block text-sm font-semibold text-black/70 mb-1.5 flex items-center gap-1">
        {label}
        {required && <span className="text-rose-500">*</span>}
      </label>
      {children}
    </div>
  );
}

function ErrorText({ children }: any) {
  return <p className="text-rose-600 text-sm mt-1 flex items-center gap-1">⚠ {children}</p>;
}

function AlertBox({ type, title, children }: { type: 'info' | 'warning' | 'error' | 'success'; title: string; children: React.ReactNode }) {
  const styles: Record<'info' | 'warning' | 'error' | 'success', string> = {
    info: 'bg-blue-50 border-blue-200 text-blue-800',
    warning: 'bg-amber-50 border-amber-200 text-amber-800',
    error: 'bg-rose-50 border-rose-200 text-rose-800',
    success: 'bg-emerald-50 border-emerald-200 text-emerald-800'
  };
  const icons: Record<'info' | 'warning' | 'error' | 'success', string> = { info: 'ℹ️', warning: '⚠️', error: '❌', success: '✅' };

  return (
    <div className={`p-4 rounded-xl border ${styles[type]}`}>
      <div className="flex items-start gap-3">
        <span className="text-lg">{icons[type]}</span>
        <div className="flex-1">
          <h4 className="font-semibold mb-1">{title}</h4>
          <div className="text-sm">{children}</div>
        </div>
      </div>
    </div>
  );
}

function DocumentUpload({ label, field, file, onChange, accept, maxSize, required, error }: any) {
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    if (file) {
      const url = URL.createObjectURL(file);
      setPreview(url);
      return () => URL.revokeObjectURL(url);
    } else {
      setPreview(null);
    }
  }, [file]);

  const handleClick = () => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = (e) => {
      const f = (e.target as HTMLInputElement).files?.[0];
      if (f) {
        if (f.size > maxSize * 1024) {
          alert(`File size must be less than ${maxSize} KB`);
          return;
        }
        onChange(field, f);
      }
    };
    input.click();
  };

  const handleRemove = () => {
    onChange(field, null);
  };

  return (
    <div className={`p-4 rounded-xl border-2 border-dashed transition-all ${file ? 'border-emerald-300 bg-emerald-50' : 'border-black/20 hover:border-blue-300'}`}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4 flex-1 min-w-0">
          <label className="cursor-pointer flex items-center gap-3 min-w-0" onClick={handleClick}>
            {preview && accept.startsWith('image') ? (
              <img src={preview} alt="Preview" className="w-16 h-16 rounded-xl object-cover border border-black/20" />
            ) : file ? (
              <div className="w-16 h-16 rounded-xl bg-emerald-100 flex items-center justify-center text-emerald-600 text-2xl">✓</div>
            ) : (
              <div className="w-16 h-16 rounded-xl bg-white flex items-center justify-center text-black/40 text-2xl">📎</div>
            )}
            <div className="min-w-0">
              <p className="font-medium text-black truncate">{label} {required && <span className="text-rose-500">*</span>}</p>
              <p className="text-sm text-black/50 truncate">
                {file ? `${file.name} • ${(file.size/1024).toFixed(1)} KB` : `Click to upload (${accept}) • Max ${maxSize} KB`}
              </p>
            </div>
          </label>

          {file && (
            <button type="button" onClick={handleRemove} className="p-2 text-rose-500 hover:bg-rose-50 rounded-lg transition-colors" title="Remove">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          )}
        </div>
      </div>
      {error && <ErrorText className="mt-2">{error}</ErrorText>}
    </div>
  );
}

function ReviewSection({ title, icon, items }: any) {
  return (
    <div className="p-4 bg-white border border-black/20 rounded-xl">
      <h4 className="flex items-center gap-2 font-semibold text-black mb-3">
        <span className="text-lg">{icon}</span>
        {title}
      </h4>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {items.map((item: any, index: number) => (
          <div key={index} className="flex justify-between py-1.5 border-b border-black/10 last:border-0">
            <span className="text-sm text-black/50">{item.label}</span>
            <span className="text-sm font-medium text-black text-right">{item.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

// Extend Window for Razorpay
declare global {
  interface Window {
    Razorpay: any;
  }
}

function ExamRegistrationPageWrapper() {
  return (
    <Suspense fallback={<div className="min-h-screen flex items-center justify-center">Loading...</div>}>
      <ExamRegistrationMode />
    </Suspense>
  );
}

function ExamRegistrationMode() {
  const params = useSearchParams();
  if (params.get('mode') === 'offline' || params.get('payment_id')) return <ExamRegistrationPage />;

  return (
    <main className="mx-auto max-w-xl space-y-5 px-6 py-12">
      <h1 className="text-3xl font-bold">Exam registration</h1>
      <p className="text-slate-600">Choose an online exam to view its schedule and registration details.</p>
      <Link href="/exams" className="inline-flex rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white">
        Browse online exams
      </Link>
      <details className="rounded-xl border border-slate-200 p-4">
        <summary className="cursor-pointer font-semibold">Offline test centre option</summary>
        <Link href="/auth/register/exam?mode=offline" className="mt-3 inline-block text-indigo-700 underline">
          Apply for an exam at a test centre
        </Link>
      </details>
    </main>
  );
}

export default ExamRegistrationPageWrapper;
