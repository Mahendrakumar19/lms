# BPTPIA B.Tech Entrance Exam - Complete User Journey Design
## TCS iON-Style Proctored Exam Platform for 25,000 Bihar Students

---

## 1. SYSTEM OVERVIEW

### Target Audience
- **25,000 B.Tech aspirants** from Bihar
- **BPTPIA-affiliated colleges** (not NSUT/DTU)
- Test centers across Bihar districts

### Core Requirements
| Feature | Specification |
|---------|---------------|
| **Proctoring** | Face detection (3 violations = auto-submit), camera force-on, tab switching, devtools blocking, SEB |
| **Evaluation** | Instant MCQ scoring, real-time results |
| **Admin Control** | ALL features toggleable via DB settings (NO code changes) |
| **UI Theme** | Bright white background, black text ALWAYS for visibility |
| **Security** | AES-256-GCM question encryption, HMAC-SHA256 chained audit logs, device fingerprinting, VPN/proxy detection |

---

## 2. COMPLETE USER JOURNEY FLOWS

### 2.1 PUBLIC LANDING PAGE (Unauthenticated)
```
/ → Landing Page
├── Hero: BPTPIA B.Tech Entrance Exam 2025
├── Key Stats: 25K+ Students, 50+ Test Centers, 90 Min Exam
├── Features: AI Proctoring, Instant Results, Secure Browser
├── CTA: "Register for Exam" → /auth/register?type=exam
├── CTA: "Student Login" → /auth/login
├── CTA: "Admin Portal" → /auth/login?redirect=/admin
├── Test Center Locator (interactive map)
├── Important Dates Timeline
├── Eligibility Criteria
├── Exam Pattern (Physics 30, Chemistry 30, Math 30 = 90 Q)
└── FAQ Section
```

### 2.2 EXAM REGISTRATION FLOW (Admission System)
```
/auth/register?type=exam
├── Step 1: Basic Details
│   ├── Full Name (as per 10th certificate)
│   ├── Email + OTP verification
│   ├── Mobile + OTP verification
│   ├── Date of Birth
│   ├── Gender (M/F/Other)
│   └── Category (GEN/EWS/OBC/SC/ST/PwD)
├── Step 2: Academic Details
│   ├── Qualifying Exam (12th/Diploma)
│   ├── Board/University (BSEB/CBSE/ICSE/Others)
│   ├── Passing Year
│   ├── Roll Number
│   ├── Total Marks & Percentage
│   └── Subject-wise: Physics, Chemistry, Mathematics marks
├── Step 3: Exam Center Preferences (Top 3)
│   ├── District-wise center list with capacity
│   ├── Shift preference (Morning/Afternoon)
│   └── Real-time seat availability indicator
├── Step 4: Document Upload
│   ├── Photo (passport size, <200KB)
│   ├── Signature (<100KB)
│   ├── ID Proof (Aadhaar/Voter/PAN)
│   ├── 12th Marksheet
│   ├── Category Certificate (if applicable)
│   ├── PwD Certificate (if applicable)
│   └── Domicile Certificate (Bihar)
├── Step 5: Fee Payment
│   ├── General/OBC: ₹1000
│   ├── SC/ST/PwD: ₹500
│   ├── Razorpay integration
│   └── Payment receipt generation
├── Step 6: Final Review & Submit
│   ├── Preview all data
│   ├── Declaration checkbox
│   └── Submit → Generate Form Number (BTECH250001)
└── Success: "Application Submitted" + SMS/Email with Form Number
```

### 2.3 ADMIT CARD GENERATION & DOWNLOAD
```
/student/admit-card
├── Login with Form Number + DOB
├── Verify details (Name, Photo, Center, Shift)
├── Download Admit Card (PDF with QR code)
├── Print instructions (A4, color print mandatory)
├── Exam day guidelines
└── Contact support button
```

### 2.4 EXAM DAY - STUDENT FLOW (TCS iON Style)

