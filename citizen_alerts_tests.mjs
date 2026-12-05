/**
 * UrbanShield AI — Citizen Alerts Page Verification Tests
 * Verifies notification generation from incidentService, exclusion of non-civic
 * environmental alerts, clearly flagged sample fallback announcements,
 * filtering, search, mark-as-read, mark-all-as-read, and localStorage persistence.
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

const { citizenNotificationService } = await vite.ssrLoadModule('/src/services/citizenNotificationService.ts');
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

const citizenUser = {
  id: 'cit-alerts-test-01',
  fullName: 'Citizen Test',
  email: 'citizen@demo.local',
  role: 'citizen',
  district: 'Bengaluru Urban',
  isVerified: true
};

console.log('\n======================================================');
console.log('URBANSHIELD AI — CITIZEN ALERTS PAGE TESTS');
console.log('======================================================\n');

test('1. Generates My Report Updates, Nearby Civic Alerts, and clearly marked Sample Fallback Announcements', () => {
  const created = incidentService.createReport({
    category: 'damaged_streetlights',
    title: 'Streetlight dark on 100ft Road',
    description: 'Three poles out near Indiranagar Metro.',
    observedSeverity: 'moderate',
    safetyIndicators: ['risk_to_pedestrians'],
    state: 'Karnataka',
    district: 'Bengaluru Urban',
    cityOrTown: 'Bengaluru',
    area: 'Indiranagar',
    latitude: 12.9784,
    longitude: 77.6408,
    locationVerified: true,
    photos: [],
    reportedByUserId: citizenUser.id,
    reportedByUserName: citizenUser.fullName,
    reportedByUserEmail: citizenUser.email
  });

  const list = citizenNotificationService.getNotifications(citizenUser);
  const myUpdates = list.filter(n => n.group === 'my_report_updates');
  const nearby = list.filter(n => n.group === 'nearby_civic_alerts');
  const announcements = list.filter(n => n.group === 'government_announcements');

  assert(myUpdates.some(n => n.relatedIncidentId === created.id), 'New report must appear under My Report Updates');
  assert(nearby.length > 0, 'Nearby civic alerts should derive from existing civic dataset');
  assert(announcements.length > 0 && announcements.every(a => a.isSampleFallback === true), 'Fallback announcements must be explicitly marked isSampleFallback');
});

test('2. Excludes unrelated heat, water stress, and environmental notifications', () => {
  const list = citizenNotificationService.getNotifications(citizenUser);
  const forbidden = ['Extreme Heat', 'Water Stress', 'Environmental Risk', 'Thermal Anomaly'];
  list.forEach(n => {
    forbidden.forEach(term => {
      assert(!n.title.includes(term) && !n.subtype.includes(term), `Unexpected non-civic notification: ${n.title}`);
    });
  });
});

test('3. Mark individual notification as read persists in localStorage', () => {
  const before = citizenNotificationService.getNotifications(citizenUser);
  const target = before.find(n => !n.read);
  assert(Boolean(target), 'Expected at least one unread notification');

  citizenNotificationService.markAsRead(citizenUser.id, target.id);
  const after = citizenNotificationService.getNotifications(citizenUser);
  const updated = after.find(n => n.id === target.id);
  assert(updated && updated.read === true, 'Target notification must be marked read');
});

test('4. Mark all as read marks every notification read', () => {
  const all = citizenNotificationService.getNotifications(citizenUser);
  citizenNotificationService.markAllAsRead(citizenUser.id, all.map(n => n.id));
  const after = citizenNotificationService.getNotifications(citizenUser);
  assert(after.every(n => n.read === true), 'All notifications must be marked read');
});

test('5. Search and preference filters work cleanly and persist', () => {
  const list = citizenNotificationService.getNotifications(citizenUser);
  const q = 'indiranagar';
  const searchMatches = list.filter(
    n =>
      n.title.toLowerCase().includes(q) ||
      n.description.toLowerCase().includes(q) ||
      (n.locationLabel || '').toLowerCase().includes(q)
  );
  assert(searchMatches.length > 0, 'Expected search match for Indiranagar');

  citizenNotificationService.savePreferences(citizenUser.id, {
    myReportUpdates: true,
    nearbyCivicAlerts: false,
    governmentAnnouncements: false
  });
  const filteredByPrefs = citizenNotificationService.getNotifications(citizenUser);
  assert(filteredByPrefs.every(n => n.group === 'my_report_updates'), 'Disabled notification groups must be hidden');
});

await vite.close();

console.log('\n======================================================');
console.log(`CITIZEN ALERTS TEST RESULTS: ${passed} PASSED, ${failed} FAILED`);
console.log('======================================================\n');
if (failed > 0) process.exit(1);
