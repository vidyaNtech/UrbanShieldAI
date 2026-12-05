/**
 * UrbanShield AI — Citizen My Impact Page Verification Tests
 * Verifies strict userId-scoped report consistency with My Reports,
 * exact First Issue Resolved locking/unlocking rules across every status,
 * achievement progress thresholds (1, 3, 5), lifecycle synchronization,
 * localStorage syncFromStorage, and multi-account isolation.
 */

const storageMap = new Map();
globalThis.localStorage = {
  getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
  setItem: (k, v) => storageMap.set(k, String(v)),
  removeItem: (k) => storageMap.delete(k),
  clear: () => storageMap.clear()
};

import { createServer } from 'vite';

const vite = await createServer({
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
});

const { incidentService, getStatusDisplayName } = await vite.ssrLoadModule('/src/services/incidentService.ts');
const { authService } = await vite.ssrLoadModule('/src/services/authService.ts');
const { isCitizenCivicIncident } = await vite.ssrLoadModule('/src/config/citizenCategories.ts');
const {
  calculatePersonalImpactStats,
  computeCitizenAchievements,
  buildCitizenActivityTimeline,
  computeCategoryBreakdown,
  computeTimeSeriesBuckets,
  isIncidentResolved
} = await vite.ssrLoadModule('/src/utils/citizenImpact.ts');

let passed = 0;
let failed = 0;

function assert(cond, msg) {
  if (!cond) throw new Error(msg || 'Assertion failed');
}

async function test(name, fn) {
  try {
    await fn();
    console.log(`  PASS: ${name}`);
    passed++;
  } catch (err) {
    console.error(`  FAIL: ${name} -> ${err.message}`);
    failed++;
  }
}

console.log('\n======================================================');
console.log('URBANSHIELD AI — CITIZEN MY IMPACT PAGE TESTS');
console.log('======================================================\n');

await test('1. Brand-new citizen with 0 reports sees strictly 0 personal reports and all achievements locked', () => {
  const reports = incidentService.getReportsByUserId('brand-new-user-999');
  assert(reports.length === 0, `Expected 0 personal reports, got ${reports.length}`);

  const stats = calculatePersonalImpactStats(reports);
  const achievements = computeCitizenAchievements(stats);
  const timeline = buildCitizenActivityTimeline(reports);

  assert(stats.totalSubmitted === 0, 'Total submitted must be 0');
  assert(stats.resolved === 0, 'Resolved must be 0');
  assert(stats.inProgress === 0, 'In progress must be 0');
  assert(stats.communityContributions === 0, 'Community contributions must be 0');
  assert(achievements.every(a => !a.unlocked), 'All achievements must be locked for new citizen');
  assert(timeline.length === 0, 'Timeline must be empty');
});

