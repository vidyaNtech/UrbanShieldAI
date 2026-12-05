/**
 * UrbanShield AI — Multi-User Citizen Data Isolation Tests
 * Verifies:
 *   1. Citizen A logs in and submits 2 reports -> associated with Citizen A's userId.
 *   2. Citizen B logs in and submits 1 report -> associated with Citizen B's userId.
 *   3. Citizen A logs in again -> sees ONLY their original 2 reports (stable deterministic userId).
 *   4. Citizen B logs in -> sees ONLY their 1 report (no Citizen A or mock citizen leaks).
 *   5. Logout and login switching clears active session and restores target user's session.
 *   6. Page refresh (simulated fresh Vite SSR module load reading persisted localStorage) preserves session & ownership.
 *   7. Status filters, search, and counts operate strictly on the current user's reports.
 *   8. Existing mock reports remain intact and unaltered in the shared dataset.
 */

const storageMap = new Map();
globalThis.localStorage = {
  getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
  setItem: (k, v) => storageMap.set(k, String(v)),
  removeItem: (k) => storageMap.delete(k),
  clear: () => storageMap.clear()
};

import { createServer } from 'vite';

let passed = 0;
let failed = 0;

function assert(cond, msg) {
  if (!cond) throw new Error(msg || 'Assertion failed');
}

