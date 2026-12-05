/**
 * UrbanShield AI — Citizen Dashboard Redesign Verification Tests
 * Verifies Citizen civic categories scoping, incident exclusion/mapping,
 * and Citizen navigation items while confirming shared incident categories remain intact.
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

const {
  CITIZEN_CIVIC_CATEGORIES,
  isCitizenCivicIncident,
  mapIncidentToCitizenCategory
} = await vite.ssrLoadModule('/src/config/citizenCategories.ts');

const { INCIDENT_CATEGORIES } = await vite.ssrLoadModule('/src/config/incidentCategories.ts');
const { ROLE_SIDEBAR_NAV } = await vite.ssrLoadModule('/src/config/navigation.ts');
const { incidentService } = await vite.ssrLoadModule('/src/services/incidentService.ts');

let passed = 0;
let failed = 0;

function assert(cond, msg) {
  if (!cond) throw new Error(msg || 'Assertion failed');
}

function test(name, fn) {
  try {
    fn();
    console.log(`  PASS: ${name}`);
    passed++;
  } catch (err) {
    console.error(`  FAIL: ${name} -> ${err.message}`);
    failed++;
  }
}

console.log('\n======================================================');
console.log('URBANSHIELD AI — CITIZEN DASHBOARD REDESIGN TESTS');
console.log('======================================================\n');

test('1. Citizen portal defines exactly the 7 everyday civic infrastructure categories', () => {
  assert(CITIZEN_CIVIC_CATEGORIES.length === 7, `Expected 7 categories, got ${CITIZEN_CIVIC_CATEGORIES.length}`);
  const labels = CITIZEN_CIVIC_CATEGORIES.map(c => c.label);
  assert(labels.includes('Potholes and damaged roads'));
  assert(labels.includes('Drainage and blocked drains'));
  assert(labels.includes('Waste and garbage accumulation'));
  assert(labels.includes('Damaged or non-functional streetlights'));
  assert(labels.includes('Bus stand and public transport infrastructure issues'));
  assert(labels.includes('Footpath and pedestrian infrastructure damage'));
  assert(labels.includes('Other civic and public infrastructure issues'));
});

test('2. Unrelated environmental/heat/water-stress categories excluded from Citizen dashboard feed', () => {
  const all = incidentService.getAllIncidents();
  const civic = all.filter(isCitizenCivicIncident);
  assert(civic.length > 0 && civic.length < all.length, 'Civic feed must exclude non-civic environmental incidents');
  assert(civic.every(i => !['extreme_heat', 'water_stress', 'environmental_risks'].includes(i.category)));
});

test('3. Shared Authority/Admin INCIDENT_CATEGORIES remain intact', () => {
  assert(INCIDENT_CATEGORIES.length === 10, `Expected 10 shared categories preserved, got ${INCIDENT_CATEGORIES.length}`);
});

test('4. Civic incidents map cleanly into the 7 Citizen categories', () => {
  const base = {
    id: 'KA-BLR-TEST-1',
    severity: 'moderate',
    status: 'under_verification',
    latitude: 12.97,
    longitude: 77.59,
    district: 'Bengaluru Urban',
    cityOrTown: 'Bengaluru',
    area: 'Indiranagar',
    reportedAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    reportCount: 1,
    dataSource: 'Citizen',
    verificationStatus: 'unverified'
  };

  assert(mapIncidentToCitizenCategory({ ...base, category: 'potholes', title: 'Pothole', description: 'Road crater' }).id === 'potholes_roads');
  assert(mapIncidentToCitizenCategory({ ...base, category: 'blocked_drainage', title: 'Blocked drain', description: 'SWD choked' }).id === 'drainage');
  assert(mapIncidentToCitizenCategory({ ...base, category: 'waste_accumulation', title: 'Garbage pile', description: 'Overflowing bin' }).id === 'waste');
  assert(mapIncidentToCitizenCategory({ ...base, category: 'other_civic', title: 'Broken streetlight on main road', description: 'Dark street' }).id === 'streetlights');
  assert(mapIncidentToCitizenCategory({ ...base, category: 'infrastructure_damage', title: 'Damaged bus stand roof', description: 'Bus stop shelter cracked' }).id === 'public_transport');
  assert(mapIncidentToCitizenCategory({ ...base, category: 'road_damage', title: 'Broken footpath slabs', description: 'Unsafe pedestrian walkway' }).id === 'footpaths');
  assert(mapIncidentToCitizenCategory({ ...base, category: 'other_civic', title: 'Damaged public railing', description: 'Civic hazard' }).id === 'other_infrastructure');
});

test('5. Citizen sidebar navigation contains all required Citizen portal destinations', () => {
  const items = ROLE_SIDEBAR_NAV.citizen.items;
  const labels = items.map(i => i.label);
  assert(labels.includes('Overview'));
  assert(labels.includes('Community Issues'));
  assert(labels.includes('Report a Problem'));
  assert(labels.includes('My Reports'));
  assert(labels.includes('Alerts'));
  assert(labels.includes('My Impact'));
  assert(labels.includes('Ask UrbanShield AI'));
});

await vite.close();

console.log('\n======================================================');
console.log(`CITIZEN DASHBOARD TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
console.log('======================================================\n');
if (failed > 0) process.exit(1);
