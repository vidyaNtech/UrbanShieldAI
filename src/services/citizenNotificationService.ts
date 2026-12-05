/**
 * UrbanShield AI - Citizen Notification & Alerts Service
 * Derives citizen report updates and nearby civic alerts from incidentService,
 * provides clearly labeled prototype fallback announcements, and persists
 * read/unread state & preferences in localStorage.
 */

import { incidentService } from './incidentService';
import { isCitizenCivicIncident, mapIncidentToCitizenCategory } from '../config/citizenCategories';
import type { UrbanIncident, IncidentStatus } from '../types/incident';
import type { UserProfile } from '../types/auth';

export type CitizenNotificationGroup =
  | 'my_report_updates'
  | 'nearby_civic_alerts'
  | 'government_announcements';

export type CitizenNotificationSubtype =
  // My Report Updates
  | 'Complaint Submitted'
  | 'Complaint Under Review'
  | 'Complaint Assigned'
  | 'Work In Progress'
  | 'Complaint Resolved'
  | 'Additional Information Requested'
  // Nearby Civic Alerts
  | 'New Pothole Report'
  | 'Road Damage Report'
  | 'Blocked Drainage Report'
  | 'Waste Accumulation Report'
  | 'Damaged Streetlight'
  | 'Bus Stand Issue'
  | 'Other Public Infrastructure Issue'
  // Government Announcements (Sample Fallback)
  | 'Road Repair Announcement'
  | 'Public Infrastructure Maintenance'
  | 'Temporary Public Service Disruption'
  | 'Civic Service Announcement';

export interface CitizenNotification {
  id: string;
  group: CitizenNotificationGroup;
  subtype: CitizenNotificationSubtype;
  title: string;
  description: string;
  timestamp: string;
  read: boolean;
  relatedIncidentId?: string;
  locationLabel?: string;
  isSampleFallback?: boolean;
  iconName: string;
}

export interface CitizenNotificationPreferences {
  myReportUpdates: boolean;
  nearbyCivicAlerts: boolean;
  governmentAnnouncements: boolean;
}

const DEFAULT_PREFERENCES: CitizenNotificationPreferences = {
  myReportUpdates: true,
  nearbyCivicAlerts: true,
  governmentAnnouncements: true
};

const READ_STORAGE_PREFIX = 'urbanshield_citizen_read_notifs_v1_';
const PREF_STORAGE_PREFIX = 'urbanshield_citizen_notif_prefs_v1_';

/**
 * Clearly identified development fallback notices for the Government Announcements
 * filter tab since no live municipal broadcast backend is connected in this milestone.
 */
const SAMPLE_GOVERNMENT_ANNOUNCEMENTS: Omit<CitizenNotification, 'read'>[] = [
  {
    id: 'gov-sample-road-repair-01',
    group: 'government_announcements',
    subtype: 'Road Repair Announcement',
    title: 'Sample Civic Notice: Scheduled Carriageway Patching Window',
    description:
      'Development fallback example: Municipal road maintenance crews typically schedule asphalt patching along major arterial corridors between 10:00 PM and 5:00 AM to reduce commuter delays.',
    timestamp: '2026-10-28T09:00:00+05:30',
    locationLabel: 'Bengaluru Urban • Sample Notice',
    isSampleFallback: true,
    iconName: 'TrendingDown'
  },
  {
    id: 'gov-sample-infra-maint-02',
    group: 'government_announcements',
    subtype: 'Public Infrastructure Maintenance',
    title: 'Sample Civic Notice: Stormwater Drain Desilting & Streetlight Inspection',
    description:
      'Development fallback example: Ward engineering units conduct routine pre-monsoon drain clearing and LED streetlight pole inspections across priority pedestrian zones.',
    timestamp: '2026-10-27T17:30:00+05:30',
    locationLabel: 'Karnataka Civic Grid • Sample Notice',
    isSampleFallback: true,
    iconName: 'Building2'
  },
  {
    id: 'gov-sample-service-03',
    group: 'government_announcements',
    subtype: 'Temporary Public Service Disruption',
    title: 'Sample Civic Notice: Temporary Bus Bay & Footpath Diversion Notice',
    description:
      'Development fallback example: Citizens are advised to check municipal ward advisories for temporary bus shelter maintenance or pedestrian walkway diversions near junction works.',
    timestamp: '2026-10-26T14:15:00+05:30',
    locationLabel: 'Urban Transit Corridors • Sample Notice',
    isSampleFallback: true,
    iconName: 'Bus'
  }
];