await test('2. Submitted/In-Progress/Awaiting-Audit pothole never unlocks First Issue Resolved until final RESOLVED', async () => {
  const loginA = await authService.login({
    identifier: 'pesitm.citizen@karnataka.demo',
    password: 'password123',
    selectedRoleForDemo: 'citizen'
  });
  assert(loginA.success && loginA.user, 'Citizen A login must succeed');
  const citizenA = loginA.user;

  let syncEvents = 0;
  const unsub = incidentService.subscribe(() => {
    syncEvents++;
  });

  // Step 1-2: Citizen A submits pothole report (status: under_verification / SUBMITTED — Awaiting Verification)
  const report = incidentService.createReport({
    category: 'potholes',
    title: 'Deep Pothole Near the PESITM college',
    description: 'Large crater near main college gate causing two-wheeler skids.',
    observedSeverity: 'high',
    safetyIndicators: ['traffic_obstruction', 'risk_to_pedestrians'],
    state: 'Karnataka',
    district: 'Shivamogga',
    cityOrTown: 'Shivamogga',
    area: 'Sagara Road',
    latitude: 13.9299,
    longitude: 75.5681,
    locationVerified: true,
    photos: [
      { id: 'p-pesitm', name: 'pothole.png', size: 1024, dataUrl: 'data:image/png;base64,AAA', uploadedAt: new Date().toISOString() }
    ],
    reportedByUserId: citizenA.id,
    reportedByUserName: citizenA.fullName,
    reportedByUserEmail: citizenA.email
  });

  // Step 3: My Reports shows Awaiting Verification
  const myReportsStep1 = incidentService.getReportsByUserId(citizenA.id);
  assert(myReportsStep1.length === 1, `Expected 1 report for Citizen A, got ${myReportsStep1.length}`);
  assert(
    getStatusDisplayName(myReportsStep1[0].status) === 'SUBMITTED — Awaiting Verification',
    `Expected SUBMITTED — Awaiting Verification, got ${getStatusDisplayName(myReportsStep1[0].status)}`
  );

  // Step 4-5: My Impact shows 0 resolved issues, First Issue Resolved LOCKED
  let stats = calculatePersonalImpactStats(myReportsStep1);
  let achs = computeCitizenAchievements(stats);
  let firstReportAch = achs.find(a => a.id === 'first-report');
  let firstResolvedAch = achs.find(a => a.id === 'first-resolved');
  assert(stats.totalSubmitted === 1, `Expected totalSubmitted=1, got ${stats.totalSubmitted}`);
  assert(stats.resolved === 0, `Expected resolved=0 on submitted report, got ${stats.resolved}`);
  assert(stats.inProgress === 1, `Expected inProgress=1 on submitted report, got ${stats.inProgress}`);
  assert(stats.resolutionRate === 0, `Expected 0% resolution rate, got ${stats.resolutionRate}`);
  assert(firstReportAch.unlocked === true && firstReportAch.progressLabel === '1 / 1 report', 'First Report Submitted should unlock');
  assert(firstResolvedAch.unlocked === false && firstResolvedAch.progressLabel === '0 / 1 resolved', `First Issue Resolved must stay LOCKED, got ${JSON.stringify(firstResolvedAch)}`);

  // Step 6-7: Authority verifies, prioritizes, assigns, and moves to In Progress
  incidentService.verifyIncident({ incidentId: report.id, verifiedBy: 'Officer Rao', notes: 'Confirmed' });
  incidentService.prioritizeIncident({ incidentId: report.id, priority: 'high', actorName: 'Ops' });
  incidentService.assignIncident({ incidentId: report.id, assignedTeam: 'Shivamogga PWD Crew', assignedBy: 'Eng' });
  incidentService.startWork({ incidentId: report.id, startedBy: 'Crew Lead' });

  const myReportsInProgress = incidentService.getReportsByUserId(citizenA.id);
  assert(myReportsInProgress[0].status === 'in_progress', 'Report must be in_progress');
  stats = calculatePersonalImpactStats(myReportsInProgress);
  achs = computeCitizenAchievements(stats);
  firstResolvedAch = achs.find(a => a.id === 'first-resolved');
  let timeline = buildCitizenActivityTimeline(myReportsInProgress);
  assert(stats.resolved === 0, `Expected resolved=0 during in_progress, got ${stats.resolved}`);
  assert(stats.inProgress === 1, 'Expected inProgress=1 during in_progress');
  assert(firstResolvedAch.unlocked === false, 'First Issue Resolved must remain LOCKED while in_progress');
  assert(timeline.some(t => t.stageLabel === 'Work in progress'), 'Timeline must reflect Work in progress');

  // Intermediate check: resolution_submitted (Awaiting Audit) also must NOT unlock First Issue Resolved
  incidentService.submitResolution({
    incidentId: report.id,
    resolutionSummary: 'Hot-mix asphalt patched and compacted',
    workCompletionDate: '2026-12-03',
    submittedBy: 'Crew Lead'
  });
  stats = calculatePersonalImpactStats(incidentService.getReportsByUserId(citizenA.id));
  achs = computeCitizenAchievements(stats);
  assert(stats.resolved === 0, 'Awaiting audit (resolution_submitted) must NOT count as resolved');
  assert(achs.find(a => a.id === 'first-resolved').unlocked === false, 'First Issue Resolved must stay LOCKED while awaiting audit');

  // Step 8-10: Authority verifies resolution and marks RESOLVED
  incidentService.verifyResolution({
    incidentId: report.id,
    verifiedBy: 'Municipal Auditor',
    verificationNotes: 'Site inspected and confirmed repaired.'
  });

  const myReportsResolved = incidentService.getReportsByUserId(citizenA.id);
  assert(myReportsResolved[0].status === 'resolved', 'Report must be resolved');
  stats = calculatePersonalImpactStats(myReportsResolved);
  achs = computeCitizenAchievements(stats);
  timeline = buildCitizenActivityTimeline(myReportsResolved);
  firstResolvedAch = achs.find(a => a.id === 'first-resolved');

  assert(stats.resolved === 1, `Expected resolved=1 after verification, got ${stats.resolved}`);
  assert(stats.inProgress === 0, `Expected inProgress=0 after resolution, got ${stats.inProgress}`);
  assert(stats.resolutionRate === 100, `Expected 100% resolution rate, got ${stats.resolutionRate}`);
  assert(firstResolvedAch.unlocked === true && firstResolvedAch.progressLabel === '1 / 1 resolved', 'First Issue Resolved must UNLOCK once status is resolved');
  assert(timeline.some(t => t.stageLabel === 'Issue resolved'), 'Timeline must include Issue resolved milestone');
  assert(syncEvents >= 5, 'incidentService.subscribe must notify across status transitions');
  unsub();
});

