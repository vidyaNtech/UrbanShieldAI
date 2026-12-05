import {
  CITIZEN_CIVIC_CATEGORIES,
  isCitizenCivicIncident,
  mapIncidentToCitizenCategory,
  type CitizenCivicCategory,
  type CitizenCivicCategoryId
} from '../config/citizenCategories';
import type { IncidentStatus, UrbanIncident } from '../types/incident';

export type ActivityStageLabel =
  | 'Report submitted'
  | 'Report acknowledged'
  | 'Work in progress'
  | 'Awaiting audit'
  | 'Issue resolved'
  | 'Report not accepted';

export interface CitizenPersonalStats {
  totalSubmitted: number;
  validSubmitted: number;
  validCivicSubmitted: number;
  resolved: number;
  inProgress: number;
  rejected: number;
  photoEvidenceCount: number;
  communityContributions: number;
  resolutionRate: number;
}

export interface CitizenAchievement {
  id: 'first-report' | 'first-resolved' | 'community-contributor' | 'active-neighbourhood';
  title: string;
  description: string;
  unlocked: boolean;
  progressCurrent: number;
  progressTarget: number;
  progressLabel: string;
  iconName: string;
}

export interface CitizenCategoryBreakdownItem extends CitizenCivicCategory {
  count: number;
  percent: number;
}

export interface CitizenTimeSeriesBucket {
  key: string;
  label: string;
  count: number;
  resolved: number;
}

export interface CitizenTimelineMilestone {
  id: string;
  incidentId: string;
  reportTitle: string;
  categoryLabel: string;
  categoryColor: string;
  categoryBg: string;
  categoryBorder: string;
  categoryIcon: string;
  stageLabel: ActivityStageLabel;
  currentStatus: IncidentStatus;
  timestamp: string;
}

/**
 * Only incidents in the final 'resolved' state qualify as resolved.
 * Never counts submitted, under_verification, verified, prioritized, assigned,
 * in_progress, under_service, resolution_submitted, awaiting_verification,
 * reopened, or rejected reports.
 */
export function isIncidentResolved(status: IncidentStatus): boolean {
  return status === 'resolved';
}

export function isIncidentRejected(status: IncidentStatus): boolean {
  return status === 'rejected';
}

export function isIncidentPendingOrInProgress(status: IncidentStatus): boolean {
  return status !== 'resolved' && status !== 'rejected';
}

export function isValidSubmittedReport(report: UrbanIncident): boolean {
  return !isIncidentRejected(report.status);
}

export function isValidSubmittedCivicReport(report: UrbanIncident): boolean {
  return !isIncidentRejected(report.status) && isCitizenCivicIncident(report);
}

export function mapStatusToActivityStage(status: IncidentStatus): ActivityStageLabel {
  if (status === 'resolved') return 'Issue resolved';
  if (status === 'rejected') return 'Report not accepted';
  if (status === 'resolution_submitted' || status === 'awaiting_verification') {
    return 'Awaiting audit';
  }
  if (status === 'in_progress' || status === 'under_service' || status === 'reopened') {
    return 'Work in progress';
  }
  if (status === 'verified' || status === 'prioritized' || status === 'assigned') {
    return 'Report acknowledged';
  }
  return 'Report submitted';
}

export function calculatePersonalImpactStats(personalReports: UrbanIncident[]): CitizenPersonalStats {
  const totalSubmitted = personalReports.length;
  const validReports = personalReports.filter(isValidSubmittedReport);
  const validSubmitted = validReports.length;
  const validCivicSubmitted = personalReports.filter(isValidSubmittedCivicReport).length;
  const resolved = personalReports.filter(r => isIncidentResolved(r.status)).length;
  const rejected = personalReports.filter(r => isIncidentRejected(r.status)).length;
  const inProgress = personalReports.filter(r => isIncidentPendingOrInProgress(r.status)).length;
  const photoEvidenceCount = validReports.reduce(
    (sum, r) => sum + (r.evidencePhotos?.length || r.imageUrls?.length || 0),
    0
  );
  const communityContributions = validSubmitted + photoEvidenceCount;
  const resolutionRate = totalSubmitted > 0 ? Math.round((resolved / totalSubmitted) * 100) : 0;

  return {
    totalSubmitted,
    validSubmitted,
    validCivicSubmitted,
    resolved,
    inProgress,
    rejected,
    photoEvidenceCount,
    communityContributions,
    resolutionRate
  };
}

