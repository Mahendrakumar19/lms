# Automatic Center Allotment System

## Overview
This system automatically assigns test centers to confirmed admission forms based on student preferences for the B.Tech Entrance Exam.

## Features
- **Preference-based allocation**: Students provide 3 center preferences and shift preference during application
- **Capacity-aware**: Respects center and shift capacity limits
- **Fallback mechanism**: Automatically assigns to available centers if preferences are full
- **Admit card generation**: Creates admit cards with assigned center, shift, and roll number
- **Real-time updates**: Updates center allocation counts
- **Exam mode support**: Supports offline, online, and hybrid exam modes with location-based center filtering

## Exam Modes

### Online Mode
All centers are available for allocation. Candidates can be assigned to any active test center.

### Offline Mode
Only Bihar centers are available for allocation. Uses `offlineModeCenters` parameter to filter which centers are eligible. This is ideal for conducting offline exams in specific regions.

### Hybrid Mode
All centers are available, supporting both online proctored and offline exam types.

## API Endpoints

### POST /api/admissions/admin/centers/auto-allot
Automatic center allotment based on student preferences.

**Request Body:**
```json
{
  "examId": "uuid",
  "strategy": "preference_first",           // Options: preference_first, nearest, capacity_balanced
  "shiftPreference": "morning",             // Options: morning, afternoon, null (any)
  "examMode": "online",                     // Options: online, offline, hybrid
  "offlineModeCenters": ["PATNA01", "PATNA02", ...]  // Required for offline mode
}
```

**Response:**
```json
{
  "success": true,
  "data": {
    "allotted": 216,
    "failed": 0,
    "details": [
      {
        "formNumber": "BTECH000002",
        "candidateName": "Amit Kumar",
        "centerCode": "PATNA01",
        "centerName": "Patna College Center",
        "shiftName": "Morning",
        "shiftDate": "2026-12-19T18:30:00.000Z",
        "reason": "Preference 1 (PATNA01)"
      }
    ]
  }
}
```

### GET /api/admissions/admin/centers/auto-allot/preview
Preview allotment without committing changes.

**Query Parameters:**
- `examId` (required): Exam UUID
- `strategy`: Allotment strategy
- `shiftPreference`: Shift preference filter
- `examMode`: Exam mode (online/offline/hybrid)
- `offlineModeCenters`: Comma-separated list of center codes for offline mode

## Usage Examples

### Via CLI Script
```bash
# Dry run (preview only)
node scripts/auto-allot-centers.js <examId> --dry-run

# Run actual allotment
node scripts/auto-allot-centers.js <examId>

# With shift preference
node scripts/auto-allot-centers.js <examId> --shift=morning

# Offline mode for Bihar centers only
node scripts/auto-allot-centers.js <examId> --mode=offline --offline-centers=PATNA01,PATNA02,BGEL01,GAUA01,MUZF01,RCHG01,BUXA01,SAHI01,KHEJ01,DHAN01,BARA01,JAUH01

# Online mode (default - all centers available)
node scripts/auto-allot-centers.js <examId> --mode=online
```

### Via API (curl)

```bash
# Get token first
TOKEN=$(curl -s -X POST http://localhost:5000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"admin@test.com","password":"password"}' | jq -r '.data.accessToken')
```

#### Online Mode (All Centers Available)
```bash
# Execute for all centers
curl -X POST http://localhost:5000/api/admissions/admin/centers/auto-allot \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"examId":"YOUR_EXAM_ID", "examMode":"online"}'
```

#### Offline Mode (Bihar Centers Only)
```bash
# Execute for Bihar centers only
curl -X POST http://localhost:5000/api/admissions/admin/centers/auto-allot \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{
    "examId": "YOUR_EXAM_ID",
    "examMode": "offline",
    "offlineModeCenters": ["PATNA01", "PATNA02", "BGEL01", "GAUA01", "MUZF01", "RCHG01", "BUXA01", "SAHI01", "KHEJ01", "DHAN01", "BARA01", "JAUH01"]
  }'
```

#### Preview Mode
```bash
# Preview offline allotment
curl -X GET "http://localhost:5000/api/admissions/admin/centers/auto-allot/preview?examId=YOUR_EXAM_ID&examMode=offline&offlineModeCenters=PATNA01,PATNA02,BGEL01,GAUA01,MUZF01,RCHG01,BUXA01,SAHI01,KHEJ01,DHAN01,BARA01,JAUH01" \
  -H "Authorization: Bearer $TOKEN"
```

## Algorithm Details

1. **Fetch confirmed forms**: Gets all applications with CONFIRMED status without existing admit cards
2. **Load centers and shifts**: Retrieves active centers with capacity and available shifts
3. **Process each form**:
   - Try preference 1 → if center/shift available, allot
   - Try preference 2 → if center/shift available, allot
   - Try preference 3 → if center/shift available, allot
   - Fallback to any available center/shift
4. **Generate admit cards**: Creates admit cards with unique form number, admit card number, and roll number
5. **Update allocations**: Increments center and shift allocated counts

## Admit Card Format

- **Form Number**: `BTECH{6-digit-seq}` (e.g., BTECH000002)
- **Admit Card Number**: `ADM{BTECH}{12-digit-seq}` (e.g., ADMBTECH000002)
- **Roll Number**: `{CENTER_CODE}{SHIFT_INITIAL}{4-digit-seq}` (e.g., DEL001M0002)

## Database Schema

### Key Tables

**exam_centers**
- `id`, `code`, `name`, `city`, `state`, `pincode`
- `total_capacity`, `allocated_capacity`
- `exam_id`, `is_active`

**exam_shifts**
- `id`, `exam_center_id`, `exam_id`
- `shift_name`, `shift_date`
- `start_time`, `end_time`, `reporting_time`, `gate_closing_time`
- `capacity`, `allocated_count`

**admit_cards**
- `id`, `form_id`, `admit_card_number`, `roll_number`
- `exam_center_id`, `exam_shift_id`
- `center_code`, `center_name`, `shift_name`
- `exam_name`, `exam_date`
- `candidate_name`, `category`, `dob`, `gender`
- `generated_at`, `created_at`

## Running for 25,000 Students

1. Ensure all 25,000 applications are confirmed (payment completed)
2. Run the allotment endpoint:
```bash
npm run server && curl -X POST http://localhost:5000/api/admissions/admin/centers/auto-allot \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{"examId":"YOUR_EXAM_ID"}'
```

3. Monitor progress via logs
4. Verify admit cards via admin portal or API

### For Bihar Offline Exam Mode

When conducting offline exams in Bihar only, use the `examMode: "offline"` parameter with the list of Bihar centers:

```bash
curl -X POST http://localhost:5000/api/admissions/admin/centers/auto-allot \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $TOKEN" \
  -d '{
    "examId": "YOUR_EXAM_ID",
    "examMode": "offline",
    "offlineModeCenters": ["PATNA01", "PATNA02", "BGEL01", "GAUA01", "MUZF01", "RCHG01", "BUXA01", "SAHI01", "KHEJ01", "DHAN01", "BARA01", "JAUH01"]
  }'
```

This ensures all allocated students will only receive centers in Bihar for offline exam conduct.

## Error Handling

- Returns 400 if examId is missing
- Returns 401 if not authenticated
- Returns 403 if not admin
- Returns 500 on server errors

## Next Steps

1. Add WebSocket notifications for real-time allotment updates
2. Implement batch processing for very large volumes
3. Add queue-based processing for better scalability
4. Integrate with hall ticket PDF generation