await test('3. Every non-resolved IncidentStatus never qualifies as resolved & rejected reports exclude achievement credit', () => {
  const nonResolvedStatuses = [
    'submitted',
    'under_verification',
    'reported',
    'verified',
    'prioritized',
    'assigned',
    'in_progress',
    'under_service',
    'resolution_submitted',
    'awaiting_verification',
    'reopened',
    'rejected'
  ];

  for (const s of nonResolvedStatuses) {
    assert(isIncidentResolved(s) === false, `Status '${s}' must NEVER qualify as resolved`);
  }
  assert(isIncidentResolved('resolved') === true, "Only 'resolved' qualifies");

  // 1 rejected report alone must NOT unlock First Report Submitted or First Issue Resolved
  const rejectedOnly = [
    {
      id: 'KA-BLR-2026-9901',
      title: 'Duplicate submission',
      category: 'potholes',
      severity: 'low',
      status: 'rejected',
      latitude: 12.97,
      longitude: 77.59,
      district: 'Bengaluru Urban',
      cityOrTown: 'Bengaluru',
      area: 'MG Road',
      description: 'Duplicate entry',
      reportedAt: '2026-12-03T10:00:00Z',
      updatedAt: '2026-12-03T11:00:00Z',
      reportCount: 1,
      dataSource: 'Citizen Response App',
      verificationStatus: 'unverified'
    }
  ];
  const rejStats = calculatePersonalImpactStats(rejectedOnly);
  const rejAchs = computeCitizenAchievements(rejStats);
  assert(rejStats.totalSubmitted === 1, 'totalSubmitted includes user submitted row');
  assert(rejStats.validSubmitted === 0, 'rejected report must not count as validSubmitted');
  assert(rejStats.resolved === 0, 'rejected report must not count as resolved');
  assert(rejAchs.every(a => !a.unlocked), 'rejected report must not unlock any achievements');
});

