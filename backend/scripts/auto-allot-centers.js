require('dotenv').config();
const { v4: uuidv4 } = require('uuid');
const { Pool } = require('pg');

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: parseInt(process.env.DB_PORT || '5432'),
  database: process.env.DB_NAME || 'twelve_edu',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD,
});

async function autoAllotCenters(examId, options = {}) {
  const {
    strategy = 'preference_first', // 'preference_first' | 'nearest' | 'capacity_balanced'
    dryRun = false,
    shiftPreference = null, // 'morning' | 'afternoon' | null (both)
    examMode = 'online', // 'online' | 'offline' | 'hybrid'
    offlineModeCenters = null // Array of center codes for offline mode
  } = options;

  console.log(`\n=== AUTO CENTER ALLOTMENT FOR EXAM: ${examId} ===`);
  console.log(`Strategy: ${strategy}`);
  console.log(`Mode: ${examMode}`);
  console.log(`Dry run: ${dryRun}`);
  console.log(`Shift preference: ${shiftPreference || 'any'}\n`);

  // 1. Get all confirmed forms without admit cards
  const formsResult = await pool.query(`
    SELECT f.*,
      c1.code as pref1_code, c1.name as pref1_name, c1.city as pref1_city, c1.state as pref1_state,
      c2.code as pref2_code, c2.name as pref2_name, c2.city as pref2_city, c2.state as pref2_state,
      c3.code as pref3_code, c3.name as pref3_name, c3.city as pref3_city, c3.state as pref3_state
    FROM admission_forms f
    LEFT JOIN exam_centers c1 ON c1.id = f.exam_center_preference_1
    LEFT JOIN exam_centers c2 ON c2.id = f.exam_center_preference_2
    LEFT JOIN exam_centers c3 ON c3.id = f.exam_center_preference_3
    WHERE f.exam_id = $1
      AND f.status = 'CONFIRMED'
      AND NOT EXISTS (SELECT 1 FROM admit_cards ac WHERE ac.form_id = f.id)
    ORDER BY f.created_at ASC
  `, [examId]);

  const forms = formsResult.rows;
  console.log(`Found ${forms.length} confirmed forms without admit cards`);

  if (forms.length === 0) {
    console.log('No forms to process. Exiting.');
    return { allotted: 0, failed: 0, details: [] };
  }

  // 2. Get all active centers and shifts for this exam
  const centersResult = await pool.query(`
    SELECT ec.*,
      COALESCE(ec.allocated_capacity, 0) as allocated_capacity,
      (ec.total_capacity - COALESCE(ec.allocated_capacity, 0)) as available_capacity
    FROM exam_centers ec
    WHERE ec.exam_id = $1 AND ec.is_active = true
    ORDER BY ec.city, ec.code
  `, [examId]);

  const centers = centersResult.rows;
  console.log(`\nAvailable centers (${centers.length}):`);
  centers.forEach(c => {
    console.log(`  ${c.code} - ${c.name} (${c.city}, ${c.state}) - Capacity: ${c.total_capacity}, Allocated: ${c.allocated_capacity}, Available: ${c.available_capacity}`);
  });

  // 3. Get shifts for each center
  const shiftsResult = await pool.query(`
    SELECT es.*, ec.code as center_code
    FROM exam_shifts es
    JOIN exam_centers ec ON ec.id = es.exam_center_id
    WHERE es.exam_id = $1 AND es.is_active = true
    ORDER BY ec.code, es.shift_name
  `, [examId]);

  const allShifts = shiftsResult.rows;

  // Filter centers based on exam mode
  // For offline mode, only show Bihar centers
  // For online mode, all centers are available (but may have connectivity constraints)
  // For hybrid mode, all centers are available
  const isOfflineMode = examMode === 'offline' && offlineModeCenters && offlineModeCenters.length > 0;
  const offlineModeCentersSet = new Set(isOfflineMode ? offlineModeCenters : []);

  let filteredCenters = [];
  if (isOfflineMode) {
    filteredCenters = centers.filter(c => offlineModeCentersSet.has(c.code));
    console.log(`\n=== OFFLINE MODE: Limited to Bihar centers only ===`);
  } else if (examMode === 'online') {
    // Online mode: all centers available
    console.log(`\n=== ONLINE MODE: All centers available ===`);
    filteredCenters = [...centers];
  } else if (examMode === 'hybrid') {
    // Hybrid: all centers available
    console.log(`\n=== HYBRID MODE: All centers available ===`);
    filteredCenters = [...centers];
  }

  // Build lookup for offline mode eligibility
  const offlineCenterCodes = offlineModeCentersSet;

  console.log(`\nAvailable centers (${filteredCenters.length}):`);
  filteredCenters.forEach(c => {
    console.log(`  ${c.code} - ${c.name} (${c.city}, ${c.state}) - Capacity: ${c.total_capacity}, Allocated: ${c.allocated_capacity}, Available: ${c.available_capacity}`);
  });

  // 4. Build shift lookup by center
  const shiftsByCenter = {};
  allShifts.forEach(shift => {
    if (!shiftsByCenter[shift.exam_center_id]) {
      shiftsByCenter[shift.exam_center_id] = [];
    }
    shiftsByCenter[shift.exam_center_id].push(shift);
  });

  // 5. Process each form
  const results = {
    allotted: 0,
    failed: 0,
    details: []
  };

  // Update center capacities in memory for dry-run
  const centerCapacities = {};
  filteredCenters.forEach(c => {
    centerCapacities[c.id] = {
      total: c.total_capacity,
      allocated: c.allocated_capacity || 0,
      available: (c.total_capacity || 0) - (c.allocated_capacity || 0)
    };
  });

  const shiftCapacities = {};
  allShifts.forEach(s => {
    shiftCapacities[s.id] = {
      total: s.capacity,
      allocated: s.allocated_count || 0,
      available: (s.capacity || 0) - (s.allocated_count || 0)
    };
  });

  for (const form of forms) {
    const preferences = [];
    if (form.exam_center_preference_1) preferences.push({ centerId: form.exam_center_preference_1, priority: 1, code: form.pref1_code, name: form.pref1_name });
    if (form.exam_center_preference_2) preferences.push({ centerId: form.exam_center_preference_2, priority: 2, code: form.pref2_code, name: form.pref2_name });
    if (form.exam_center_preference_3) preferences.push({ centerId: form.exam_center_preference_3, priority: 3, code: form.pref3_code, name: form.pref3_name });

    let allotted = false;
    let allottedCenter = null;
    let allottedShift = null;
    let allottedReason = '';

    // Try preferences in order
    for (const pref of preferences) {
      const centerAvail = centerCapacities[pref.centerId];
      if (!centerAvail || centerAvail.available <= 0) {
        continue; // Center full

      }

      // In offline mode, only consider Bihar centers for preferences
      if (isOfflineMode && !offlineCenterCodes.has(pref.code)) {
        continue; // Skip non-Bihar centers in offline mode
      }

      // Get available shifts for this center
      const centerShifts = shiftsByCenter[pref.centerId] || [];
      const availableShifts = centerShifts.filter(s => {
        const shiftAvail = shiftCapacities[s.id];
        return shiftAvail && shiftAvail.available > 0 && (!shiftPreference || s.shift_name.toLowerCase().includes(shiftPreference.toLowerCase()));
      });

      if (availableShifts.length === 0) {
        continue; // No shifts available
      }

      // Select shift (first available, or based on form's shift_preference)
      let selectedShift = availableShifts[0];
      if (form.shift_preference) {
        const prefShift = availableShifts.find(s => s.shift_name.toLowerCase().includes(form.shift_preference.toLowerCase()));
        if (prefShift) selectedShift = prefShift;
      }

      // Allot!
      allotted = true;
      allottedCenter = pref;
      allottedShift = selectedShift;
      allottedReason = `Preference ${pref.priority} (${pref.code})`;

      // Update in-memory capacities
      centerCapacities[pref.centerId].allocated += 1;
      centerCapacities[pref.centerId].available -= 1;
      shiftCapacities[selectedShift.id].allocated += 1;
      shiftCapacities[selectedShift.id].available -= 1;

      break;
    }

    // If no preference worked, try any available center (fallback)
    // In offline mode, only fallback to Bihar centers
    if (!allotted) {
      for (const center of filteredCenters) {
        const centerAvail = centerCapacities[center.id];
        if (!centerAvail || centerAvail.available <= 0) continue;

        const centerShifts = shiftsByCenter[center.id] || [];
        const availableShifts = centerShifts.filter(s => {
          const shiftAvail = shiftCapacities[s.id];
          return shiftAvail && shiftAvail.available > 0 && (!shiftPreference || s.shift_name.toLowerCase().includes(shiftPreference.toLowerCase()));
        });

        if (availableShifts.length === 0) continue;

        const selectedShift = availableShifts[0];
        allotted = true;
        allottedCenter = { centerId: center.id, code: center.code, name: center.name };
        allottedShift = selectedShift;
        allottedReason = 'Fallback allocation';

        centerCapacities[center.id].allocated += 1;
        centerCapacities[center.id].available -= 1;
        shiftCapacities[selectedShift.id].allocated += 1;
        shiftCapacities[selectedShift.id].available -= 1;
        break;
      }
    }

    if (allotted) {
      results.allotted++;
      results.details.push({
        formNumber: form.form_number,
        candidateName: form.full_name,
        centerCode: allottedCenter.code,
        centerName: allottedCenter.name,
        shiftName: allottedShift.shift_name,
        shiftDate: allottedShift.shift_date,
        reason: allottedReason
      });
      console.log(`  ✅ ${form.form_number} -> ${allottedCenter.code} (${allottedShift.shift_name}) [${allottedReason}]`);
    } else {
      results.failed++;
      results.details.push({
        formNumber: form.form_number,
        candidateName: form.full_name,
        centerCode: null,
        centerName: null,
        shiftName: null,
        shiftDate: null,
        reason: 'No capacity available in any center'
      });
      console.log(`  ❌ ${form.form_number} -> FAILED [No capacity]`);
    }
  }

  // 6. If not dry run, actually generate admit cards
  if (!dryRun && results.allotted > 0) {
    console.log('\n--- Generating Admit Cards ---');
    const examResult = await pool.query('SELECT title FROM courses WHERE id = $1', [examId]);
    const examName = examResult.rows[0]?.title || 'B.Tech Entrance Exam';

    for (const detail of results.details) {
      if (!detail.centerCode) continue;

      // Find the form, center, shift
      const form = forms.find(f => f.form_number === detail.formNumber);
      const center = centers.find(c => c.code === detail.centerCode);
      const shift = allShifts.find(s => s.exam_center_id === center.id && s.shift_name === detail.shiftName);

      if (!form || !center || !shift) continue;

      // Generate admit card
      const admitCardId = uuidv4();
      const examCode = 'BTECH';
      const seqResult = await pool.query('SELECT COUNT(*) as cnt FROM admit_cards ac JOIN admission_forms f ON f.id = ac.form_id WHERE f.exam_id = $1', [examId]);
      const seq = parseInt(seqResult.rows[0].cnt) + 1;
      const admitCardNumber = `ADM${examCode}${String(seq).padStart(6, '0')}`;
      const rollNumber = `${center.code}${shift.shift_name.charAt(0)}${String(seq).padStart(4, '0')}`;

      await pool.query(`
        INSERT INTO admit_cards (
          id, form_id, admit_card_number, exam_center_id, exam_shift_id, roll_number, seat_number, lab_number, system_number,
          exam_name, exam_date, shift_name, reporting_time, gate_closing_time, exam_start_time, exam_end_time,
          center_name, center_address, center_code,
          candidate_name, candidate_photo_url, candidate_signature_url, father_name, mother_name, category, dob, gender,
          qr_code_data, qr_code_url, barcode_data,
          is_downloaded, downloaded_at, download_count, is_verified, verified_at, verified_by, generated_at, created_at, updated_at
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,$34,$35,$36,$37,$38,$39)
      `, [
        admitCardId, form.id, admitCardNumber, center.id, shift.id, rollNumber,
        '1', 'Lab 1', 'SYS001',
        examName, shift.shift_date, shift.shift_name, shift.reporting_time, shift.gate_closing_time,
        shift.start_time, shift.end_time, center.name, `${center.city}, ${center.state} ${center.pincode}`, center.code,
        form.full_name, form.photo_url, form.signature_url, form.father_name, form.mother_name, form.category, form.dob, form.gender,
        JSON.stringify({ formId: form.id, admitCardId, rollNumber }), null, admitCardNumber,
        false, null, 0, false, null, null, new Date().toISOString(), new Date().toISOString(), new Date().toISOString()
      ]);

      console.log(`  Generated: ${admitCardNumber} (Roll: ${rollNumber})`);
    }

    // Update center/shift allocation counts in DB
    // Only update centers that are in filteredCenters (Bihar centers for offline mode)
    const centersToUpdate = new Set(filteredCenters.map(c => c.id));
    for (const center of filteredCenters) {
      const newAllocated = centerCapacities[center.id].allocated;
      await pool.query('UPDATE exam_centers SET allocated_capacity = $1, updated_at = NOW() WHERE id = $2', [newAllocated, center.id]);
    }
    for (const shift of allShifts) {
      const centerId = shift.exam_center_id;
      if (centersToUpdate.has(centerId)) {
        const newAllocated = shiftCapacities[shift.id].allocated;
        await pool.query('UPDATE exam_shifts SET allocated_count = $1, updated_at = NOW() WHERE id = $2', [newAllocated, shift.id]);
      }
    }
  }

  // 7. Print summary
  console.log('\n=== ALLOTMENT SUMMARY ===');
  console.log(`Total processed: ${forms.length}`);
  console.log(`Successfully allotted: ${results.allotted}`);
  console.log(`Failed: ${results.failed}`);

  // Center-wise summary
  console.log('\nCenter-wise allocation:');
  for (const center of filteredCenters) {
    const cap = centerCapacities[center.id];
    if (cap && cap.allocated > 0) {
      console.log(`  ${center.code}: +${cap.allocated} (Total: ${cap.allocated}/${center.total_capacity})`);
    }
  }

  return results;
}

// Run if called directly
if (require.main === module) {
  const examId = process.argv[2] || '36c40896-ac79-4d18-aff7-35e29d620a0e';
  const dryRun = process.argv.includes('--dry-run');
  const strategy = process.argv.find(a => a.startsWith('--strategy='))?.split('=')[1] || 'preference_first';
  const shiftPref = process.argv.find(a => a.startsWith('--shift='))?.split('=')[1] || null;
  const examMode = process.argv.find(a => a.startsWith('--mode='))?.split('=')[1] || 'online';
  const offlineModeCentersArg = process.argv.find(a => a.startsWith('--offline-centers='))?.split('=')[1];
  const offlineModeCenters = offlineModeCentersArg ? offlineModeCentersArg.split(',') : null;

  autoAllotCenters(examId, { dryRun, strategy, shiftPreference: shiftPref, examMode, offlineModeCenters })
    .then(r => {
      console.log('\n✅ Auto allotment complete!');
      process.exit(0);
    })
    .catch(e => {
      console.error('❌ Error:', e.message);
      process.exit(1);
    });
}

module.exports = { autoAllotCenters };