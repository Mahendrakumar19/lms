export const API_URL = (process.env.NEXT_PUBLIC_BACKEND_URL || '/api').replace(/\/$/, '');
export function liveExamSocketUrl() {
  const base = process.env.NEXT_PUBLIC_WS_URL || API_URL;
  const url = new URL(base, window.location.origin);
  return `${url.origin}/live-exam`;
}

export type Certificate = { id: string; issuedAt: string; learnerName: string; courseTitle: string; organizationName: string };
type OtpPurpose = 'login' | 'register' | 'reset' | 'verify';

export async function fetchWithAuth(endpoint: string, options: RequestInit = {}) {
  const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
  const headers = new Headers(options.headers || {});

  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  if (typeof window !== 'undefined' && (/^\/exams\/live\//.test(endpoint) || /^\/exams\/modules\/[^/]+\/sessions\/[^/]+\/conduct$/.test(endpoint))) {
    const client = window as Window & { SafeExamBrowser?: { security?: { browserExamKey?: string } } };
    const proof = client.SafeExamBrowser?.security?.browserExamKey;
    if (proof && /^[a-f0-9]{64}$/i.test(proof)) {
      headers.set('X-NGLMS-SEB-Page-Hash', proof);
    }
  }

  const response = await fetch(`${API_URL}${endpoint}`, {
    ...options,
    headers
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw Object.assign(new Error(data.error || data.message || 'Network request failed'), { status: response.status });
  }
  return data;
}

// LMS API - Public/LMS endpoints
export const lmsApi = {
  registerOrganization: (data: { kind: 'business' | 'institution'; organizationName: string; slug: string; adminName: string; adminEmail: string; adminPassword: string }) =>
    fetchWithAuth('/onboarding/register-org', { method: 'POST', credentials: 'include', body: JSON.stringify(data) }),
  // Profile
  getProfile: () => fetchWithAuth('/auth/profile'),
  login: (data: { email: string; password: string }) => fetchWithAuth('/auth/login', { method: 'POST', body: JSON.stringify(data) }),
  register: (data: any) => fetchWithAuth('/auth/register', { method: 'POST', body: JSON.stringify(data) }),
  sendOtp: (data: { identifier: string; type: 'email' | 'mobile'; purpose: OtpPurpose }) => fetchWithAuth('/auth/send-otp', { method: 'POST', body: JSON.stringify(data) }),
  verifyOtp: (data: { identifier: string; otp: string; type: 'email' | 'mobile'; purpose: OtpPurpose }) => fetchWithAuth('/auth/verify-otp', { method: 'POST', body: JSON.stringify(data) }),
  forgotPassword: ({ email }: { email: string }) => fetchWithAuth('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) }),
  resetPassword: ({ email, otp, newPassword }: { email: string; otp: string; newPassword: string }) => fetchWithAuth('/auth/reset-password', { method: 'POST', body: JSON.stringify({ identifier: email, otp, newPassword }) }),

  // Courses
  getCourses: (includeUnpublished?: boolean) => {
    const params = includeUnpublished ? '?includeUnpublished=true' : '';
    return fetchWithAuth(`/lms/courses${params}`);
  },
  getCourseDetail: (id: string) => fetchWithAuth(`/lms/courses/${id}`),
  getCourseSections: (id: string) => fetchWithAuth(`/lms/courses/${id}/sections`),
  enrollWithCode: (courseId: string, accessCode: string) =>
    fetchWithAuth(`/lms/courses/${encodeURIComponent(courseId)}/enroll-with-code`, { method: 'POST', body: JSON.stringify({ accessCode }) }),
  setCourseAccessCode: (courseId: string, accessCode: string) =>
    fetchWithAuth(`/lms/courses/${encodeURIComponent(courseId)}/access-code`, { method: 'PATCH', body: JSON.stringify({ accessCode }) }),

  // Exams
  getExamModules: () => fetchWithAuth('/exams/modules'),
  getExamModule: (courseId: string) => fetchWithAuth(`/exams/modules/${courseId}`),
  getExamQuiz: (courseId: string, quizId: string) => fetchWithAuth(`/exams/modules/${courseId}/quiz/${quizId}`),
  submitExamQuiz: (courseId: string, quizId: string, answers: any, timeSpentSeconds: number, proctorData?: any) =>
    fetchWithAuth(`/exams/modules/${courseId}/quiz/${quizId}/submit`, {
      method: 'POST',
      body: JSON.stringify({ answers, timeSpentSeconds, proctorData })
    }),
  getStudentExamModules: () => fetchWithAuth('/exams/student/modules'),
  getExamSchedule: (courseId: string) => fetchWithAuth(`/exams/modules/${courseId}/schedule`),
  getExamSessions: (courseId: string, signal?: AbortSignal) => fetchWithAuth(`/exams/modules/${encodeURIComponent(courseId)}/sessions`, { signal }),
  getLiveExamSession: (courseId: string, sessionId: string, signal?: AbortSignal) => fetchWithAuth(`/exams/modules/${encodeURIComponent(courseId)}/sessions/${encodeURIComponent(sessionId)}`, { signal }),
  enterLiveExam: (courseId: string, sessionId: string, quizId: string) => fetchWithAuth(`/exams/modules/${encodeURIComponent(courseId)}/sessions/${encodeURIComponent(sessionId)}/conduct`, { method: 'POST', body: JSON.stringify({ quizId }) }),
  getLiveAttempt: (id: string, signal?: AbortSignal) => fetchWithAuth(`/exams/live/${encodeURIComponent(id)}`, { signal, cache: 'no-store' }),
  saveLiveAttempt: (id: string, draft: { revision: number; answers: Record<string, string[]> }) => fetchWithAuth(`/exams/live/${encodeURIComponent(id)}/answers`, { method: 'PUT', body: JSON.stringify(draft) }),
  submitLiveAttempt: (id: string, draft: { revision: number; answers: Record<string, string[]> }, events: { id: string; kind: string }[] = []) => fetchWithAuth(`/exams/live/${encodeURIComponent(id)}/submit`, { method: 'POST', body: JSON.stringify({ draft, events }) }),
  syncLiveProctor: (id: string, events: { id: string; kind: string }[]) => fetchWithAuth(`/exams/live/${encodeURIComponent(id)}/presence`, { method: 'POST', body: JSON.stringify({ events }) }),
  scheduleExam: (courseId: string, data: any) =>
    fetchWithAuth(`/exams/modules/${courseId}/schedule`, {
      method: 'POST',
      body: JSON.stringify(data)
    }),

  // Proctoring
  initializeProctoring: (quizId: string, attemptId?: string) =>
    fetchWithAuth('/proctoring/initialize', { method: 'POST', body: JSON.stringify({ quizId, attemptId }) }),
  startProctoring: (data: any) =>
    fetchWithAuth('/proctoring/start', { method: 'POST', body: JSON.stringify(data) }),
  logProctorEvent: (data: any) =>
    fetchWithAuth('/proctoring/event', { method: 'POST', body: JSON.stringify(data) }),
  getQuestionPaper: (quizId: string) =>
    fetchWithAuth(`/proctoring/question-paper/${quizId}`),
  endProctoring: (attemptId: string, reason?: string) =>
    fetchWithAuth('/proctoring/end', { method: 'POST', body: JSON.stringify({ attemptId, reason }) }),

  // Mains
  getMainsTests: (testSeriesId?: string) => fetchWithAuth(`/lms/mains/tests${testSeriesId ? `?testSeriesId=${testSeriesId}` : ''}`),
  submitMainsCopy: (testId: string, submissionUrl: string, submissionText?: string) =>
    fetchWithAuth(`/lms/mains/tests/${testId}/submit`, {
      method: 'POST',
      body: JSON.stringify({ submissionUrl, submissionText })
    }),
  getMyMainsSubmissions: () => fetchWithAuth('/lms/mains/submissions/me'),

  // Payments
  createOrder: (payload: { courseId?: string; amount?: number }) =>
    fetchWithAuth('/payments/create-order', { method: 'POST', body: JSON.stringify(payload) }),
  verifyPayment: (payload: any) =>
    fetchWithAuth('/payments/verify-payment', { method: 'POST', body: JSON.stringify(payload) }),

  // Chat
  getChatMessages: (courseId: string) => fetchWithAuth(`/chats/${courseId}/messages`),
  sendChatMessage: (courseId: string, message: string) =>
    fetchWithAuth(`/chats/${courseId}/messages`, { method: 'POST', body: JSON.stringify({ message }) }),

  // Faculty
  getFaculties: () => fetchWithAuth('/faculties'),

  // Admit Card
  getMyAdmitCard: () => fetchWithAuth('/admissions/admit-card/me'),
  getMyOnlineExam: () => fetchWithAuth('/admissions/online/session/me'),
  markAdmitCardDownloaded: (admitCardId: string) => fetchWithAuth(`/admissions/admit-card/download`, { method: 'POST', body: JSON.stringify({ admitCardId }) }),

  // Pre-Exam Check
  validateExamToken: (token: string) => fetchWithAuth(`/lms/student/exam/validate-token/${encodeURIComponent(token)}`),
  validateDeviceFingerprint: (token: string, fingerprint: string) => fetchWithAuth('/lms/student/exam/validate-device', { method: 'POST', body: JSON.stringify({ token, fingerprint }) }),
  checkServer: () => fetchWithAuth('/health', { cache: 'no-store' }),
  checkVPNProxy: () => fetchWithAuth('/lms/student/exam/check-vpn-proxy'),

  // Live Exam
  startExamSession: (token: string) => fetchWithAuth(`/lms/student/exam/start/${encodeURIComponent(token)}`),
  saveExamAnswers: (attemptId: string, data: any) => fetchWithAuth(`/lms/student/exam/${attemptId}/save`, { method: 'POST', body: JSON.stringify(data) }),
  submitExam: (attemptId: string, data: any) => fetchWithAuth(`/lms/student/exam/${attemptId}/submit`, { method: 'POST', body: JSON.stringify(data) }),
  submitProctoringEvents: (attemptId: string, events: any[]) => fetchWithAuth(`/lms/student/exam/${attemptId}/proctoring-events`, { method: 'POST', body: JSON.stringify({ events }) }),

  // Exam Results
  getExamResults: () => fetchWithAuth('/lms/student/exam/results'),
  getExamResultDetail: (attemptId: string) => fetchWithAuth(`/lms/student/exam/result/${encodeURIComponent(attemptId)}`),

  // Live Classes
  getUpcomingClasses: () => fetchWithAuth('/lms/live-classes/upcoming'),
  getLiveClasses: (courseId?: string) => fetchWithAuth(`/lms/live-classes${courseId ? `?courseId=${courseId}` : ''}`),
  getLiveClass: (id: string) => fetchWithAuth(`/lms/live-classes/${id}`),
  registerForLiveClass: (id: string) => fetchWithAuth(`/lms/live-classes/${id}/register`, { method: 'POST' }),
  unregisterFromLiveClass: (id: string) => fetchWithAuth(`/lms/live-classes/${id}/unregister`, { method: 'POST' }),
  joinLiveClass: (id: string) => fetchWithAuth(`/lms/live-classes/${id}/join`, { method: 'POST' }),

  // Scheduling live classes (admins and teachers)
  getManagedLiveClasses: () => fetchWithAuth('/lms/live-classes?includeUnpublished=true', { cache: 'no-store' }),
  createLiveClass: (data: unknown) => fetchWithAuth('/lms/live-classes', { method: 'POST', body: JSON.stringify(data) }),
  updateLiveClass: (id: string, data: unknown) => fetchWithAuth(`/lms/live-classes/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteLiveClass: (id: string) => fetchWithAuth(`/lms/live-classes/${id}`, { method: 'DELETE' }),
  getLiveClassStudents: (id: string) => fetchWithAuth(`/lms/live-classes/${id}/attendees?limit=500`),

  // Enrollments & Progress
  getMyCertificates: async (): Promise<{ data: Certificate[] }> => fetchWithAuth('/lms/certificates/me'),
  verifyCertificate: async (id: string): Promise<Certificate | null> => {
    const response = await fetch(`${API_URL}/lms/certificates/verify/${encodeURIComponent(id)}`, { cache: 'no-store' });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error('Certificate verification is temporarily unavailable.');
    return (await response.json()).data;
  },
  enrollInFreeCourse: (courseId: string) => fetchWithAuth('/lms/enrollments', { method: 'POST', body: JSON.stringify({ courseId }) }),
  getMyEnrollments: () => fetchWithAuth('/lms/enrollments/me'),
  getMyProgress: (courseId: string) => fetchWithAuth(`/lms/progress/${courseId}`),
  saveProgress: (courseId: string, data: any) => fetchWithAuth('/lms/progress', { method: 'POST', body: JSON.stringify(data) }),

  // Quizzes & Tests
  getCourseQuizzes: (courseId: string) => fetchWithAuth(`/lms/courses/${courseId}/quizzes`),
  getQuiz: (id: string) => fetchWithAuth(`/quizzes/${id}`),
  submitQuiz: (id: string, answers: any, timeSpentSeconds: number) =>
    fetchWithAuth(`/quizzes/${id}/submit`, {
      method: 'POST',
      body: JSON.stringify({ answers, timeSpentSeconds })
    }),
  getMyQuizAttempts: (id: string) => fetchWithAuth(`/quizzes/${id}/my-attempts`),

  // Admin endpoints
  getMyAnalytics: () => fetchWithAuth('/student/dashboard/analytics'),

  // Profile update
  updateProfile: (data: any) => fetchWithAuth('/auth/profile', { method: 'PUT', body: JSON.stringify(data) }),
};

// Admin API - Admin-only endpoints
export const adminApi = {
  // System Settings
  getSettings: () => fetchWithAuth('/admin/settings'),
  getPublicSettings: () => fetchWithAuth('/admin/settings/public'),
  updateSetting: (key: string, value: any, note?: string) => fetchWithAuth(`/admin/settings/${key}`, { method: 'PUT', body: JSON.stringify({ value, note }) }),
  createSetting: (data: any) => fetchWithAuth('/admin/settings', { method: 'POST', body: JSON.stringify(data) }),
  deleteSetting: (key: string) => fetchWithAuth(`/admin/settings/${key}`, { method: 'DELETE' }),

  // Feature Toggles
  toggleFeature: (feature: string, enabled: boolean) => fetchWithAuth('/admin/toggles', { method: 'POST', body: JSON.stringify({ feature, enabled }) }),
  getSystemControls: () => fetchWithAuth('/admin/toggles', { cache: 'no-store' }),
  getOrganization: () => fetchWithAuth('/admin/organization', { cache: 'no-store' }),
  renameOrganization: (name: string) => fetchWithAuth('/admin/organization', { method: 'PATCH', body: JSON.stringify({ name }) }),

  // Error Logs
  getErrors: (params?: { level?: string; resolved?: boolean; source?: string; limit?: number; offset?: number }) => {
    const query = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined) query.append(k, String(v));
      });
    }
    return fetchWithAuth(`/admin/errors?${query.toString()}`);
  },
  resolveError: (id: string, note?: string) => fetchWithAuth(`/admin/errors/${id}/resolve`, { method: 'POST', body: JSON.stringify({ note }) }),
  resolveAllErrors: (source?: string) => fetchWithAuth('/admin/errors/resolve-all', { method: 'POST', body: JSON.stringify({ source }) }),

  // Audit Trail
  getAuditLogs: (limit = 100, offset = 0) => fetchWithAuth(`/admin/audit?limit=${limit}&offset=${offset}`),

  // System Health
  getHealth: () => fetchWithAuth('/admin/health'),

  // Emergency Actions
  clearCache: () => fetchWithAuth('/admin/emergency/clear-cache', { method: 'POST' }),
  refreshAnalytics: () => fetchWithAuth('/admin/emergency/refresh-analytics', { method: 'POST' }),

  // Exam Security
  // Question Papers
  createQuestionPaper: (data: any) => fetchWithAuth('/admin/exam-security/question-papers', { method: 'POST', body: JSON.stringify(data) }),
  getQuestionPapers: (examId: string) => fetchWithAuth(`/admin/exam-security/question-papers/${examId}`),
  activateQuestionPaper: (id: string) => fetchWithAuth(`/admin/exam-security/question-papers/${id}/activate`, { method: 'POST' }),

  // SEB Configs
  createSebConfig: (data: any) => fetchWithAuth('/admin/exam-security/seb-configs', { method: 'POST', body: JSON.stringify(data) }),
  getSebConfigs: (examId?: string, centerCode?: string) => {
    const query = new URLSearchParams();
    if (examId) query.append('examId', examId);
    if (centerCode) query.append('centerCode', centerCode);
    return fetchWithAuth(`/admin/exam-security/seb-configs?${query.toString()}`);
  },
  getSebConfig: (id: string) => fetchWithAuth(`/admin/exam-security/seb-configs/${id}`),
  updateSebConfig: (id: string, data: any) => fetchWithAuth(`/admin/exam-security/seb-configs/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteSebConfig: (id: string) => fetchWithAuth(`/admin/exam-security/seb-configs/${id}`, { method: 'DELETE' }),

  // Proctor Audit Logs
  getProctorLogs: (attemptId: string) => fetchWithAuth(`/admin/exam-security/proctor-logs/${attemptId}`),
  getProctorLogsByExam: (examId: string, limit = 500) => fetchWithAuth(`/admin/exam-security/proctor-logs/exam/${examId}?limit=${limit}`),
  verifyAuditChain: (attemptId: string) => fetchWithAuth(`/admin/exam-security/proctor-logs/${attemptId}/verify`),

  // Exam Sessions (Device binding)
  getExamOperations: (courseId: string, signal?: AbortSignal) => fetchWithAuth(`/exams/modules/${encodeURIComponent(courseId)}/operations`, { signal }),
  createExamQuiz: (courseId: string, title: string) => fetchWithAuth(`/lms/courses/${encodeURIComponent(courseId)}/quizzes`, {
    method: 'POST', body: JSON.stringify({ title, isPublished: false }),
  }),
  publishExamQuiz: (quizId: string) => fetchWithAuth(`/lms/quizzes/${encodeURIComponent(quizId)}`, {
    method: 'PUT', body: JSON.stringify({ isPublished: true }),
  }),
  extractQuestions: (body: FormData | string) => fetchWithAuth('/exams/extract-questions', { method: 'POST', body }),
  importQuestions: (data: { quizId: string; questions: unknown[]; shuffle: boolean }) =>
    fetchWithAuth('/exams/import-set', { method: 'POST', body: JSON.stringify(data) }),
  getExamSession: (attemptId: string) => fetchWithAuth(`/admin/exam-security/sessions/${attemptId}`),
  getExamSessions: (examId: string) => fetchWithAuth(`/admin/exam-security/sessions/exam/${examId}`),

  // Courses Management
  getCourses: (includeUnpublished?: boolean) => {
    const params = includeUnpublished ? '?includeUnpublished=true' : '';
    return fetchWithAuth(`/admin/lms/courses${params}`);
  },
  getCourseDetail: (id: string) => fetchWithAuth(`/admin/lms/courses/${id}`),
  createCourse: (data: any) => fetchWithAuth('/admin/lms/courses', { method: 'POST', body: JSON.stringify(data) }),
  updateCourse: (id: string, data: any) => fetchWithAuth(`/admin/lms/courses/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteCourse: (id: string) => fetchWithAuth(`/admin/lms/courses/${id}`, { method: 'DELETE' }),
  publishCourse: (id: string) => fetchWithAuth(`/admin/lms/courses/${id}/publish`, { method: 'POST' }),
  unpublishCourse: (id: string) => fetchWithAuth(`/admin/lms/courses/${id}/unpublish`, { method: 'POST' }),

  // Sections Management
  getSections: (courseId: string) => fetchWithAuth(`/admin/lms/courses/${courseId}/sections`),
  reorderCourse: (courseId: string, order: { kind: 'sections'; ids: string[] } | { kind: 'lessons'; sectionId: string; ids: string[] }) =>
    fetchWithAuth(`/lms/courses/${courseId}/reorder`, { method: 'PUT', body: JSON.stringify(order) }),
  getSectionDetail: (sectionId: string) => fetchWithAuth(`/admin/lms/sections/${sectionId}`),
  createSection: (courseId: string, data: { title: string; description?: string; orderIndex?: number }) =>
    fetchWithAuth(`/admin/lms/courses/${courseId}/sections`, { method: 'POST', body: JSON.stringify(data) }),
  updateSection: (sectionId: string, data: { title?: string; description?: string; orderIndex?: number }) =>
    fetchWithAuth(`/admin/lms/sections/${sectionId}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteSection: (sectionId: string) => fetchWithAuth(`/admin/lms/sections/${sectionId}`, { method: 'DELETE' }),

  // Lessons Management
  createLesson: (sectionId: string, data: any) =>
    fetchWithAuth(`/admin/lms/sections/${sectionId}/lessons`, { method: 'POST', body: JSON.stringify(data) }),
  getLessonById: (lessonId: string) => fetchWithAuth(`/admin/lms/lessons/${lessonId}`),
  updateLesson: (lessonId: string, data: any) =>
    fetchWithAuth(`/admin/lms/lessons/${lessonId}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteLesson: (lessonId: string) => fetchWithAuth(`/admin/lms/lessons/${lessonId}`, { method: 'DELETE' }),

  // Live Stream Credentials
  generateLiveStreamCredentials: (lessonId: string, regenerate?: boolean) =>
    fetchWithAuth(`/admin/lms/lessons/${lessonId}/live-stream-credentials`, { method: 'POST', body: JSON.stringify({ regenerate }) }),
  updateLiveStatus: (lessonId: string, status: 'scheduled' | 'live' | 'ended', recordingUrl?: string) =>
    fetchWithAuth(`/admin/lms/lessons/${lessonId}/live-status`, { method: 'POST', body: JSON.stringify({ status, recordingUrl }) }),

  // User Management
  getUsers: () => fetchWithAuth('/admin/users'),
  getUser: (userId: string) => fetchWithAuth(`/admin/users/${userId}`),
  getUserEnrollments: (userId: string) => fetchWithAuth(`/admin/users/${userId}/enrollments`),
  createUser: (data: any) => fetchWithAuth('/admin/users', { method: 'POST', body: JSON.stringify(data) }),
  updateUser: (id: string, data: any) => fetchWithAuth(`/admin/users/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteUser: (id: string) => fetchWithAuth(`/admin/users/${id}`, { method: 'DELETE' }),

  // Enrollment Management
  getEnrollments: (params?: { userId?: string; courseId?: string; limit?: number; offset?: number }) => {
    const query = new URLSearchParams();
    if (params?.userId) query.append('userId', params.userId);
    if (params?.courseId) query.append('courseId', params.courseId);
    if (params?.limit) query.append('limit', String(params.limit));
    if (params?.offset) query.append('offset', String(params.offset));
    return fetchWithAuth(`/admin/enrollments?${query.toString()}`);
  },
  getCourseEnrollments: (courseId: string) => fetchWithAuth(`/admin/courses/${courseId}/enrollments`),
  createEnrollment: (data: { userId: string; courseId: string; amountPaid?: number }) =>
    fetchWithAuth('/admin/enrollments', { method: 'POST', body: JSON.stringify(data) }),
  deleteEnrollment: (data: { userId: string; courseId: string }) =>
    fetchWithAuth('/admin/enrollments', { method: 'DELETE', body: JSON.stringify(data) }),
  updateEnrollmentStatus: (data: { userId: string; courseId: string; status: 'ACTIVE' | 'CANCELLED' }) =>
    fetchWithAuth('/admin/enrollments', { method: 'PATCH', body: JSON.stringify(data) }),

  // Course Stats
  getCoursesStats: () => fetchWithAuth('/admin/courses/stats'),

  // Website CMS
  getWebsiteCms: () => fetchWithAuth('/admin/website/public'),
  getWebsiteDraft: () => fetchWithAuth('/admin/website/draft', { cache: 'no-store' }),
  saveWebsiteDraft: (content: unknown, revision: string | null) =>
    fetchWithAuth('/admin/website/draft', { method: 'PUT', body: JSON.stringify({ content, revision }) }),
  publishWebsiteDraft: (revision: string) =>
    fetchWithAuth('/admin/website/publish', { method: 'POST', body: JSON.stringify({ revision }) }),
};

export const plansApi = {
  // Public & User
  getPublicPlans: () => fetchWithAuth('/plans'),
  getMyAccess: () => fetchWithAuth('/plans/my-access'),
  startRecurringCheckout: (planId: string) =>
    fetchWithAuth('/plans/checkout', { method: 'POST', body: JSON.stringify({ planId }) }),
  cancelRecurringSubscription: () => fetchWithAuth('/plans/subscription/cancel', { method: 'POST' }),
  selectPlan: (data: { planId?: string; planSlug?: string; customFeatures?: string[] }) =>
    fetchWithAuth('/plans/select', { method: 'POST', body: JSON.stringify(data) }),

  // Admin
  getAdminPlans: () => fetchWithAuth('/plans/admin/all'),
  createPlan: (data: any) => fetchWithAuth('/plans/admin', { method: 'POST', body: JSON.stringify(data) }),
  updatePlan: (id: string, data: any) => fetchWithAuth(`/plans/admin/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deletePlan: (id: string) => fetchWithAuth(`/plans/admin/${id}`, { method: 'DELETE' }),
  getUsersAccess: () => fetchWithAuth('/plans/admin/users'),
  updateUserAccess: (userId: string, data: { role?: string; planId?: string | null; customFeatures?: string[] }) =>
    fetchWithAuth(`/plans/admin/users/${userId}`, { method: 'PUT', body: JSON.stringify(data) }),
};

export const examBuilderApi = {
  getCsvTemplateUrl: () => `${API_URL}/exams/builder/template/csv`,
  getBlueprint: (quizId: string) => fetchWithAuth(`/exams/builder/quizzes/${encodeURIComponent(quizId)}/blueprint`),
  saveBlueprint: (quizId: string, data: {
    timeLimitMinutes: number;
    passingScore: number;
    maxAttempts: number;
    negativeMarking: number;
    shuffleQuestions: boolean;
    shuffleOptions: boolean;
    showResultImmediately: boolean;
    proctoringEnabled: boolean;
  }) => fetchWithAuth(`/exams/builder/quizzes/${encodeURIComponent(quizId)}/blueprint`, { method: 'PUT', body: JSON.stringify(data) }),
  getQuestionBank: (params?: { topic?: string; difficulty?: string; search?: string }) => {
    const q = new URLSearchParams();
    if (params?.topic) q.append('topic', params.topic);
    if (params?.difficulty) q.append('difficulty', params.difficulty);
    if (params?.search) q.append('search', params.search);
    return fetchWithAuth(`/exams/builder/question-bank?${q.toString()}`);
  },
  addBankQuestion: (data: {
    topic: string;
    difficulty: 'easy' | 'medium' | 'hard';
    questionText: string;
    options: string[];
    correctAnswerIndex: number;
    marks: number;
    negativeMarks: number;
    explanation?: string;
    imageUrl?: string | null;
  }) => fetchWithAuth('/exams/builder/question-bank', { method: 'POST', body: JSON.stringify(data) }),
  generateFromText: (data: { text: string; topic: string; difficulty: 'easy' | 'medium' | 'hard'; count: number; saveToBank?: boolean }) =>
    fetchWithAuth('/exams/builder/generate-from-text', { method: 'POST', body: JSON.stringify(data) }),
  deleteBankQuestion: (id: string) =>
    fetchWithAuth(`/exams/builder/question-bank/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  populateQuizFromBank: (data: { quizId: string; count: number; topic?: string; difficulty?: 'easy' | 'medium' | 'hard' }) =>
    fetchWithAuth('/exams/builder/question-bank/populate-quiz', { method: 'POST', body: JSON.stringify(data) }),
  cloneExam: (courseId: string, newTitle: string) =>
    fetchWithAuth(`/exams/builder/modules/${encodeURIComponent(courseId)}/clone`, { method: 'POST', body: JSON.stringify({ newTitle }) }),
};

export const organizationsApi = {
  getMyOrg: () => fetchWithAuth('/admin/organization'),
  updateMyOrg: (data: {
    name?: string;
    slug?: string;
    logoUrl?: string | null;
    primaryColor?: string;
    themePreset?: 'midnight' | 'aurora' | 'sunset';
    supportEmail?: string | null;
    portalCms?: {
      announcement?: string;
      heroBadge?: string;
      heroTitle?: string;
      heroSubtitle?: string;
      ctaText?: string;
      aboutTitle?: string;
      aboutText?: string;
      headerLinks?: { label: string; href: string }[];
      footerTagline?: string;
      contactPhone?: string;
      socialLinks?: { instagram?: string; youtube?: string; linkedin?: string; website?: string };
    };
  }) =>
    fetchWithAuth('/admin/organization', { method: 'PATCH', body: JSON.stringify(data) }),
  listAll: () => fetchWithAuth('/admin/organizations'),
  create: (data: { name: string; slug: string; adminName: string; adminEmail: string; adminPassword: string }) =>
    fetchWithAuth('/admin/organizations', { method: 'POST', body: JSON.stringify(data) }),
  setStatus: (id: string, isActive: boolean) =>
    fetchWithAuth(`/admin/organizations/${encodeURIComponent(id)}/status`, { method: 'PATCH', body: JSON.stringify({ isActive }) }),
  updateSubscription: (id: string, data: {
    subscriptionPlan: 'free' | 'starter' | 'pro' | 'enterprise';
    subscriptionStatus: 'active' | 'trial' | 'expired' | 'suspended';
    subscriptionStartedAt?: string | null;
    subscriptionEndsAt?: string | null;
    maxStudents: number;
    maxCourses: number;
    allowedFeatures: string[];
  }) =>
    fetchWithAuth(`/admin/organizations/${encodeURIComponent(id)}/subscription`, { method: 'PATCH', body: JSON.stringify(data) }),
  rotateJoinCode: () =>
    fetchWithAuth('/admin/organization/rotate-join-code', { method: 'POST' }),
  getPublicBySlug: (slug: string) =>
    fetchWithAuth(`/admin/organizations/public/${encodeURIComponent(slug)}`),
};

export const integrationsApi = {
  getStatus: () => fetchWithAuth('/integrations/status'),
  testEmail: (to: string) => fetchWithAuth('/integrations/test-email', { method: 'POST', body: JSON.stringify({ to }) }),
  testStorage: () => fetchWithAuth('/integrations/test-storage', { method: 'POST' }),
  listApiKeys: () => fetchWithAuth('/integrations/api-keys'),
  createApiKey: (data: { name: string; scopes: string[] }) =>
    fetchWithAuth('/integrations/api-keys', { method: 'POST', body: JSON.stringify(data) }),
  revokeApiKey: (id: string) =>
    fetchWithAuth(`/integrations/api-keys/${encodeURIComponent(id)}/revoke`, { method: 'PATCH' }),
  deleteApiKey: (id: string) =>
    fetchWithAuth(`/integrations/api-keys/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  listWebhooks: () => fetchWithAuth('/integrations/webhooks'),
  createWebhook: (data: { name: string; url: string; events: string[] }) =>
    fetchWithAuth('/integrations/webhooks', { method: 'POST', body: JSON.stringify(data) }),
  toggleWebhook: (id: string, isActive: boolean) =>
    fetchWithAuth(`/integrations/webhooks/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ isActive }) }),
  deleteWebhook: (id: string) =>
    fetchWithAuth(`/integrations/webhooks/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  testWebhook: (id: string) =>
    fetchWithAuth(`/integrations/webhooks/${encodeURIComponent(id)}/test`, { method: 'POST' }),
  getDeliveries: (id: string) =>
    fetchWithAuth(`/integrations/webhooks/${encodeURIComponent(id)}/deliveries`),
  getEmailUsage: () => fetchWithAuth('/admin/email-usage'),
  listSecrets: () => fetchWithAuth('/integrations/secrets'),
  saveSecret: (provider: 'razorpay' | 'brevo' | 'storage' | 'gemini', config: Record<string, string>) =>
    fetchWithAuth(`/integrations/secrets/${provider}`, { method: 'PUT', body: JSON.stringify({ config }) }),
  deleteSecret: (provider: 'razorpay' | 'brevo' | 'storage' | 'gemini') =>
    fetchWithAuth(`/integrations/secrets/${provider}`, { method: 'DELETE' }),
};

export const codingApi = {
  getLanguages: () => fetchWithAuth('/coding/languages'),
  getProblems: (params?: { difficulty?: string; category?: string; search?: string }) => {
    const q = new URLSearchParams();
    if (params?.difficulty) q.append('difficulty', params.difficulty);
    if (params?.category) q.append('category', params.category);
    if (params?.search) q.append('search', params.search);
    return fetchWithAuth(`/coding/problems?${q.toString()}`);
  },
  getProblem: (slug: string) => fetchWithAuth(`/coding/problems/${encodeURIComponent(slug)}`),
  runCode: (data: { slug: string; language: string; code: string; mode: 'run' | 'submit' }) =>
    fetchWithAuth('/coding/run', { method: 'POST', body: JSON.stringify(data) }),
  getMySubmissions: () => fetchWithAuth('/coding/submissions/me'),
  getLeaderboard: () => fetchWithAuth('/coding/leaderboard'),
  getContests: () => fetchWithAuth('/coding/contests'),
  createProblem: (data: any) => fetchWithAuth('/coding/problems', { method: 'POST', body: JSON.stringify(data) }),
  deleteProblem: (id: string) => fetchWithAuth(`/coding/problems/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  createContest: (data: { title: string; slug: string; description?: string; startAt: string; endAt: string; problemSlugs: string[] }) =>
    fetchWithAuth('/coding/contests', { method: 'POST', body: JSON.stringify(data) }),
  getMyMeta: () => fetchWithAuth('/coding/meta/me'),
  saveMeta: (slug: string, data: { isBookmarked?: boolean; notes?: string }) =>
    fetchWithAuth(`/coding/meta/${encodeURIComponent(slug)}`, { method: 'PUT', body: JSON.stringify(data) }),
  submitFeedback: (data: { problemSlug?: string; category: 'bug' | 'test-case' | 'feature' | 'ui'; message: string }) =>
    fetchWithAuth('/coding/feedback', { method: 'POST', body: JSON.stringify(data) }),
};

export const uploadsApi = {
  uploadFile: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return fetchWithAuth('/uploads', { method: 'POST', body: fd });
  },
};

export const dripApi = {
  getCourseRules: (courseId: string) => fetchWithAuth(`/lms/drip/courses/${encodeURIComponent(courseId)}/rules`),
  updateLessonRule: (lessonId: string, data: { unlockAt?: string | null; prerequisiteLessonId?: string | null; dripDaysAfterEnroll?: number }) =>
    fetchWithAuth(`/lms/drip/lessons/${encodeURIComponent(lessonId)}`, { method: 'PUT', body: JSON.stringify(data) }),
  getMyCourseAccess: (courseId: string) => fetchWithAuth(`/lms/drip/courses/${encodeURIComponent(courseId)}/access`),
};