await test('4. Community Contributor (3) and Active Neighbourhood Contributor (5) unlock strictly by valid civic count & isolated per userId', async () => {
  const loginB = await authService.login({
    identifier: 'citizen.two@karnataka.demo',
    password: 'password123',
    selectedRoleForDemo: 'citizen'
  });
  const citizenB = loginB.user;

  // Inject a legacy-style resolved report matching citizenB's EMAIL under a DIFFERENT userId
  // to prove userId-strict scoping ignores stale cross-user/old-id email records.
  incidentService.createReport({
    category: 'potholes',
    title: 'Legacy different-user resolved pothole',
    description: 'Submitted under a different user ID with same email.',
    observedSeverity: 'moderate',
    safetyIndicators: ['traffic_obstruction'],
    state: 'Karnataka',
    district: 'Bengaluru Urban',
    cityOrTown: 'Bengaluru',
    area: 'Indiranagar',
    latitude: 12.9716,
    longitude: 77.6412,
    locationVerified: true,
    photos: [],
    reportedByUserId: 'legacy_old_random_id_999',
    reportedByUserName: 'Old Session',
    reportedByUserEmail: citizenB.email
  });
  const legacyId = incidentService.getReportsByUserId('legacy_old_random_id_999')[0].id;
  incidentService.verifyIncident({ incidentId: legacyId, verifiedBy: 'Ops', notes: 'OK' });
  incidentService.prioritizeIncident({ incidentId: legacyId, priority: 'moderate', actorName: 'Ops' });
  incidentService.assignIncident({ incidentId: legacyId, assignedTeam: 'Crew', assignedBy: 'Eng' });
  incidentService.startWork({ incidentId: legacyId, startedBy: 'Lead' });
  incidentService.submitResolution({ incidentId: legacyId, resolutionSummary: 'Fixed', workCompletionDate: '2026-12-03', submittedBy: 'Lead' });
  incidentService.verifyResolution({ incidentId: legacyId, verifiedBy: 'Auditor', verificationNotes: 'Verified' });

  // Citizen B itself still has 0 reports and 0 achievements!
  assert(incidentService.getReportsByUserId(citizenB.id).length === 0, 'Citizen B must have 0 reports despite matching legacy email');

  // Create 3 valid civic reports for Citizen B
  for (let i = 1; i <= 3; i++) {
    incidentService.createReport({
      category: i === 1 ? 'damaged_streetlights' : i === 2 ? 'blocked_drainage' : 'waste_accumulation',
      title: `Citizen B Civic Report #${i}`,
      description: 'Valid citizen infrastructure observation.',
      observedSeverity: 'moderate',
      safetyIndicators: ['risk_to_pedestrians'],
      state: 'Karnataka',
      district: 'Bengaluru Urban',
      cityOrTown: 'Bengaluru',
      area: 'Jayanagar',
      latitude: 12.93 + i * 0.001,
      longitude: 77.58 + i * 0.001,
      locationVerified: true,
      photos: [],
      reportedByUserId: citizenB.id,
      reportedByUserName: citizenB.fullName,
      reportedByUserEmail: citizenB.email
    });
  }

  let bReports = incidentService.getReportsByUserId(citizenB.id);
  let bStats = calculatePersonalImpactStats(bReports);
  let bAchs = computeCitizenAchievements(bStats);
  assert(bReports.length === 3, `Expected 3 reports for Citizen B, got ${bReports.length}`);
  assert(bStats.resolved === 0, 'Citizen B has 0 resolved reports (must NOT inherit legacy email resolved report)');
  assert(bAchs.find(a => a.id === 'first-resolved').unlocked === false, 'Citizen B First Issue Resolved must be LOCKED');
  assert(bAchs.find(a => a.id === 'community-contributor').unlocked === true, '3 valid civic reports unlocks Community Contributor');
  assert(bAchs.find(a => a.id === 'active-neighbourhood').unlocked === false, '3/5 must keep Active Neighbourhood Contributor LOCKED');
  assert(computeCategoryBreakdown(bReports).length === 3, 'Category breakdown reflects Citizen B 3 categories');
  assert(computeTimeSeriesBuckets(bReports).length >= 1, 'Time series reflects Citizen B submissions');

  // Add 2 more valid reports (total 5 -> unlocks Active Neighbourhood Contributor)
  for (let i = 4; i <= 5; i++) {
    incidentService.createReport({
      category: 'footpath_damage',
      title: `Citizen B Civic Report #${i}`,
      description: 'Broken footpath slab.',
      observedSeverity: 'low',
      safetyIndicators: ['risk_to_pedestrians'],
      state: 'Karnataka',
      district: 'Bengaluru Urban',
      cityOrTown: 'Bengaluru',
      area: 'Jayanagar',
      latitude: 12.93 + i * 0.001,
      longitude: 77.58 + i * 0.001,
      locationVerified: true,
      photos: [],
      reportedByUserId: citizenB.id,
      reportedByUserName: citizenB.fullName,
      reportedByUserEmail: citizenB.email
    });
  }

  bReports = incidentService.getReportsByUserId(citizenB.id);
  bStats = calculatePersonalImpactStats(bReports);
  bAchs = computeCitizenAchievements(bStats);
  assert(bAchs.find(a => a.id === 'active-neighbourhood').unlocked === true, '5 valid civic reports unlocks Active Neighbourhood Contributor');
  assert(bAchs.find(a => a.id === 'first-resolved').unlocked === false, 'First Issue Resolved remains LOCKED until one is actually resolved');
});

await test('5. syncFromStorage refreshes cached store when localStorage is modified externally', () => {
  const loginA = incidentService.getAllIncidents()[0];
  const raw = JSON.parse(globalThis.localStorage.getItem('urbanshield_incidents_v2'));
  const target = raw.find(i => i.id === loginA.id);
  const originalTitle = target.title;
  target.title = `${originalTitle} [Synced]`;
  globalThis.localStorage.setItem('urbanshield_incidents_v2', JSON.stringify(raw));

  let notified = false;
  const unsub = incidentService.subscribe(() => {
    notified = true;
  });
  incidentService.syncFromStorage();
  unsub();

  const updated = incidentService.getIncidentById(loginA.id);
  assert(notified === true, 'syncFromStorage must notify subscribers when external localStorage changes');
  assert(updated.title === `${originalTitle} [Synced]`, 'syncFromStorage must refresh in-memory incidents');
});

await test('6. Neighbourhood impact metrics compute real counts from Bengaluru Urban civic reports', () => {
  const blrCivic = incidentService
    .getAllIncidents()
    .filter(isCitizenCivicIncident)
    .filter(i => i.district.toLowerCase() === 'bengaluru urban');
  const blrResolved = blrCivic.filter(i => isIncidentResolved(i.status));
  assert(blrCivic.length > 0 && blrResolved.length > 0, 'Expected real Bengaluru Urban civic & resolved records');
});

await vite.close();

console.log('\n======================================================');
console.log(`CITIZEN MY IMPACT TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
console.log('======================================================\n');
if (failed > 0) process.exit(1);