#### Pre-Exam (30 min before)
```
/student/exam/pre-check/:sessionToken
├── System Check Page
│   ├── Browser Compatibility (Chrome/Edge/Firefox latest)
│   ├── Camera Test (live preview + capture test)
│   ├── Microphone Test (optional)
│   ├── Screen Resolution Check (min 1366x768)
│   ├── Internet Speed Test (min 1 Mbps)
│   ├── SEB Config Download (if enabled by admin)
│   └── "Start Exam" button (enabled only after all checks pass)
├── Identity Verification
│   ├── Admit Card QR scan (invigilator)
│   ├── Live photo capture (face match with admit card)
│   ├── ID proof verification
│   └── Biometric (if center has device)
└── Exam Instructions Screen
    ├── 90 questions, 90 minutes
    ├── 3 sections: Physics(30), Chemistry(30), Math(30)
    ├── +4/-1 marking
    ├── Proctoring rules (camera ON, no tab switch, no copy-paste)
    ├── 3 violations = AUTO SUBMIT
    ├── "I Understand & Accept" checkbox
    └── "Begin Exam" button
```

#### During Exam (Proctored)
```
/student/exam/live/:sessionToken
├── Exam Interface (Full-screen, no exit)
│   ├── Header: Timer (90:00), Section tabs, Question palette (1-90)
│   ├── Question area: Question text, 4 options, Mark for Review
│   ├── Navigation: Prev/Next, Clear Response, Save & Next
│   ├── Camera Preview (top-right, collapsible, always ON)
│   ├── Violation Counter (0/3) - RED when >0
│   └── Floating "SOS" button for technical issues
├── Proctoring Engine (QuizEngine.tsx)
│   ├── Face detection every 2 seconds (canvas skin-tone analysis)
│   ├── Tab switch detection (visibilitychange + blur)
│   ├── DevTools detection (toString + timing)
│   ├── Right-click / Copy-Paste / Print Screen blocking
│   ├── Full-screen enforcement
│   ├── Device fingerprint binding (canvas + WebGL + audio)
│   ├── Network heartbeat every 10s
│   └── Auto-save answers every 30s + on every change
├── Violation Handling
│   ├── Violation 1: Warning toast + log + camera snapshot
│   ├── Violation 2: Strong warning + 30s camera freeze check
│   ├── Violation 3: AUTO SUBMIT + "Exam terminated due to violations" screen
│   └── Server-side verification (proctoring.ts validates violation count)
└── Invigilator Dashboard (real-time)
    ├── Live view of all candidates in center
    ├── Violation alerts (red highlight)
    ├── Camera thumbnails grid
    ├── Force-submit / Pause / Resume controls
    └── Communication: Announcements, individual chat
```

#### Post-Exam
```
/student/exam/result/:attemptId
├── Instant Score Display
│   ├── Total: X/360 (Percentage: Y%)
│   ├── Physics: A/120, Chemistry: B/120, Math: C/120
│   ├── Correct: N, Incorrect: M, Unattempted: K
│   ├── All India Rank (provisional)
│   └── Category Rank
├── Detailed Analysis
│   ├── Question-wise: Your Answer | Correct Answer | Explanation
│   ├── Time spent per question
│   ├── Section-wise accuracy
│   └── Difficulty-wise performance
├── Download Scorecard (PDF)
├── Rank Predictor (based on current data)
└── Next Steps: Counseling schedule, Document verification dates
```

---

## 3. ADMIN PANEL - COMPLETE CONTROL WITHOUT CODE CHANGES

### 3.1 Feature Toggles (System Settings - JSONB)
```
/admin/toggles
├── EXAM CORE
│   ├── exam.registration.enabled (boolean)
│   ├── exam.admit_card.download_enabled (boolean)
│   ├── exam.proctoring.force_camera (boolean)
│   ├── exam.proctoring.max_violations (number: 3)
│   ├── exam.proctoring.face_check_interval_ms (number: 2000)
│   ├── exam.evaluation.instant_results (boolean)
│   ├── exam.evaluation.show_explanation (boolean)
│   ├── exam.security.seb_required (boolean)
│   ├── exam.security.device_binding_enabled (boolean)
│   ├── exam.security.vpn_proxy_detection (boolean)
│   └── exam.session.re_entry_allowed (boolean)
├── SECURITY
│   ├── security.encryption.enabled (boolean)
│   ├── security.encryption.algorithm (string: AES-256-GCM)
│   ├── security.audit.chain_verification (boolean)
│   ├── security.session.max_concurrent (number: 1)
│   └── security.rate_limit.api_per_sec (number: 100)
├── ADMISSIONS
│   ├── admission.form.enabled (boolean)
│   ├── admission.payment.enabled (boolean)
│   ├── admission.center_allocation.auto (boolean)
│   └── admission.counseling.rounds_active (array)
├── SYSTEM
│   ├── system.maintenance_mode (boolean)
│   ├── system.debug_logging (boolean)
│   └── system.backup.auto (boolean)
└── DANGER ZONE
    ├── emergency.exam_terminate_all (boolean)
    ├── emergency.disable_proctoring (boolean)
    └── emergency.clear_all_sessions (button)
```