function mapStatusToReportUpdate(status: IncidentStatus): {
  subtype: CitizenNotificationSubtype;
  titlePrefix: string;
  iconName: string;
} {
  switch (status) {
    case 'submitted':
      return { subtype: 'Complaint Submitted', titlePrefix: 'Complaint Submitted', iconName: 'FileText' };
    case 'under_verification':
    case 'reported':
      return { subtype: 'Complaint Under Review', titlePrefix: 'Complaint Under Review', iconName: 'Clock' };
    case 'verified':
    case 'prioritized':
    case 'assigned':
      return { subtype: 'Complaint Assigned', titlePrefix: 'Complaint Assigned', iconName: 'Briefcase' };
    case 'in_progress':
    case 'under_service':
      return { subtype: 'Work In Progress', titlePrefix: 'Work In Progress', iconName: 'Wrench' };
    case 'resolution_submitted':
    case 'awaiting_verification':
    case 'resolved':
      return { subtype: 'Complaint Resolved', titlePrefix: 'Complaint Resolved', iconName: 'CheckCircle2' };
    case 'reopened':
      return {
        subtype: 'Additional Information Requested',
        titlePrefix: 'Additional Information / Re-inspection Requested',
        iconName: 'AlertCircle'
      };
    case 'rejected':
    default:
      return { subtype: 'Complaint Under Review', titlePrefix: 'Complaint Status Updated', iconName: 'AlertTriangle' };
  }
}

function mapCivicIncidentToNearbySubtype(incident: UrbanIncident): {
  subtype: CitizenNotificationSubtype;
  iconName: string;
} {
  const citizenCat = mapIncidentToCitizenCategory(incident);
  switch (citizenCat.id) {
    case 'potholes_roads':
      return incident.category === 'road_damage'
        ? { subtype: 'Road Damage Report', iconName: 'TrendingDown' }
        : { subtype: 'New Pothole Report', iconName: 'AlertCircle' };
    case 'drainage':
      return { subtype: 'Blocked Drainage Report', iconName: 'Waves' };
    case 'waste':
      return { subtype: 'Waste Accumulation Report', iconName: 'Trash2' };
    case 'streetlights':
      return { subtype: 'Damaged Streetlight', iconName: 'Lightbulb' };
    case 'public_transport':
      return { subtype: 'Bus Stand Issue', iconName: 'Bus' };
    case 'footpaths':
    case 'other_infrastructure':
    default:
      return { subtype: 'Other Public Infrastructure Issue', iconName: 'Building2' };
  }
}

class CitizenNotificationService {
  private memoryReadStore: Map<string, Set<string>> = new Map();
  private memoryPrefStore: Map<string, CitizenNotificationPreferences> = new Map();
  private listeners: Set<() => void> = new Set();

  constructor() {
    incidentService.subscribe(() => {
      this.notifyListeners();
    });
  }