export function computeCitizenAchievements(stats: CitizenPersonalStats): CitizenAchievement[] {
  const validSubmitted = stats.validSubmitted;
  const validCivic = stats.validCivicSubmitted;
  const resolved = stats.resolved;

  return [
    {
      id: 'first-report',
      title: 'First Report Submitted',
      description: 'Submit your first valid civic infrastructure report.',
      unlocked: validSubmitted >= 1,
      progressCurrent: Math.min(validSubmitted, 1),
      progressTarget: 1,
      progressLabel: `${Math.min(validSubmitted, 1)} / 1 report`,
      iconName: 'PlusCircle'
    },
    {
      id: 'first-resolved',
      title: 'First Issue Resolved',
      description: 'Have one of your reported civic issues resolved.',
      unlocked: resolved >= 1,
      progressCurrent: Math.min(resolved, 1),
      progressTarget: 1,
      progressLabel: `${Math.min(resolved, 1)} / 1 resolved`,
      iconName: 'CheckCircle2'
    },
    {
      id: 'community-contributor',
      title: 'Community Contributor',
      description: 'Submit 3 or more valid civic reports.',
      unlocked: validCivic >= 3,
      progressCurrent: Math.min(validCivic, 3),
      progressTarget: 3,
      progressLabel: `${Math.min(validCivic, 3)} / 3 reports`,
      iconName: 'Award'
    },
    {
      id: 'active-neighbourhood',
      title: 'Active Neighbourhood Contributor',
      description: 'Submit 5 or more valid civic reports to improve your locality.',
      unlocked: validCivic >= 5,
      progressCurrent: Math.min(validCivic, 5),
      progressTarget: 5,
      progressLabel: `${Math.min(validCivic, 5)} / 5 reports`,
      iconName: 'TrendingUp'
    }
  ];
}

export function computeTimeSeriesBuckets(personalReports: UrbanIncident[]): CitizenTimeSeriesBucket[] {
  if (personalReports.length === 0) return [];

  const uniqueMonths = new Set<string>();
  personalReports.forEach(r => {
    const d = new Date(r.reportedAt);
    if (!isNaN(d.getTime())) {
      uniqueMonths.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
    }
  });

  const groupByDay = uniqueMonths.size <= 1;
  const bucketMap = new Map<string, CitizenTimeSeriesBucket>();

  [...personalReports]
    .sort((a, b) => new Date(a.reportedAt).getTime() - new Date(b.reportedAt).getTime())
    .forEach(r => {
      const d = new Date(r.reportedAt);
      if (isNaN(d.getTime())) return;
      const key = groupByDay
        ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
        : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = groupByDay
        ? d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
        : d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' });

      const existing = bucketMap.get(key) || { key, label, count: 0, resolved: 0 };
      existing.count += 1;
      if (isIncidentResolved(r.status)) existing.resolved += 1;
      bucketMap.set(key, existing);
    });

  return Array.from(bucketMap.values()).slice(-6);
}

export function computeCategoryBreakdown(personalReports: UrbanIncident[]): CitizenCategoryBreakdownItem[] {
  const counts: Record<CitizenCivicCategoryId, number> = {
    potholes_roads: 0,
    drainage: 0,
    waste: 0,
    streetlights: 0,
    public_transport: 0,
    footpaths: 0,
    other_infrastructure: 0
  };
  personalReports.forEach(r => {
    const cat = mapIncidentToCitizenCategory(r);
    counts[cat.id] += 1;
  });
  return CITIZEN_CIVIC_CATEGORIES
    .map(cat => ({
      ...cat,
      count: counts[cat.id] || 0,
      percent:
        personalReports.length > 0
          ? Math.round(((counts[cat.id] || 0) / personalReports.length) * 100)
          : 0
    }))
    .filter(item => item.count > 0)
    .sort((a, b) => b.count - a.count);
}

export function buildCitizenActivityTimeline(personalReports: UrbanIncident[], limit = 8): CitizenTimelineMilestone[] {
  const events: CitizenTimelineMilestone[] = [];

  personalReports.forEach(report => {
    const cat = mapIncidentToCitizenCategory(report);

    if (report.history && report.history.length > 0) {
      report.history.forEach((evt, idx) => {
        events.push({
          id: `${report.id}-${evt.id}-${idx}`,
          incidentId: report.id,
          reportTitle: report.title,
          categoryLabel: cat.shortLabel,
          categoryColor: cat.color,
          categoryBg: cat.bgColor,
          categoryBorder: cat.borderColor,
          categoryIcon: cat.iconName,
          stageLabel: mapStatusToActivityStage(evt.newStatus),
          currentStatus: report.status,
          timestamp: evt.timestamp || report.reportedAt
        });
      });
    } else {
      events.push({
        id: `${report.id}-current`,
        incidentId: report.id,
        reportTitle: report.title,
        categoryLabel: cat.shortLabel,
        categoryColor: cat.color,
        categoryBg: cat.bgColor,
        categoryBorder: cat.borderColor,
        categoryIcon: cat.iconName,
        stageLabel: mapStatusToActivityStage(report.status),
        currentStatus: report.status,
        timestamp: report.updatedAt || report.reportedAt
      });
    }
  });

  return events
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, limit);
}