### 3.2 Exam Security Management
```
/admin/exam-security
├── Tab 1: SEB Configs
│   ├── Create/Edit/Delete SEB configs
│   ├── Browser Exam Key management
│   ├── Allowed domains / Blocked URLs
│   ├── Center-specific configs
│   └── Validity date ranges
├── Tab 2: Question Papers (Encrypted)
│   ├── Upload raw questions (CSV/JSON)
│   ├── Encrypt with AES-256-GCM (auto key rotation)
│   ├── Set decryptable_after / decryptable_until
│   ├── Version control
│   └── Activate for exam window
├── Tab 3: Proctor Logs
│   ├── Real-time violation feed
│   ├── Filter by exam, center, severity
│   ├── Export CSV for audit
│   └── Chain verification status
├── Tab 4: Active Sessions
│   ├── Live monitoring (center-wise)
│   ├── Device fingerprint conflicts
│   ├── VPN/Proxy detections
│   ├── Force-submit / Terminate session
│   └── Grant extra time
└── Tab 5: Chain Verification
    ├── Verify HMAC-SHA256 chain for any attempt
    ├── Tamper detection report
    └── Cryptographic proof export
```

### 3.3 Test Center Management
```
/admin/test-centers
├── Centers CRUD
│   ├── Code, Name, Type (Online/Offline)
│   ├── Address, City, State, Pincode
│   ├── Latitude/Longitude (map)
│   ├── Total Capacity, Computer Count
│   ├── Facilities: CCTV, Biometric, Jammer
│   ├── Center Incharge details
│   └── Instructions for candidates
├── Shifts Management
│   ├── Date, Shift Name, Start/End Time
│   ├── Reporting Time, Gate Closing
│   ├── Capacity per shift
│   └── Auto-allocation rules
├── Allocation Engine
│   ├── District-wise preference matching
│   ├── Capacity optimization
│   ├── Generate admit cards in bulk
│   └── SMS/Email notifications
└── Center Staff Portal
    ├── Invigilator login
    ├── Attendance marking (biometric/face)
    ├── Real-time monitoring dashboard
    └── Incident reporting
```

### 3.4 Question Paper Encryption Workflow
```
Admin Upload → Encrypt (AES-256-GCM) → Store (encrypted_questions, iv, auth_tag, content_hash)
                    ↓
Set decryptable_after (exam start - 30 min)
Set decryptable_until (exam end + 30 min)
                    ↓
Activate → Exam window opens → Client requests /proctoring/question-paper/:examId
                    ↓
Server validates time window → Decrypts → Delivers via secure channel
                    ↓
Client receives decrypted questions ONLY during valid window
```

---

## 4. TECHNICAL ARCHITECTURE - KEY COMPONENTS

### 4.1 Frontend Pages to Create/Update

| Page | Path | Status | Priority |
|------|------|--------|----------|
| Landing Page | `/` | ❌ Needs redesign | HIGH |
| Exam Registration | `/auth/register?type=exam` | ⚠️ Exists, needs exam flow | HIGH |
| Admit Card | `/student/admit-card` | ❌ New | HIGH |
| Pre-Exam System Check | `/student/exam/pre-check/:token` | ❌ New | HIGH |
| Live Exam | `/student/exam/live/:token` | ✅ QuizEngine exists | DONE |
| Instant Result | `/student/exam/result/:attemptId` | ⚠️ Partial | HIGH |
| Admin Toggles | `/admin/toggles` | ✅ Exists | DONE |
| Exam Security | `/admin/exam-security` | ✅ Exists | DONE |
| Test Centers | `/admin/test-centers` | ❌ New | HIGH |
| Admission Forms | `/admin/admissions` | ❌ New | MEDIUM |
| Invigilator Dashboard | `/invigilator/dashboard` | ❌ New | HIGH |

### 4.2 Backend API Endpoints Needed