  private notifyListeners(): void {
    this.listeners.forEach(listener => {
      try {
        listener();
      } catch (err) {
        console.error('Error in citizenNotificationService listener', err);
      }
    });
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private getReadSet(userId: string): Set<string> {
    try {
      const raw = localStorage.getItem(`${READ_STORAGE_PREFIX}${userId}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return new Set(parsed.map(String));
        }
      }
    } catch {
      // Fallback to in-memory store
    }
    return new Set(this.memoryReadStore.get(userId) || []);
  }

  private saveReadSet(userId: string, readSet: Set<string>): void {
    const copy = new Set(readSet);
    this.memoryReadStore.set(userId, copy);
    try {
      localStorage.setItem(`${READ_STORAGE_PREFIX}${userId}`, JSON.stringify(Array.from(copy)));
    } catch {
      // Ignore storage quota errors
    }
    this.notifyListeners();
  }

  public getPreferences(userId: string): CitizenNotificationPreferences {
    try {
      const raw = localStorage.getItem(`${PREF_STORAGE_PREFIX}${userId}`);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<CitizenNotificationPreferences>;
        return {
          myReportUpdates: parsed.myReportUpdates ?? true,
          nearbyCivicAlerts: parsed.nearbyCivicAlerts ?? true,
          governmentAnnouncements: parsed.governmentAnnouncements ?? true
        };
      }
    } catch {
      // Fallback to memory
    }
    return this.memoryPrefStore.get(userId) || { ...DEFAULT_PREFERENCES };
  }

  public savePreferences(userId: string, prefs: CitizenNotificationPreferences): void {
    const clean: CitizenNotificationPreferences = {
      myReportUpdates: Boolean(prefs.myReportUpdates),
      nearbyCivicAlerts: Boolean(prefs.nearbyCivicAlerts),
      governmentAnnouncements: Boolean(prefs.governmentAnnouncements)
    };
    this.memoryPrefStore.set(userId, clean);
    try {
      localStorage.setItem(`${PREF_STORAGE_PREFIX}${userId}`, JSON.stringify(clean));
    } catch {
      // Ignore storage quota errors
    }
    this.notifyListeners();
  }

  public markAsRead(userId: string, notificationId: string): void {
    const readSet = this.getReadSet(userId);
    if (readSet.has(notificationId)) return;
    readSet.add(notificationId);
    this.saveReadSet(userId, readSet);
  }

  public markAllAsRead(userId: string, notificationIds: string[]): void {
    const readSet = this.getReadSet(userId);
    let changed = false;
    notificationIds.forEach(id => {
      if (!readSet.has(id)) {
        readSet.add(id);
        changed = true;
      }
    });
    if (changed) {
      this.saveReadSet(userId, readSet);
    }
  }

  public getNotifications(user: UserProfile): CitizenNotification[] {
    const readSet = this.getReadSet(user.id);
    const prefs = this.getPreferences(user.id);
    const items: CitizenNotification[] = [];

    // 1. My Report Updates (derived from actual citizen reports)
    const myReports = incidentService.getMyReports(user.id).filter(isCitizenCivicIncident);
    const myReportIdSet = new Set(myReports.map(r => r.id));

    if (prefs.myReportUpdates) {
      myReports.forEach(report => {
        const mapped = mapStatusToReportUpdate(report.status);
        const latestHistory = report.history && report.history.length > 0 ? report.history[0] : null;
        const ts = report.updatedAt || report.reportedAt;
        const id = `report-update-${report.id}-${report.status}`;

        let desc = `${report.title} (${report.area}, ${report.cityOrTown}).`;
        if (report.status === 'resolved' && report.resolutionSummary) {
          desc = `${report.title} — ${report.resolutionSummary}`;
        } else if (report.assignedTeam) {
          desc = `${report.title} • Assigned to ${report.assignedTeam}.`;
        } else if (latestHistory?.action) {
          desc = `${report.title} • ${latestHistory.action}.`;
        }

        items.push({
          id,
          group: 'my_report_updates',
          subtype: mapped.subtype,
          title: `${mapped.titlePrefix}: ${report.id}`,
          description: desc,
          timestamp: ts,
          read: readSet.has(id),
          relatedIncidentId: report.id,
          locationLabel: `${report.area}, ${report.district}`,
          iconName: mapped.iconName
        });
      });
    }

    // 2. Nearby Civic Alerts (derived from existing civic issues in user's district or community feed)
    if (prefs.nearbyCivicAlerts) {
      const userDistrictLower = (user.district || '').toLowerCase();
      const allCivic = incidentService
        .getAllIncidents()
        .filter(isCitizenCivicIncident)
        .filter(inc => !myReportIdSet.has(inc.id));

      // Prefer issues in the citizen's district first, then other civic reports
      const sortedCivic = [...allCivic].sort((a, b) => {
        const aLocal = userDistrictLower && a.district.toLowerCase() === userDistrictLower ? 1 : 0;
        const bLocal = userDistrictLower && b.district.toLowerCase() === userDistrictLower ? 1 : 0;
        if (aLocal !== bLocal) return bLocal - aLocal;
        return new Date(b.reportedAt).getTime() - new Date(a.reportedAt).getTime();
      });

      sortedCivic.slice(0, 12).forEach(inc => {
        const mapped = mapCivicIncidentToNearbySubtype(inc);
        const id = `nearby-civic-${inc.id}`;
        items.push({
          id,
          group: 'nearby_civic_alerts',
          subtype: mapped.subtype,
          title: `${mapped.subtype} in ${inc.area}`,
          description: `${inc.title} (${inc.cityOrTown}, ${inc.district}).`,
          timestamp: inc.reportedAt,
          read: readSet.has(id),
          relatedIncidentId: inc.id,
          locationLabel: `${inc.area}, ${inc.district}`,
          iconName: mapped.iconName
        });
      });
    }

    // 3. Government Announcements (clearly marked development fallback notices)
    if (prefs.governmentAnnouncements) {
      SAMPLE_GOVERNMENT_ANNOUNCEMENTS.forEach(sample => {
        items.push({
          ...sample,
          read: readSet.has(sample.id)
        });
      });
    }

    // Sort newest first
    return items.sort((a, b) => {
      const tA = new Date(a.timestamp).getTime();
      const tB = new Date(b.timestamp).getTime();
      return (isNaN(tB) ? 0 : tB) - (isNaN(tA) ? 0 : tA);
    });
  }
}

export const citizenNotificationService = new CitizenNotificationService();
