# Twelve Edu LMS - Udemy-like Design Mockups

## Dashboard Overview

### Admin Dashboard Layout
```
┌─────────────────────────────────────────────────────────────────┐
│ Header: Logo | Search | Notifications | User Avatar            │
├─────────────────────────────────────────────────────────────────┤
│ Sidebar:                                                       │
│  📊 Dashboard  📚 Courses  👤 Students  💰 Payments             │
│  🔒 Security  ⚙️ Settings  🔄 Toggles  📈 Analytics            │
├─────────────────────────────────────────────────────────────────┤
│ Main Content:                                                   │
│                                                                 │
│  ┌───────────────────────┐  ┌───────────────────────┐          │
│  │  Total Students      │  │  Active Courses       │          │
│  │  2,548              │  │  42                   │          │
│  │                       │  │                       │          │
│  │  📈 +12% MoM         │  │  📚 15 Published      │          │
│  └───────────────────────┘  └───────────────────────┘          │
│                                                                 │
│  ┌───────────────────────┐  ┌───────────────────────┐          │
│  │  Revenue This Month  │  │  Exam Pass Rate       │          │
│  │  ₹ 1.24 Lakhs       │  │  87%                  │          │
│  │                       │  │                       │          │
│  │  💰 +8% MoM          │  │  🎯 On Track          │          │
│  └───────────────────────┘  └───────────────────────┘          │
│                                                                 │
│  Recent Activity Timeline                                    ↕   │
│  [Student] John Doe enrolled in "UPSC Courses"               ↕   │
│  [Faculty] Dr. Sharma uploaded "Geo Geography PDF"         ↕   │
│  [System] Payment processed for order #1234                ↕   │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

### Student Dashboard (Udemy-like)
```
┌─────────────────────────────────────────────────────────────────┐
│ Header: Logo | Courses | My Learning | Progress | Settings    │
├─────────────────────────────────────────────────────────────────┤
│ Welcome, John!        🎯 Continue Learning                  │
│                       ┌─────────────────────────────────────┐ │
│                       │  📚 UPSC Complete Course            │ │
│                       │  "Indian Polity" - 30% Complete      │ │
│                       │  ┌───────────────────────────────┐   │ │
│                       │  │███████░░░░░░░░░░░░░░░░░░░░░░░│   │ │
│                       │  └───────────────────────────────┘   │ │
│                       │  ▶ Continue Video                   │ │
│                       └─────────────────────────────────────┘ │
│                                                                 │
│  My Courses                                                     │
│  ┌───────────────────────────────────────────────────────────┐ │
│  │  🎓 Complete UPSC Course                               │ │
│  │  Instructor: Dr. Sharma                                  │ │
│  │  ⭐ 4.7 (2,341 reviews)                                   │ │
│  │  💰 ₹4,999  🆓                                            │ │
│  │  Progress: ████████░░ 82%                                 │ │
│  │  [Resume] [Certificate]                                  │ │
│  └───────────────────────────────────────────────────────────┘ │
│                                                                 │
│  ┌───────────────────────────────────────────────────────────┐ │
│  │  📊 Mathematics for UPSC                                │ │
│  │  Instructor: Raj Verma                                   │ │
│  │  ⭐ 4.5 (1,203 reviews)                                   │ │
│  │  💰 ₹3,999                                                 │ │
│  │  Progress: ████████████████░░░ 95%                         │ │
│  │  [Resume] [Wishlist]                                       │ │
│  └───────────────────────────────────────────────────────────┘ │
│                                                                 │
│  Continue Watching                                               │
│  ▶ Chapter 5: Indian Constitution (Video)                         │
│  ▶ Chapter 3: Modern History Timeline (Video)                   │
│  ▶ Chapter 2: Geography Basics (Video)                          │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

## Feature Toggle Design (Admin)

### Modern Toggle Switch Design
```
┌─────────────────────────────────────────────────────────────────┐
│ Feature Toggles                                                 │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  Exam Core                                                      │
│  ┌─────────────────────────────────────────────────────────────┐ │
│  │ 📝 Exam System        [●──────] ON   /   OFF               │ │
│  │ 📷 AI Proctoring      [●──────] ON   /   OFF               │ │
│  │ 📹 Force Camera       [○──────] OFF  /   ON                │ │
│  │ ⚡ Immediate Results   [●──────] ON   /   OFF               │ │
│  └─────────────────────────────────────────────────────────────┘ │
│                                                                 │
│  Security                                                       │
│  ┌─────────────────────────────────────────────────────────────┐ │
│  │ 🔗 Session Binding     [●──────] ON   /   OFF               │ │
│  │ 🛡️ VPN/Proxy Detection [●──────] ON   /   OFF               │ │
│  │ 🔐 Question Encryption  [○──────] OFF  /   ON                │ │
│  │ 🔒 Safe Exam Browser   [○──────] OFF  /   ON                │ │
│  └─────────────────────────────────────────────────────────────┘ │
│                                                                 │
│  System                                                         │
│  ┌─────────────────────────────────────────────────────────────┐ │
│  │ 💳 Payments           [●──────] ON   /   OFF               │ │
│  │ 🔧 Maintenance Mode   [○──────] OFF  /   ON                │ │
│  └─────────────────────────────────────────────────────────────┘ │
│                                                                 │
│  ┌─────────────────────────────────────────────────────────────┐ │
│  │ ⚠️ DANGER: Disable All Exams (Emergency Button)            │ │
│  │    [🔴 DISABLE EXAMS]                                       │ │
│  └─────────────────────────────────────────────────────────────┘ │
│                                                                 │
└─────────────────────────────────────────────────────────────────┘
```

## Color Palette (Udemy-inspired)

```
Primary Colors:
- Primary Blue: #1D4ED8 (brand color)
- Success Green: #22C55E
- Warning Amber: #F59E0B
- Danger Rose: #F43F5E

Background Colors:
- Background: #FFFFFF
- Card: #FFFFFF
- Border: #E5E5E5
- Muted: #F5F5F5

Text Colors:
- Primary: #000000
- Secondary: #000000 (60% opacity)
- Link: #2563EB
```

## Key Features for Udemy-like Experience

1. **Course Cards with Progress Visualization**
   - Thumbnail image
   - Course title & instructor
   - Rating stars
   - Progress bar
   - Enroll button with price

2. **Interactive Video Player**
   - Chapter navigation sidebar
   - Downloadable resources
   - Speed controls
   - Comments section

3. **Smart Search & Filtering**
   - Search by course name, instructor
   - Filter by category, rating
   - Sort by popularity, price, duration

4. **Certificate Generation**
   - Automatic certificate on 100% completion
   - Shareable PDF certificate
   - Verification URL

5. **Discussion Forums**
   - Q&A sections per lecture
   - Instructor responses
   - Peer discussions

## Implementation Notes

The design system in `/frontend/src/components/ui/design-system.tsx` already provides:
- Button component with multiple variants
- Card component for course cards
- Badge component for status indicators
- Progress bar for completion visualization
- Alert for notifications
- Modal for dialogs
- ToggleSwitch component (newly added)

For the Udemy-like design aesthetic, you can:
1. Use gradient backgrounds for header sections
2. Add subtle shadows to cards (already implemented)
3. Use hover animations for interactive elements
4. Implement progress bars for course completion
5. Add star ratings display