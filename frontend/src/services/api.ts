const API_URL = process.env.NEXT_PUBLIC_BACKEND_URL || 'http://localhost:5000/api';

export async function fetchWithAuth(endpoint: string, options: RequestInit = {}) {
  const token = typeof window !== 'undefined' ? localStorage.getItem('token') : null;
  console.log('[api] fetchWithAuth called:', endpoint, { hasToken: !!token });
  const headers = new Headers(options.headers || {});

  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(`${API_URL}${endpoint}`, {
    ...options,
    headers
  });

  const data = await response.json().catch(() => ({}));
  console.log('[api] fetchWithAuth response:', endpoint, { status: response.ok, data });
  if (!response.ok) {
    throw new Error(data.error || 'Network request failed');
  }
  return data;
}

// LMS API - Public/LMS endpoints
export const lmsApi = {
  // Profile
  getProfile: () => fetchWithAuth('/auth/profile'),
  login: (data: { email: string; password: string }) => fetchWithAuth('/auth/login', { method: 'POST', body: JSON.stringify(data) }),
  register: (data: any) => fetchWithAuth('/auth/register', { method: 'POST', body: JSON.stringify(data) }),
  sendOtp: (data: { identifier: string; type: string; purpose?: string }) => fetchWithAuth('/auth/send-otp', { method: 'POST', body: JSON.stringify(data) }),
  verifyOtp: (data: { identifier: string; otp: string; type: string; purpose?: string }) => fetchWithAuth('/auth/verify-otp', { method: 'POST', body: JSON.stringify(data) }),
  forgotPassword: ({ email }: { email: string }) => fetchWithAuth('/auth/forgot-password', { method: 'POST', body: JSON.stringify({ email }) }),
  resetPassword: ({ email, otp, newPassword }: { email: string; otp: string; newPassword: string }) => fetchWithAuth('/auth/reset-password', { method: 'POST', body: JSON.stringify({ identifier: email, otp, newPassword }) }),

  // Courses
  getCourses: (includeUnpublished?: boolean) => {
    const params = includeUnpublished ? '?includeUnpublished=true' : '';
    return fetchWithAuth(`/lms/courses${params}`);
  },
  getCourseDetail: (id: string) => fetchWithAuth(`/lms/courses/${id}`),
  getCourseSections: (id: string) => fetchWithAuth(`/lms/courses/${id}/sections`),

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
  markAdmitCardDownloaded: (admitCardId: string) => fetchWithAuth(`/admissions/admit-card/download`, { method: 'POST', body: JSON.stringify({ admitCardId }) }),

  // Pre-Exam Check
  validateExamToken: (token: string) => fetchWithAuth(`/student/exam/validate-token/${token}`),
  validateDeviceFingerprint: (token: string, fingerprint: string) => fetchWithAuth(`/student/exam/validate-device`, { method: 'POST', body: JSON.stringify({ token, fingerprint }) }),
  checkVPNProxy: () => fetchWithAuth('/student/exam/check-vpn-proxy'),

  // Live Exam
  startExamSession: (token: string) => fetchWithAuth(`/student/exam/start/${token}`),
  saveExamAnswers: (attemptId: string, data: any) => fetchWithAuth(`/student/exam/${attemptId}/save`, { method: 'POST', body: JSON.stringify(data) }),
  submitExam: (attemptId: string, data: any) => fetchWithAuth(`/student/exam/${attemptId}/submit`, { method: 'POST', body: JSON.stringify(data) }),
  submitProctoringEvents: (attemptId: string, events: any[]) => fetchWithAuth(`/student/exam/${attemptId}/proctoring-events`, { method: 'POST', body: JSON.stringify({ events }) }),

  // Exam Results
  getExamResults: () => fetchWithAuth('/student/exam/results'),
  getExamResultDetail: (attemptId: string) => fetchWithAuth(`/student/exam/results/${attemptId}`),

  // Live Classes
  getUpcomingClasses: () => fetchWithAuth('/lms/live-classes/upcoming'),
  getLiveClasses: (courseId?: string) => fetchWithAuth(`/lms/live-classes${courseId ? `?courseId=${courseId}` : ''}`),
  getLiveClass: (id: string) => fetchWithAuth(`/lms/live-classes/${id}`),
  registerForLiveClass: (id: string) => fetchWithAuth(`/lms/live-classes/${id}/register`, { method: 'POST' }),
  unregisterFromLiveClass: (id: string) => fetchWithAuth(`/lms/live-classes/${id}/unregister`, { method: 'POST' }),
  joinLiveClass: (id: string) => fetchWithAuth(`/lms/live-classes/${id}/join`, { method: 'POST' }),

  // Enrollments & Progress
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

  // Course Stats
  getCoursesStats: () => fetchWithAuth('/admin/courses/stats'),

  // Website CMS
  getWebsiteCms: () => fetchWithAuth('/admin/website/public'),
  updateWebsiteCms: (data: any) => fetchWithAuth('/admin/website', { method: 'PUT', body: JSON.stringify(data) }),
};

export const plansApi = {
  // Public & User
  getPublicPlans: () => fetchWithAuth('/plans'),
  getMyAccess: () => fetchWithAuth('/plans/my-access'),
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