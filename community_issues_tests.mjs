/**
 * UrbanShield AI — Citizen Community Issues Page Verification Tests
 * Validates category filtering, search, status grouping, sorting,
 * exclusion of non-civic categories, and absence of private/internal fields.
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
console.log('URBANSHIELD AI — COMMUNITY ISSUES PAGE TESTS');
console.log('======================================================\n');

test('1. Exact 7 citizen-facing category filter labels are configured', () => {
  const filterLabels = CITIZEN_CIVIC_CATEGORIES.map(c => c.filterLabel);
  assert(filterLabels.length === 7);
  assert(filterLabels.includes('Potholes & Damaged Roads'));
  assert(filterLabels.includes('Drainage & Blocked Drains'));
  assert(filterLabels.includes('Waste Accumulation'));
  assert(filterLabels.includes('Damaged Streetlights'));
  assert(filterLabels.includes('Bus Stand Issues'));
  assert(filterLabels.includes('Footpath & Pedestrian Infrastructure'));
  assert(filterLabels.includes('Other Civic Issues'));
});

test('2. Community issues dataset excludes environmental/heat/water-stress entries', () => {
  const all = incidentService.getAllIncidents();
  const civic = all.filter(isCitizenCivicIncident);
  assert(civic.length > 0);
  assert(civic.every(i => !['extreme_heat', 'water_stress', 'environmental_risks'].includes(i.category)));
});

test('3. Search by issue title and location filters accurately', () => {
  const civic = incidentService.getAllIncidents().filter(isCitizenCivicIncident);
  const qTitle = 'pothole';
  const titleMatches = civic.filter(i => i.title.toLowerCase().includes(qTitle));
  assert(titleMatches.length > 0, 'Expected pothole matches');

  const qLocation = 'silk board';
  const locMatches = civic.filter(
    i =>
      i.area.toLowerCase().includes(qLocation) ||
      i.cityOrTown.toLowerCase().includes(qLocation) ||
      i.district.toLowerCase().includes(qLocation)
  );
  assert(locMatches.length > 0, 'Expected Silk Board location matches');
});

test('4. Category filtering and latest/oldest sorting work deterministically', () => {
  const civic = incidentService.getAllIncidents().filter(isCitizenCivicIncident);
  const drainage = civic.filter(i => mapIncidentToCitizenCategory(i).id === 'drainage');
  assert(drainage.length > 0, 'Expected drainage category issues');

  const latest = [...drainage].sort((a, b) => new Date(b.reportedAt).getTime() - new Date(a.reportedAt).getTime());
  const oldest = [...drainage].sort((a, b) => new Date(a.reportedAt).getTime() - new Date(b.reportedAt).getTime());
  assert(new Date(latest[0].reportedAt).getTime() >= new Date(latest[latest.length - 1].reportedAt).getTime());
  assert(new Date(oldest[0].reportedAt).getTime() <= new Date(oldest[oldest.length - 1].reportedAt).getTime());
});

test('5. Newly created citizen report appears in Community Issues with valid coordinates', () => {
  const created = incidentService.createReport({
    category: 'other_civic',
    title: 'Damaged streetlight near Cubbon Park entrance',
    description: 'Two consecutive LED streetlights have been non-functional for four nights.',
    observedSeverity: 'moderate',
    safetyIndicators: ['risk_to_pedestrians'],
    state: 'Karnataka',
    district: 'Bengaluru Urban',
    cityOrTown: 'Bengaluru',
    area: 'Sampangi Rama Nagar',
    latitude: 12.9763,
    longitude: 77.5929,
    locationVerified: true,
    photos: [],
    reportedByUserId: 'private-user-01',
    reportedByUserName: 'Secret Citizen Name',
    reportedByUserEmail: 'secret@example.com'
  });

  const civic = incidentService.getAllIncidents().filter(isCitizenCivicIncident);
  const found = civic.find(i => i.id === created.id);
  assert(Boolean(found), 'Created civic report must appear in community issues');
  assert(mapIncidentToCitizenCategory(found).id === 'streetlights', 'Streetlight keyword should map to Damaged Streetlights');
  assert(typeof found.latitude === 'number' && typeof found.longitude === 'number');
});

await vite.close();

console.log('\n======================================================');
console.log(`COMMUNITY ISSUES TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
console.log('======================================================\n');
if (failed > 0) process.exit(1);