| Endpoint | Method | Purpose |
|----------|--------|---------|
| `/api/admission/forms` | POST | Submit exam application |
| `/api/admission/forms/:id` | GET | Get application details |
| `/api/admission/forms/:id/submit` | POST | Final submit |
| `/api/admission/centers` | GET/POST | Center CRUD |
| `/api/admission/shifts` | GET/POST | Shift CRUD |
| `/api/admission/allocate` | POST | Auto-allocate centers |
| `/api/admission/admit-cards/generate` | POST | Bulk generate |
| `/api/admission/admit-cards/:id/download` | GET | Download PDF |
| `/api/exam/session/pre-check` | POST | Validate system requirements |
| `/api/exam/session/start` | POST | Initialize proctored session |
| `/api/exam/session/verify-identity` | POST | Face match + ID verification |
| `/api/exam/question-paper/:examId` | GET | Get decrypted questions (time-windowed) |
| `/api/exam/submit` | POST | Submit + instant evaluation |
| `/api/exam/result/:attemptId` | GET | Get detailed result |
| `/api/invigilator/dashboard/:centerId` | GET | Live monitoring data |
| `/api/invigilator/session/:id/control` | POST | Force-submit/pause/resume |

### 4.3 Database Tables (Already Exist in dbPostgres.ts)
- `admission_forms` - Exam applications
- `exam_centers` - Test centers
- `exam_shifts` - Exam shifts
- `admit_cards` - Admit cards with QR
- `exam_attendance` - Physical attendance
- `online_exam_sessions` - Proctored sessions
- `online_exam_answers` - Real-time answer sync
- `exam_results` - Instant results with ranks
- `exam_question_papers` - Encrypted papers
- `seb_configs` - SEB configurations
- `proctor_audit_logs` - HMAC-chained logs
- `exam_sessions` - Device binding
- `system_settings` - Feature toggles (JSONB)

---

## 5. UI DESIGN SYSTEM - BRIGHT WHITE THEME

### Color Palette (MANDATORY - Black text always)
```css
:root {
  /* Backgrounds */
  --bg-primary: #FFFFFF;        /* Pure white */
  --bg-secondary: #F8FAFC;      /* Slate 50 */
  --bg-tertiary: #F1F5F9;       /* Slate 100 */
  --bg-card: #FFFFFF;
  --bg-hover: #F1F5F9;
  
  /* Text - ALWAYS BLACK FOR VISIBILITY */
  --text-primary: #000000;      /* Pure black */
  --text-secondary: #1E293B;    /* Slate 800 */
  --text-muted: #475569;        /* Slate 600 */
  --text-placeholder: #94A3B8;  /* Slate 400 */
  
  /* Brand */
  --brand-primary: #2563EB;     /* Blue 600 */
  --brand-hover: #1D4ED8;       /* Blue 700 */
  --brand-light: #DBEAFE;       /* Blue 100 */
  --brand-text: #1E40AF;        /* Blue 800 */
  
  /* Status */
  --success: #059669;           /* Emerald 600 */
  --success-bg: #D1FAE5;        /* Emerald 100 */
  --warning: #D97706;           /* Amber 600 */
  --warning-bg: #FEF3C7;        /* Amber 100 */
  --error: #DC2626;             /* Red 600 */
  --error-bg: #FEE2E2;          /* Red 100 */
  --info: #0284C7;              /* Sky 600 */
  --info-bg: #E0F2FE;           /* Sky 100 */
  
  /* Borders */
  --border-light: #E2E8F0;      /* Slate 200 */
  --border-medium: #CBD5E1;     /* Slate 300 */
  --border-focus: #2563EB;      /* Blue 600 */
  
  /* Shadows */
  --shadow-sm: 0 1px 2px 0 rgb(0 0 0 / 0.05);
  --shadow-md: 0 4px 6px -1px rgb(0 0 0 / 0.1);
  --shadow-lg: 0 10px 15px -3px rgb(0 0 0 / 0.1);
  --shadow-xl: 0 20px 25px -5px rgb(0 0 0 / 0.1);
}
```

### Component Standards
```tsx
// Button Primary
className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold text-sm transition-all shadow-lg shadow-blue-600/20"

// Button Secondary
className="px-5 py-2.5 rounded-xl bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 font-semibold text-sm transition-all"

// Card
className="bg-white border border-slate-200 rounded-2xl shadow-sm hover:shadow-md transition-shadow"

// Input
className="w-full px-4 py-3 rounded-xl border border-slate-300 bg-white text-black placeholder-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none transition-all"

// Badge Success
className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-700 text-xs font-bold"

// Badge Warning
className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-700 text-xs font-bold"

// Badge Error
className="px-2.5 py-1 rounded-full bg-rose-100 text-rose-700 text-xs font-bold"
```

