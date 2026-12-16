'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { lmsApi } from '@/services/api';
import Link from 'next/link';

interface AdmitCard {
  id: string;
  admitCardNumber: string;
  rollNumber: string;
  examName: string;
  examDate: string;
  shiftName: string;
  reportingTime: string;
  gateClosingTime: string;
  examStartTime: string;
  examEndTime: string;
  centerName: string;
  centerAddress: string;
  centerCode: string;
  candidateName: string;
  candidatePhotoUrl: string;
  candidateSignatureUrl: string;
  fatherName: string;
  motherName: string;
  category: string;
  dob: string;
  gender: string;
  barcodeData: string;
  qrCodeData: string;
  qrCodeUrl: string;
  isDownloaded: boolean;
  downloadedAt: string | null;
  downloadCount: number;
  formId: string;
}

export default function StudentAdmitCardPage() {
  const router = useRouter();
  const [admitCard, setAdmitCard] = useState<AdmitCard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [openingExam, setOpeningExam] = useState(false);
  const [examError, setExamError] = useState('');

  useEffect(() => {
    loadAdmitCard();
  }, []);

  const loadAdmitCard = async () => {
    try {
      const res = await lmsApi.getMyAdmitCard();
      if (res.success && res.data) {
        // The API returns the database column names.
        setAdmitCard(Object.fromEntries(Object.entries(res.data).map(([key, value]) =>
          [key.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase()), value])) as unknown as AdmitCard);
      } else {
        setError(res.error || 'Admit card not found');
      }
    } catch (e: any) {
      setError(e.message || 'Failed to load admit card');
    } finally {
      setLoading(false);
    }
  };

  const handleOpenExam = async () => {
    setOpeningExam(true);
    setExamError('');
    try {
      const { data } = await lmsApi.getMyOnlineExam();
      router.push(`/student/exam/pre-check?token=${encodeURIComponent(data.session_token ?? data.sessionToken)}`);
    } catch (e: any) {
      setExamError(e.message || 'Could not open the online exam');
      setOpeningExam(false);
    }
  };

  const handleDownload = async () => {
    if (!admitCard) return;
    setGeneratingPdf(true);
    try {
      // Call backend to mark as downloaded
      await lmsApi.markAdmitCardDownloaded(admitCard.id);

      // Generate PDF using browser print
      const printWindow = window.open('', '_blank');
      if (printWindow) {
        printWindow.document.write(generateAdmitCardHTML(admitCard));
        printWindow.document.close();
        printWindow.focus();
        printWindow.onafterprint = () => printWindow.close();
        printWindow.print();
      }

      // Reload to update download status
      loadAdmitCard();
    } catch (e: any) {
      alert('Failed to download: ' + e.message);
    } finally {
      setGeneratingPdf(false);
    }
  };

  const generateAdmitCardHTML = (card: AdmitCard): string => {
    const examDate = new Date(card.examDate).toLocaleDateString('en-IN', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });

    return `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Admit Card - ${card.admitCardNumber}</title>
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          body { font-family: 'Arial', sans-serif; background: #f5f5f5; padding: 20px; }
          .admit-card {
            max-width: 800px;
            margin: 0 auto;
            background: white;
            border: 3px solid #1e40af;
            border-radius: 12px;
            overflow: hidden;
            box-shadow: 0 4px 20px rgba(0,0,0,0.1);
          }
          .header {
            background: linear-gradient(135deg, #1e40af 0%, #3b82f6 100%);
            color: white;
            padding: 24px;
            text-align: center;
            position: relative;
          }
          .header::before {
            content: '';
            position: absolute;
            top: -2px;
            left: -2px;
            right: -2px;
            height: 4px;
            background: linear-gradient(90deg, #fbbf24, #f59e0b, #fbbf24);
          }
          .logo { font-size: 28px; font-weight: 900; margin-bottom: 8px; letter-spacing: 1px; }
          .subtitle { font-size: 14px; opacity: 0.9; font-weight: 500; }
          .exam-title { font-size: 18px; font-weight: 700; margin-top: 12px; }
          .content { padding: 24px; }
          .row { display: flex; flex-wrap: wrap; margin-bottom: 16px; gap: 24px; }
          .field { flex: 1; min-width: 200px; }
          .field-label { font-size: 11px; text-transform: uppercase; color: #64748b; font-weight: 700; letter-spacing: 0.5px; margin-bottom: 4px; }
          .field-value { font-size: 14px; color: #1e293b; font-weight: 600; }
          .field-value.large { font-size: 16px; }
          .section-title {
            font-size: 12px;
            text-transform: uppercase;
            color: #1e40af;
            font-weight: 800;
            letter-spacing: 1px;
            margin: 20px 0 12px;
            padding-bottom: 8px;
            border-bottom: 2px solid #dbeafe;
          }
          .candidate-section { display: flex; gap: 24px; margin-bottom: 20px; }
          .photo-box {
            width: 120px;
            height: 150px;
            border: 2px solid #cbd5e1;
            border-radius: 8px;
            display: flex;
            align-items: center;
            justify-content: center;
            background: #f8fafc;
            flex-shrink: 0;
            overflow: hidden;
          }
          .photo-box img { width: 100%; height: 100%; object-fit: cover; }
          .signature-box {
            width: 180px;
            height: 60px;
            border: 2px dashed #cbd5e1;
            border-radius: 8px;
            display: flex;
            align-items: center;
            justify-content: center;
            background: #f8fafc;
            flex-shrink: 0;
            overflow: hidden;
          }
          .signature-box img { max-width: 100%; max-height: 100%; }
          .barcode-section {
            text-align: center;
            padding: 20px;
            background: #f8fafc;
            border-top: 2px solid #e2e8f0;
            border-bottom: 2px solid #e2e8f0;
            margin: 20px -24px;
          }
          .barcode { font-family: 'Courier New', monospace; font-size: 24px; font-weight: 900; letter-spacing: 4px; color: #1e293b; }
          .barcode-label { font-size: 11px; color: #64748b; margin-top: 4px; text-transform: uppercase; }
          .instructions {
            background: #fef3c7;
            border: 1px solid #fcd34d;
            border-radius: 8px;
            padding: 16px;
            margin-top: 20px;
          }
          .instructions-title { font-size: 12px; font-weight: 800; color: #92400e; margin-bottom: 8px; }
          .instructions-list { font-size: 12px; color: #78350f; line-height: 1.8; }
          .instructions-list li { margin-left: 16px; }
          .footer {
            text-align: center;
            padding: 16px;
            background: #f1f5f9;
            border-top: 1px solid #e2e8f0;
            font-size: 11px;
            color: #64748b;
          }
          .qr-code {
            width: 80px;
            height: 80px;
            margin: 0 auto 8px;
            border: 1px solid #e2e8f0;
            background: white;
            display: flex;
            align-items: center;
            justify-content: center;
          }
          @media print {
            body { background: white; padding: 0; }
            .admit-card { border: none; box-shadow: none; border-radius: 0; max-width: none; }
            .no-print { display: none !important; }
            @page { margin: 0; }
          }
        </style>
      </head>
      <body>
        <div class="admit-card">
          <div class="header">
            <div class="logo">BPTPIA</div>
            <div class="subtitle">Bihar Private Technical & Professional Institutions Association</div>
            <div class="exam-title">B.TECH ENTRANCE EXAMINATION 2025</div>
            <div class="subtitle" style="margin-top: 8px;">ADMIT CARD / HALL TICKET</div>
          </div>

          <div class="content">
            <!-- Candidate Info with Photo -->
            <div class="candidate-section">
              <div class="field" style="flex: 2;">
                <div class="field-label">Candidate Name</div>
                <div class="field-value large">${card.candidateName}</div>
                <div class="field-label" style="margin-top: 8px;">Father's Name</div>
                <div class="field-value">${card.fatherName}</div>
                <div class="field-label" style="margin-top: 8px;">Mother's Name</div>
                <div class="field-value">${card.motherName}</div>
              </div>
              <div style="display: flex; flex-direction: column; gap: 12px;">
                <div class="photo-box" id="photoBox">
                  ${card.candidatePhotoUrl ? `<img src="${card.candidatePhotoUrl}" alt="Candidate Photo" />` : '<span style="color:#94a3b8;font-size:12px;">PHOTO</span>'}
                </div>
                <div class="signature-box" id="sigBox">
                  ${card.candidateSignatureUrl ? `<img src="${card.candidateSignatureUrl}" alt="Candidate Signature" />` : '<span style="color:#94a3b8;font-size:12px;">SIGNATURE</span>'}
                </div>
              </div>
            </div>

            <!-- Exam Details -->
            <div class="section-title">Examination Details</div>
            <div class="row">
              <div class="field">
                <div class="field-label">Exam Name</div>
                <div class="field-value">${card.examName}</div>
              </div>
              <div class="field">
                <div class="field-label">Exam Date</div>
                <div class="field-value">${examDate}</div>
              </div>
            </div>
            <div class="row">
              <div class="field">
                <div class="field-label">Shift</div>
                <div class="field-value">${card.shiftName}</div>
              </div>
              <div class="field">
                <div class="field-label">Reporting Time</div>
                <div class="field-value">${card.reportingTime}</div>
              </div>
            </div>
            <div class="row">
              <div class="field">
                <div class="field-label">Gate Closing Time</div>
                <div class="field-value">${card.gateClosingTime}</div>
              </div>
              <div class="field">
                <div class="field-label">Exam Duration</div>
                <div class="field-value">${card.examStartTime} - ${card.examEndTime}</div>
              </div>
            </div>

            <!-- Center Details -->
            <div class="section-title">Exam Center Details</div>
            <div class="row">
              <div class="field" style="flex: 2;">
                <div class="field-label">Center Name</div>
                <div class="field-value">${card.centerName}</div>
              </div>
              <div class="field">
                <div class="field-label">Center Code</div>
                <div class="field-value">${card.centerCode}</div>
              </div>
            </div>
            <div class="row">
              <div class="field" style="flex: 100%;">
                <div class="field-label">Center Address</div>
                <div class="field-value">${card.centerAddress}</div>
              </div>
            </div>

            <!-- Candidate Details -->
            <div class="section-title">Candidate Details</div>
            <div class="row">
              <div class="field">
                <div class="field-label">Roll Number</div>
                <div class="field-value large">${card.rollNumber}</div>
              </div>
              <div class="field">
                <div class="field-label">Admit Card No.</div>
                <div class="field-value">${card.admitCardNumber}</div>
              </div>
            </div>
            <div class="row">
              <div class="field">
                <div class="field-label">Date of Birth</div>
                <div class="field-value">${new Date(card.dob).toLocaleDateString('en-IN')}</div>
              </div>
              <div class="field">
                <div class="field-label">Gender</div>
                <div class="field-value">${card.gender === 'M' ? 'Male' : card.gender === 'F' ? 'Female' : 'Other'}</div>
              </div>
              <div class="field">
                <div class="field-label">Category</div>
                <div class="field-value">${card.category}</div>
              </div>
            </div>

            <!-- Barcode -->
            <div class="barcode-section">
              <div class="barcode">${card.barcodeData}</div>
              <div class="barcode-label">Barcode: ${card.barcodeData}</div>
            </div>

            <!-- QR Code -->
            <div style="text-align: center; margin: 20px 0;">
              <div class="qr-code" id="qrCode">
                ${card.qrCodeUrl ? `<img src="${card.qrCodeUrl}" alt="QR Code" style="width:100%;height:100%;" />` : '<span style="font-size:10px;color:#94a3b8;">QR CODE</span>'}
              </div>
              <div class="barcode-label">Scan to Verify</div>
            </div>

            <!-- Instructions -->
            <div class="instructions">
              <div class="instructions-title">IMPORTANT INSTRUCTIONS FOR CANDIDATES</div>
              <ul class="instructions-list">
                <li>Report to the exam center at least <strong>60 minutes</strong> before the exam start time.</li>
                <li>Gate closes <strong>15 minutes</strong> before exam start. No entry after gate closing time.</li>
                <li>Carry this admit card (printed copy) along with a <strong>valid original photo ID proof</strong> (Aadhaar/Voter ID/PAN/Driving License).</li>
                <li>Electronic devices (mobile, smart watch, calculator, Bluetooth devices) are <strong>strictly prohibited</strong> inside the exam hall.</li>
                <li>This exam is <strong>AI-proctored</strong>. Camera must remain ON with face clearly visible throughout the exam.</li>
                <li><strong>3 proctoring violations</strong> (face not detected, tab switching, multiple faces, etc.) will result in <strong>automatic submission</strong> of your exam.</li>
                <li>Do not fold, mutilate, or tamper with this admit card.</li>
                <li>Keep this admit card safe until the admission process is complete.</li>
              </ul>
            </div>

            <div class="footer">
              <p><strong>BPTPIA B.Tech Entrance Examination 2025</strong> | This is a computer-generated admit card. No signature required.</p>
              <p>For queries: support@bptpia.org | Helpline: 1800-XXX-XXXX</p>
              <p style="margin-top: 8px;">Downloaded on: ${new Date().toLocaleString('en-IN')} | Download Count: ${card.downloadCount + 1}</p>
            </div>
          </div>
        </div>

        <script>
          window.onload = function() {
            setTimeout(function() { window.print(); }, 500);
          };
        </script>
      </body>
      </html>
    `;
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-white flex items-center justify-center text-black">
        <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-blue-600 mr-3"></div>
        Loading admit card...
      </div>
    );
  }

  if (error || !admitCard) {
    return (
      <div className="min-h-screen bg-white flex flex-col items-center justify-center p-6 text-center">
        <div className="p-8 bg-white rounded-2xl border border-black/20 max-w-md shadow-sm">
          <div className="text-6xl mb-4">🎫</div>
          <h2 className="text-xl font-bold text-black mb-2">Admit Card Not Available</h2>
          <p className="text-black/70 text-sm mb-6">
            {error || 'Your admit card has not been generated yet. Admit cards are typically available 7-10 days before the exam date.'}
          </p>
          <div className="space-y-3 text-sm text-black/70">
            <p>Please check:</p>
            <ul className="list-disc list-inside text-left max-w-xs mx-auto space-y-1">
              <li>Your application status is <strong>CONFIRMED</strong></li>
              <li>Payment is completed</li>
              <li>Admit card generation has started (check notifications)</li>
            </ul>
          </div>
          <Link
            href="/student/dashboard"
            className="mt-6 inline-block px-5 py-2.5 rounded-xl text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 transition-all shadow-lg shadow-blue-600/20"
          >
            Back to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  const examDate = new Date(admitCard.examDate);
  const isExamNear = examDate.getTime() - Date.now() < 7 * 24 * 60 * 60 * 1000;
  const isExamPast = examDate.getTime() + 24 * 60 * 60 * 1000 < Date.now();

  return (
    <div className="min-h-screen bg-white py-8">
      <div className="max-w-4xl mx-auto px-4">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <Link
              href="/student/dashboard"
              className="text-xs font-semibold text-black/70 hover:text-black transition-colors mb-2 inline-block"
            >
              ← Back to Dashboard
            </Link>
            <h1 className="text-2xl font-bold text-black">Admit Card</h1>
            <p className="text-black/70 text-sm mt-1">BPTPIA B.Tech Entrance Examination 2025</p>
          </div>
          <div className="flex gap-3">
            <button
              onClick={handleDownload}
              disabled={generatingPdf}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-all shadow-lg shadow-emerald-600/20 disabled:opacity-50 flex items-center gap-2"
            >
              {generatingPdf ? (
                <>
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                  Generating...
                </>
              ) : (
                <>
                  <span className="text-lg">⬇️</span>
                  Download PDF
                </>
              )}
            </button>
          </div>
        </div>

        {/* Status Badge */}
        <div className={`mb-6 p-4 rounded-xl ${isExamPast ? 'bg-white border border-black/20' : isExamNear ? 'bg-amber-50 border border-amber-200' : 'bg-emerald-50 border border-emerald-200'}`}>
          <div className="flex items-center gap-3">
            <div className={`w-8 h-8 rounded-full flex items-center justify-center ${isExamPast ? 'bg-black/20' : isExamNear ? 'bg-amber-100' : 'bg-emerald-100'}`}>
              {isExamPast ? '✅' : isExamNear ? '⏰' : '📅'}
            </div>
            <div>
              <p className={`font-semibold ${isExamPast ? 'text-black/70' : isExamNear ? 'text-amber-800' : 'text-emerald-800'}`}>
                {isExamPast
                  ? 'Exam Completed'
                  : isExamNear
                    ? `Exam in ${Math.ceil((examDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24))} days`
                    : 'Exam Scheduled'}
              </p>
              <p className={`text-sm ${isExamPast ? 'text-black/50' : isExamNear ? 'text-amber-600' : 'text-emerald-600'}`}>
                {examDate.toLocaleDateString('en-IN', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
                {isExamNear && ` • Reporting: ${admitCard.reportingTime} • Gate Closes: ${admitCard.gateClosingTime}`}
              </p>
            </div>
          </div>
        </div>

        {/* Admit Card Preview */}
        <div className="bg-white border-2 border-blue-600 rounded-2xl overflow-hidden shadow-xl">
          {/* Header */}
          <div className="bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 p-6 text-center relative">
            <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-amber-400 via-amber-500 to-amber-400" />
            <div className="relative z-10">
              <div className="text-2xl font-black text-white tracking-wider mb-2">BPTPIA</div>
              <div className="text-blue-100 text-sm font-medium mb-2">Bihar Private Technical &amp; Professional Institutions Association</div>
              <div className="text-white text-lg font-bold">ADMIT CARD / HALL TICKET</div>
              <div className="text-blue-100 text-xs mt-1">B.Tech Entrance Examination 2025</div>
            </div>
          </div>

          <div className="p-6">
            {/* Candidate Section with Photo */}
            <div className="flex flex-col md:flex-row gap-6 mb-6 p-4 bg-black/5 rounded-xl">
              <div className="md:w-1/3 flex-shrink-0 flex items-center justify-center md:justify-end">
                <div className="relative w-28 h-36 bg-white border-2 border-black/20 rounded-lg overflow-hidden shadow-sm">
                  {admitCard.candidatePhotoUrl ? (
                    <img src={admitCard.candidatePhotoUrl} alt="Candidate Photo" className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-white text-black/50 text-xs font-medium">PHOTO</div>
                  )}
                  <div className="absolute -bottom-2 -right-2 w-6 h-6 bg-emerald-500 rounded-full border-2 border-white flex items-center justify-center text-white text-xs font-bold">✓</div>
                </div>
              </div>

              <div className="flex-1">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-xs font-bold text-black/70 uppercase tracking-wider">Candidate Name</p>
                    <p className="text-lg font-black text-black">{admitCard.candidateName}</p>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-black/70 uppercase tracking-wider">Admit Card No.</p>
                    <p className="text-lg font-mono font-bold text-blue-600">{admitCard.admitCardNumber}</p>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-black/70 uppercase tracking-wider">Roll Number</p>
                    <p className="text-lg font-mono font-bold text-black">{admitCard.rollNumber}</p>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-black/70 uppercase tracking-wider">Category</p>
                    <p className="text-lg font-bold text-black">{admitCard.category}</p>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-black/70 uppercase tracking-wider">Date of Birth</p>
                    <p className="text-base font-medium text-black/70">{new Date(admitCard.dob).toLocaleDateString('en-IN')}</p>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-black/70 uppercase tracking-wider">Gender</p>
                    <p className="text-base font-medium text-black/70">{admitCard.gender === 'M' ? 'Male' : admitCard.gender === 'F' ? 'Female' : 'Other'}</p>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-black/70 uppercase tracking-wider">Father's Name</p>
                    <p className="text-base font-medium text-black/70">{admitCard.fatherName}</p>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-black/70 uppercase tracking-wider">Mother's Name</p>
                    <p className="text-base font-medium text-black/70">{admitCard.motherName}</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Exam Details */}
            <div className="mb-6">
              <h3 className="text-xs font-bold text-blue-600 uppercase tracking-wider mb-4 border-b-2 border-blue-100 pb-2 flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-blue-600"></span>
                Examination Details
              </h3>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="p-4 bg-blue-50 rounded-xl">
                  <p className="text-xs font-semibold text-black/70 uppercase tracking-wider">Exam Name</p>
                  <p className="text-base font-bold text-black mt-1">{admitCard.examName}</p>
                </div>
                <div className="p-4 bg-blue-50 rounded-xl">
                  <p className="text-xs font-semibold text-black/70 uppercase tracking-wider">Exam Date</p>
                  <p className="text-base font-bold text-black mt-1">{examDate.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</p>
                </div>
                <div className="p-4 bg-blue-50 rounded-xl">
                  <p className="text-xs font-semibold text-black/70 uppercase tracking-wider">Shift</p>
                  <p className="text-base font-bold text-black mt-1">{admitCard.shiftName}</p>
                </div>
                <div className="p-4 bg-blue-50 rounded-xl">
                  <p className="text-xs font-semibold text-black/70 uppercase tracking-wider">Duration</p>
                  <p className="text-base font-bold text-black mt-1">{admitCard.examStartTime} - {admitCard.examEndTime}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mt-4">
                <div className="p-4 bg-amber-50 rounded-xl">
                  <p className="text-xs font-semibold text-black/70 uppercase tracking-wider">Reporting Time</p>
                  <p className="text-base font-bold text-amber-700 mt-1">{admitCard.reportingTime}</p>
                </div>
                <div className="p-4 bg-rose-50 rounded-xl">
                  <p className="text-xs font-semibold text-black/70 uppercase tracking-wider">Gate Closes</p>
                  <p className="text-base font-bold text-rose-700 mt-1">{admitCard.gateClosingTime}</p>
                </div>
              </div>
            </div>

            {/* Center Details */}
            <div className="mb-6">
              <h3 className="text-xs font-bold text-emerald-600 uppercase tracking-wider mb-4 border-b-2 border-emerald-100 pb-2 flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-600"></span>
                Exam Center Details
              </h3>
              <div className="p-4 bg-emerald-50 rounded-xl">
                <div className="flex items-center gap-2 mb-2">
                  <span className="px-2 py-1 text-xs font-bold bg-emerald-100 text-emerald-700 rounded">{admitCard.centerCode}</span>
                  <span className="text-lg font-bold text-black">{admitCard.centerName}</span>
                </div>
                <p className="text-black/70 text-sm">{admitCard.centerAddress}</p>
              </div>
            </div>

            {/* Barcode & QR */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
              <div className="p-4 bg-black/5 rounded-xl text-center">
                <p className="text-xs font-semibold text-black/70 uppercase tracking-wider mb-2">Barcode</p>
                <div className="font-mono text-xl font-bold text-black tracking-widest bg-white px-4 py-3 rounded-lg border border-black/20">
                  {admitCard.barcodeData}
                </div>
              </div>
              <div className="p-4 bg-black/5 rounded-xl text-center">
                <p className="text-xs font-semibold text-black/70 uppercase tracking-wider mb-2">QR Code (Verification)</p>
                <div className="w-32 h-32 mx-auto bg-white rounded-lg border border-black/20 flex items-center justify-center p-2">
                  {admitCard.qrCodeUrl ? (
                    <img src={admitCard.qrCodeUrl} alt="QR Code" className="w-full h-full" />
                  ) : (
                    <div className="text-black/50 text-xs">QR CODE</div>
                  )}
                </div>
                <p className="text-xs text-black/70 mt-2">Scan to verify authenticity</p>
              </div>
            </div>

            {/* Signature */}
            <div className="mb-6">
              <h3 className="text-xs font-bold text-black uppercase tracking-wider mb-4 border-b-2 border-black/10 pb-2">Candidate Signature</h3>
              <div className="flex items-end gap-8">
                <div className="flex-1">
                  <div className="h-16 border-b-2 border-black/30 mb-2">
                    {admitCard.candidateSignatureUrl ? (
                      <img src={admitCard.candidateSignatureUrl} alt="Signature" className="h-full max-w-xs" />
                    ) : (
                      <div className="h-full flex items-end justify-center text-black/30 italic text-sm">(Signature)</div>
                    )}
                  </div>
                  <p className="text-xs text-black/70 text-center">Candidate Signature (at exam center)</p>
                </div>
                <div className="flex-1">
                  <div className="h-16 border-b-2 border-black/30 mb-2"></div>
                  <p className="text-xs text-black/70 text-center">Invigilator Signature</p>
                </div>
              </div>
            </div>

            {/* Instructions */}
            <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl">
              <h4 className="text-xs font-bold text-amber-800 uppercase tracking-wider mb-3 flex items-center gap-2">
                <span className="text-lg">⚠️</span>
                Important Instructions
              </h4>
              <ul className="space-y-2 text-sm text-amber-900">
                <li className="flex items-start gap-2"><span className="text-amber-600">•</span> Report <strong>60 minutes before</strong> exam start. Gate closes <strong>15 minutes before</strong>.</li>
                <li className="flex items-start gap-2"><span className="text-amber-600">•</span> Carry <strong>printed admit card</strong> + <strong>original photo ID</strong> (Aadhaar/Voter/PAN/DL).</li>
                <li className="flex items-start gap-2"><span className="text-amber-600">•</span> <strong>No electronic devices</strong> (mobile, smartwatch, calculator, Bluetooth) inside exam hall.</li>
                <li className="flex items-start gap-2"><span className="text-amber-600">•</span> <strong>AI Proctoring Active:</strong> Camera ON, face visible always. <strong>3 violations = Auto-submit.</strong></li>
                <li className="flex items-start gap-2"><span className="text-amber-600">•</span> Do not fold, mutilate, or tamper with this admit card. Keep until admission complete.</li>
              </ul>
            </div>

            {/* Footer */}
            <div className="mt-6 pt-4 border-t border-black/20 text-center text-xs text-black/50">
              <p className="font-medium text-black">BPTPIA B.Tech Entrance Examination 2025</p>
              <p>Computer-generated admit card. No signature required for download.</p>
              <p className="mt-2">Downloaded: {new Date().toLocaleString('en-IN')} | Count: {admitCard.downloadCount + 1}</p>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="mt-6 flex flex-wrap gap-3 justify-center">
          <button
            onClick={handleDownload}
            disabled={generatingPdf}
            className="px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold transition-all shadow-lg shadow-emerald-600/20 disabled:opacity-50 flex items-center gap-2"
          >
            {generatingPdf ? (
              <>
                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                Generating PDF...
              </>
            ) : (
              <>
                <span className="text-xl">⬇️</span>
                Download & Print Admit Card
              </>
            )}
          </button>
          <button
            onClick={handleOpenExam}
            disabled={openingExam}
            className="px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold transition-all disabled:opacity-50"
          >
            {openingExam ? 'Opening…' : 'Go to Online Exam'}
          </button>
          <Link
            href="/student/exams"
            className="px-6 py-3 rounded-xl border border-black/20 hover:bg-white text-black font-semibold transition-all flex items-center gap-2"
          >
            <span className="text-xl">📝</span>
            View My Exams
          </Link>
        </div>

        {examError && <p role="alert" className="mt-3 text-center text-sm text-rose-700">{examError}</p>}

        {/* Exam Day Checklist */}
        <div className="mt-8 p-6 bg-white border border-black/20 rounded-2xl">
          <h3 className="text-lg font-bold text-black mb-4 flex items-center gap-2">
            <span className="text-xl">✅</span>
            Exam Day Checklist
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label className="flex items-center gap-3 p-3 bg-black/5 rounded-xl cursor-pointer hover:bg-white transition-colors">
              <input type="checkbox" className="w-5 h-5 text-blue-600 border-black/30 rounded focus:ring-blue-500" />
              <span className="text-sm text-black">Printed Admit Card (this page)</span>
            </label>
            <label className="flex items-center gap-3 p-3 bg-black/5 rounded-xl cursor-pointer hover:bg-white transition-colors">
              <input type="checkbox" className="w-5 h-5 text-blue-600 border-black/30 rounded focus:ring-blue-500" />
              <span className="text-sm text-black">Original Photo ID (Aadhaar/Voter/PAN/DL)</span>
            </label>
            <label className="flex items-center gap-3 p-3 bg-black/5 rounded-xl cursor-pointer hover:bg-white transition-colors">
              <input type="checkbox" className="w-5 h-5 text-blue-600 border-black/30 rounded focus:ring-blue-500" />
              <span className="text-sm text-black">2 Passport Photos (for attendance)</span>
            </label>
            <label className="flex items-center gap-3 p-3 bg-black/5 rounded-xl cursor-pointer hover:bg-white transition-colors">
              <input type="checkbox" className="w-5 h-5 text-blue-600 border-black/30 rounded focus:ring-blue-500" />
              <span className="text-sm text-black">Blue/Black Ballpoint Pen</span>
            </label>
            <label className="flex items-center gap-3 p-3 bg-black/5 rounded-xl cursor-pointer hover:bg-white transition-colors">
              <input type="checkbox" className="w-5 h-5 text-blue-600 border-black/30 rounded focus:ring-blue-500" />
              <span className="text-sm text-black">Transparent Water Bottle</span>
            </label>
            <label className="flex items-center gap-3 p-3 bg-black/5 rounded-xl cursor-pointer hover:bg-white transition-colors">
              <input type="checkbox" className="w-5 h-5 text-blue-600 border-black/30 rounded focus:ring-blue-500" />
              <span className="text-sm text-black">No Electronic Devices (leave at home)</span>
            </label>
          </div>
        </div>
      </div>
    </div>
  );
}

// Add API methods to lmsApi
declare module '@/services/api' {
  interface LmsApi {
    getMyAdmitCard: () => Promise<any>;
    markAdmitCardDownloaded: (admitCardId: string) => Promise<any>;
  }
}