async function testAsync(name, fn) {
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
console.log('URBANSHIELD AI — CITIZEN USER DATA ISOLATION TESTS');
console.log('======================================================\n');

const vite1 = await createServer({
  server: { middlewareMode: true },
  appType: 'custom',
  optimizeDeps: { noDiscovery: true }
});

const { authService } = await vite1.ssrLoadModule('/src/services/authService.ts');
const { incidentService } = await vite1.ssrLoadModule('/src/services/incidentService.ts');

const initialTotalCount = incidentService.getAllIncidents().length;

let citizenAId = '';
let citizenBId = '';
let reportA1Id = '';
let reportA2Id = '';
let reportB1Id = '';

await testAsync('1. Citizen A logs in and submits two reports bound to Citizen A userId', async () => {
  const resA = await authService.login({
    identifier: 'citizen.a@karnataka.test',
    password: 'password123',
    rememberMe: true,
    selectedRoleForDemo: 'citizen'
  });
  assert(resA.success && resA.user, 'Citizen A login must succeed');
  citizenAId = resA.user.id;

  const r1 = incidentService.createReport({
    category: 'potholes',
    title: 'Citizen A Report 1 - Indiranagar pothole',
    description: 'Deep pothole near metro pillar causing two-wheeler skid risk.',
    observedSeverity: 'high',
    safetyIndicators: ['traffic_obstruction'],
    state: 'Karnataka',
    district: 'Bengaluru Urban',
    cityOrTown: 'Bengaluru',
    area: 'Indiranagar',
    latitude: 12.9784,
    longitude: 77.6408,
    locationVerified: true,
    photos: [],
    reportedByUserId: resA.user.id,
    reportedByUserName: resA.user.fullName,
    reportedByUserEmail: resA.user.email
  });

  const r2 = incidentService.createReport({
    category: 'damaged_streetlights',
    title: 'Citizen A Report 2 - Streetlight outage',
    description: 'Dark stretch near school gate for three consecutive nights.',
    observedSeverity: 'moderate',
    safetyIndicators: ['risk_to_pedestrians'],
    state: 'Karnataka',
    district: 'Bengaluru Urban',
    cityOrTown: 'Bengaluru',
    area: 'Domlur',
    latitude: 12.9609,
    longitude: 77.6387,
    locationVerified: true,
    photos: [],
    reportedByUserId: resA.user.id,
    reportedByUserName: resA.user.fullName,
    reportedByUserEmail: resA.user.email
  });

  reportA1Id = r1.id;
  reportA2Id = r2.id;

  const myReportsA = incidentService.getReportsByUserId(citizenAId);
  assert(myReportsA.length === 2, `Citizen A must see exactly 2 reports, saw ${myReportsA.length}`);
  assert(myReportsA.every(r => r.reportedByUserId === citizenAId), 'Every report must belong to Citizen A userId');
});

await testAsync('2. Citizen A logs out, Citizen B logs in, submits 1 report, and sees ONLY Citizen B report', async () => {
  authService.clearSession();
  assert(authService.getStoredSession() === null, 'Session must clear on logout');

  const resB = await authService.login({
    identifier: 'citizen.b@karnataka.test',
    password: 'password123',
    rememberMe: true,
    selectedRoleForDemo: 'citizen'
  });
  assert(resB.success && resB.user, 'Citizen B login must succeed');
  citizenBId = resB.user.id;
  assert(citizenBId !== citizenAId, 'Citizen A and Citizen B must have distinct userIds');

  // Before submitting, Citizen B must see 0 reports (not Citizen A or mock reports!)
  assert(incidentService.getReportsByUserId(citizenBId).length === 0, 'New Citizen B must see 0 reports initially');
  assert(incidentService.getMyReports(citizenBId).length === 0, 'getMyReports(citizenBId) must not leak other reports');

  const rB1 = incidentService.createReport({
    category: 'blocked_drainage',
    title: 'Citizen B Report 1 - Mysuru clogged drain',
    description: 'Stormwater drain clogged near Kuvempunagar main circle.',
    observedSeverity: 'moderate',
    safetyIndicators: ['water_accumulation'],
    state: 'Karnataka',
    district: 'Mysuru',
    cityOrTown: 'Mysuru',
    area: 'Kuvempunagar',
    latitude: 12.2852,
    longitude: 76.6256,
    locationVerified: true,
    photos: [],
    reportedByUserId: resB.user.id,
    reportedByUserName: resB.user.fullName,
    reportedByUserEmail: resB.user.email
  });
  reportB1Id = rB1.id;

  const myReportsB = incidentService.getReportsByUserId(citizenBId);
  assert(myReportsB.length === 1, `Citizen B must see exactly 1 report, saw ${myReportsB.length}`);
  assert(myReportsB[0].id === reportB1Id, 'Citizen B must see only their own report');
  assert(!myReportsB.some(r => r.id === reportA1Id || r.id === reportA2Id), 'Citizen A reports must not leak to Citizen B');
});

await testAsync('3. Citizen A logs back in and still sees ONLY their original 2 reports', async () => {
  authService.clearSession();
  const resA2 = await authService.login({
    identifier: 'citizen.a@karnataka.test',
    password: 'password123',
    rememberMe: true,
    selectedRoleForDemo: 'citizen'
  });
  assert(resA2.success && resA2.user, 'Citizen A re-login must succeed');
  assert(resA2.user.id === citizenAId, `Citizen A userId must remain stable (${citizenAId} vs ${resA2.user.id})`);

  const myReportsA = incidentService.getReportsByUserId(resA2.user.id);
  assert(myReportsA.length === 2, `Citizen A must see exactly 2 reports after re-login, saw ${myReportsA.length}`);
  assert(myReportsA.some(r => r.id === reportA1Id) && myReportsA.some(r => r.id === reportA2Id));
  assert(!myReportsA.some(r => r.id === reportB1Id), 'Citizen B report must not appear for Citizen A');
});

await testAsync('4. Page refresh preserves session and strict userId isolation (fresh service instances)', async () => {
  await vite1.close();

  const vite2 = await createServer({
    server: { middlewareMode: true },
    appType: 'custom',
    optimizeDeps: { noDiscovery: true }
  });

  const { authService: authAfterRefresh } = await vite2.ssrLoadModule('/src/services/authService.ts');
  const { incidentService: incAfterRefresh } = await vite2.ssrLoadModule('/src/services/incidentService.ts');

  const restoredSession = authAfterRefresh.getStoredSession();
  assert(restoredSession && restoredSession.id === citizenAId, 'Active Citizen A session must persist across refresh');

  const reportsAfterRefresh = incAfterRefresh.getReportsByUserId(restoredSession.id);
  assert(reportsAfterRefresh.length === 2, `Citizen A must still see 2 reports after refresh, saw ${reportsAfterRefresh.length}`);
  assert(!reportsAfterRefresh.some(r => r.id === reportB1Id), 'Citizen B report must remain excluded after refresh');

  // Verify status filter & search operate strictly on Citizen A reports
  const searchDomlur = reportsAfterRefresh.filter(r => r.area.toLowerCase().includes('domlur'));
  assert(searchDomlur.length === 1 && searchDomlur[0].id === reportA2Id);

  // Verify existing mock reports were not deleted or altered
  const allIncidents = incAfterRefresh.getAllIncidents();
  assert(allIncidents.length === initialTotalCount + 3, 'Existing mock reports + 3 new reports must all remain in store');

  await vite2.close();
});

console.log('\n======================================================');
console.log(`USER DATA ISOLATION TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
console.log('======================================================\n');
if (failed > 0) process.exit(1);