---

## 6. IMPLEMENTATION PRIORITY ORDER

### Phase 1: Core Exam Flow (Week 1)
1. ✅ Landing Page redesign (bright white theme)
2. ✅ Exam Registration multi-step form
3. ✅ Admit Card generation & download
4. ✅ Pre-exam system check page
5. ✅ Live exam page (QuizEngine integration)
6. ✅ Instant result page

### Phase 2: Admin Control (Week 1-2)
1. ✅ Feature Toggles (already done)
2. ✅ Exam Security (already done)
3. Test Centers CRUD + Map view
4. Shifts & Allocation engine
5. Bulk admit card generation
6. Question paper encryption workflow UI

### Phase 3: Invigilator & Center Staff (Week 2)
1. Invigilator login & dashboard
2. Real-time candidate monitoring
3. Violation alerts & controls
4. Attendance marking (face/biometric)
5. Incident reporting

### Phase 4: Admission & Counseling (Week 2-3)
1. Admin admission forms management
2. Document verification workflow
3. Counseling rounds setup
4. Seat matrix & allotment
5. Document verification center portal

### Phase 5: Polish & Scale (Week 3)
1. Load testing (500+ concurrent)
2. VPN/Proxy detection integration
3. SMS/Email notification system
4. Performance optimization
5. Security audit

---

## 7. ADMIN-CONTROLLED FEATURE FLAGS - COMPLETE LIST

### Exam Core Settings
```json
{
  "exam.registration.enabled": true,
  "exam.registration.start_date": "2025-06-01T00:00:00Z",
  "exam.registration.end_date": "2025-07-15T23:59:59Z",
  "exam.admit_card.download_enabled": true,
  "exam.admit_card.download_start": "2025-08-01T00:00:00Z",
  "exam.proctoring.force_camera": true,
  "exam.proctoring.force_microphone": false,
  "exam.proctoring.face_check_interval_ms": 2000,
  "exam.proctoring.max_violations": 3,
  "exam.proctoring.violation_actions": ["warn", "warn", "auto_submit"],
  "exam.proctoring.tab_switch_detection": true,
  "exam.proctoring.devtools_detection": true,
  "exam.proctoring.copy_paste_block": true,
  "exam.proctoring.print_screen_block": true,
  "exam.proctoring.fullscreen_enforcement": true,
  "exam.evaluation.instant_results": true,
  "exam.evaluation.show_correct_answers": true,
  "exam.evaluation.show_explanations": true,
  "exam.evaluation.marking_scheme": {"correct": 4, "incorrect": -1, "unattempted": 0},
  "exam.security.seb_required": true,
  "exam.security.device_binding_enabled": true,
  "exam.security.vpn_proxy_detection": true,
  "exam.security.ip_geolocation_check": true,
  "exam.session.re_entry_allowed": false,
  "exam.session.max_duration_minutes": 90,
  "exam.session.extra_time_buffer_minutes": 10
}
```

### Security Settings
```json
{
  "security.encryption.enabled": true,
  "security.encryption.algorithm": "AES-256-GCM",
  "security.encryption.key_rotation_days": 30,
  "security.audit.chain_verification": true,
  "security.audit.hmac_algorithm": "SHA-256",
  "security.session.max_concurrent": 1,
  "security.session.timeout_minutes": 120,
  "security.rate_limit.api_per_sec": 100,
  "security.rate_limit.exam_per_5min": 3,
  "security.rate_limit.proctor_per_min": 60,
  "security.cors.allowed_origins": ["https://exam.bptpia.bihar.gov.in"],
  "security.csp.enabled": true
}
```

---

## 8. MOBILE RESPONSIVE BREAKPOINTS

```css
/* Mobile First - All pages must work on 375px width */
@media (max-width: 640px) { /* sm */ }
@media (min-width: 641px) and (max-width: 1024px) { /* md/lg */ }
@media (min-width: 1025px) { /* xl/2xl */ }

/* Exam pages: Minimum 1366px enforced via pre-check */
/* Admin pages: Sidebar collapses on < 1024px */
```

---

## 9. ACCESSIBILITY REQUIREMENTS

- WCAG 2.1 AA compliance
- Keyboard navigation for all interactive elements
- Screen reader compatible (ARIA labels)
- High contrast (black text on white)
- Focus indicators visible
- Skip to main content link
- Alt text for all images
- Form labels properly associated

---

## 10. ERROR HANDLING & USER FEEDBACK

### Toast Notifications (All pages)
```tsx
// Success
toast.success("Exam submitted successfully! Your score: 285/360 (79.17%)")

// Warning
toast.warning("Violation 2/3: Face not detected. Please look at camera.")

// Error
toast.error("Network disconnected. Answers saved locally. Reconnecting...")

// Info
toast.info("Exam starts in 5 minutes. Complete system check now.")
```

### Loading States
- Skeleton loaders for lists
- Spinner for actions
- Progress bar for file uploads
- Step indicator for multi-step forms

---

## 11. TESTING CHECKLIST

### Pre-Launch (25K Students)
- [ ] 500 concurrent camera streams test
- [ ] 1000 concurrent exam sessions
- [ ] Network interruption recovery
- [ ] Device fingerprint collision test
- [ ] VPN/Proxy detection accuracy
- [ ] SEB launch validation
- [ ] Question paper decryption timing
- [ ] Audit chain verification
- [ ] Auto-submit at 3 violations
- [ ] Instant result calculation accuracy
- [ ] Rank calculation with ties
- [ ] Admit card QR scan verification
- [ ] Center allocation optimization
- [ ] SMS/Email delivery rates
- [ ] Backup/restore drill

---

## 12. DEPLOYMENT ARCHITECTURE

```
┌─────────────────────────────────────────────────────────────┐
│                    CDN (CloudFlare)                         │
│  Static Assets | Rate Limiting | DDoS Protection | WAF     │
└──────────────────────────┬──────────────────────────────────┘
                           │
┌──────────────────────────▼──────────────────────────────────┐
│                   Load Balancer (nginx)                     │
│              SSL Termination | Health Checks                │
└──────────────────────────┬──────────────────────────────────┘
                           │
        ┌──────────────────┼──────────────────┐
        ▼                  ▼                  ▼
┌───────────────┐  ┌───────────────┐  ┌───────────────┐
│  Next.js App  │  │  Next.js App  │  │  Next.js App  │
│  (Frontend)   │  │  (Frontend)   │  │  (Frontend)   │
│   Port 3000   │  │   Port 3000   │  │   Port 3000   │
└───────┬───────┘  └───────┬───────┘  └───────┬───────┘
        │                  │                  │
        └──────────────────┼──────────────────┘
                           │
        ┌──────────────────┼──────────────────┐
        ▼                  ▼                  ▼
┌───────────────┐  ┌───────────────┐  ┌───────────────┐
│  Node.js API  │  │  Node.js API  │  │  Node.js API  │
│  (Backend)    │  │  (Backend)    │  │  (Backend)    │
│   Port 4000   │  │   Port 4000   │  │   Port 4000   │
└───────┬───────┘  └───────┬───────┘  └───────┬───────┘
        │                  │                  │
        └──────────────────┼──────────────────┘
                           │
        ┌──────────────────┼──────────────────┐
        ▼                  ▼                  ▼
┌───────────────┐  ┌───────────────┐  ┌───────────────┐
│  PostgreSQL   │  │    Redis      │  │  Socket.IO    │
│  (Primary)    │  │  (Sessions,   │  │  (Real-time   │
│  + Read Replica│  │   Cache, Pub/Sub)│  │   Proctoring) │
└───────────────┘  └───────────────┘  └───────────────┘
```

---

## 13. NEXT IMMEDIATE ACTIONS

1. **Redesign Landing Page** (`/`) - Bright white, exam-focused, BPTPIA branding
2. **Create Exam Registration Flow** - Multi-step form with document upload
3. **Build Admit Card Page** - PDF generation with QR code
4. **Create Pre-Exam System Check** - Camera, mic, browser, network, SEB
5. **Integrate QuizEngine** into `/student/exam/live/:token` route
6. **Build Instant Result Page** - Score, rank, detailed analysis
7. **Create Test Center Admin UI** - CRUD, map, shifts, allocation
8. **Build Invigilator Dashboard** - Real-time monitoring
9. **Add VPN/Proxy Detection** - IP geolocation service integration
10. **End-to-End Test** with 500 concurrent users

---

*Document Version: 1.0*
*Target: BPTPIA B.Tech Entrance Exam 2025*
*Scale: 25,000 students, 50+ centers, Bihar state*