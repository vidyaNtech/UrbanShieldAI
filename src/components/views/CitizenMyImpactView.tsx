import React, { useState, useMemo, useEffect } from 'react';
import { Breadcrumbs } from '../layout/Breadcrumbs';
import { RiskMapLeaflet } from '../map/RiskMapLeaflet';
import { StatusBadge } from '../common/StatusBadge';
import { NavIcon } from '../common/NavIcon';
import { EmptyState } from '../common/EmptyState';
import {
  incidentService,
  getStatusBadgeVariant
} from '../../services/incidentService';
import {
  isCitizenCivicIncident,
  mapIncidentToCitizenCategory
} from '../../config/citizenCategories';
import {
  buildCitizenActivityTimeline,
  calculatePersonalImpactStats,
  computeCategoryBreakdown,
  computeCitizenAchievements,
  computeTimeSeriesBuckets,
  isIncidentResolved,
  type CitizenTimelineMilestone
} from '../../utils/citizenImpact';
import type { UrbanIncident, IncidentStatus } from '../../types/incident';
import type { UserProfile } from '../../types/auth';
import {
  Award,
  FileText,
  CheckCircle2,
  Wrench,
  Sparkles,
  TrendingUp,
  MapPin,
  Calendar,
  ArrowRight,
  Lock,
  Unlock,
  PlusCircle,
  BarChart3,
  PieChart
} from 'lucide-react';

interface CitizenMyImpactViewProps {
  user: UserProfile;
  onNavigate: (path: string) => void;
}

function getReadableStatus(status: IncidentStatus): string {
  switch (status) {
    case 'submitted':
    case 'under_verification':
    case 'reported':
      return 'Submitted';
    case 'verified':
      return 'Acknowledged';
    case 'prioritized':
    case 'assigned':
      return 'Assigned';
    case 'in_progress':
    case 'under_service':
      return 'Work in Progress';
    case 'resolution_submitted':
    case 'awaiting_verification':
      return 'Awaiting Confirmation';
    case 'resolved':
      return 'Resolved';
    case 'rejected':
      return 'Not Accepted';
    case 'reopened':
      return 'Reopened';
    default:
      return String(status).replace(/_/g, ' ');
  }
}

function formatDate(iso: string, withTime = false): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return 'Date unavailable';
  if (withTime) {
    return d.toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
}

export const CitizenMyImpactView: React.FC<CitizenMyImpactViewProps> = ({
  user,
  onNavigate
}) => {
  const [storeVersion, setStoreVersion] = useState(0);
  const [selectedMapIssue, setSelectedMapIssue] = useState<UrbanIncident | undefined>(undefined);

  useEffect(() => {
    incidentService.syncFromStorage();
    return incidentService.subscribe(() => {
      setStoreVersion(v => v + 1);
    });
  }, [user.id]);

  // Strictly personal reports belonging to the authenticated citizen's unique userId
  // (exact same authoritative source as My Reports)
  const personalReports = useMemo(() => {
    return incidentService
      .getReportsByUserId(user.id)
      .sort((a, b) => new Date(b.reportedAt).getTime() - new Date(a.reportedAt).getTime());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id, storeVersion]);

  // All neighbourhood / community civic reports
  const allCivicReports = useMemo(() => {
    return incidentService
      .getAllIncidents()
      .filter(isCitizenCivicIncident)
      .sort((a, b) => new Date(b.reportedAt).getTime() - new Date(a.reportedAt).getTime());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeVersion]);

  // Personal impact statistics derived from authoritative user-scoped reports
  const personalStats = useMemo(
    () => calculatePersonalImpactStats(personalReports),
    [personalReports]
  );

  // 1. Reports submitted over time (grouped by YYYY-MM or day if all in one month)
  const timeSeriesBuckets = useMemo(
    () => computeTimeSeriesBuckets(personalReports),
    [personalReports]
  );

  // 2. Category breakdown of citizen's personal reports
  const personalCategoryBreakdown = useMemo(
    () => computeCategoryBreakdown(personalReports),
    [personalReports]
  );

  // 3. Achievements derived strictly from personal report status & validated counts
  const achievements = useMemo(
    () => computeCitizenAchievements(personalStats),
    [personalStats]
  );

  const unlockedCount = useMemo(
    () => achievements.filter(a => a.unlocked).length,
    [achievements]
  );

  // 4. Neighbourhood Impact (scoped to citizen's district when records exist, else statewide)
  const neighbourhoodImpact = useMemo(() => {
    const districtName = (user.district || '').trim();
    const districtIssues = districtName
      ? allCivicReports.filter(i => i.district.toLowerCase() === districtName.toLowerCase())
      : [];

    const scopeIssues = districtIssues.length > 0 ? districtIssues : allCivicReports;
    const scopeLabel =
      districtIssues.length > 0 && districtName
        ? `${districtName} Neighbourhood`
        : 'Karnataka Civic Network';

    const resolvedIssues = scopeIssues
      .filter(i => isIncidentResolved(i.status))
      .sort(
        (a, b) =>
          new Date(b.resolvedAt || b.updatedAt).getTime() -
          new Date(a.resolvedAt || a.updatedAt).getTime()
      );

    const resolutionPct =
      scopeIssues.length > 0 ? Math.round((resolvedIssues.length / scopeIssues.length) * 100) : 0;

    return {
      scopeLabel,
      totalCount: scopeIssues.length,
      resolvedCount: resolvedIssues.length,
      resolutionPct,
      recentlyResolved: resolvedIssues.slice(0, 4),
      mapIssues: scopeIssues
    };
  }, [allCivicReports, user.district]);

  // 5. Recent Activity Timeline from actual citizen report history & statuses
  const activityTimeline = useMemo<CitizenTimelineMilestone[]>(
    () => buildCitizenActivityTimeline(personalReports),
    [personalReports]
  );

  // SVG Donut geometry for Resolved vs Pending
  const donutMetrics = useMemo(() => {
    const total = personalStats.totalSubmitted;
    const radius = 44;
    const circumference = 2 * Math.PI * radius;
    const resolvedRatio = total > 0 ? personalStats.resolved / total : 0;
    const resolvedDash = resolvedRatio * circumference;
    const pendingDash = Math.max(0, circumference - resolvedDash);
    return { radius, circumference, resolvedDash, pendingDash };
  }, [personalStats.totalSubmitted, personalStats.resolved]);

  const maxBucketCount = useMemo(
    () => Math.max(1, ...timeSeriesBuckets.map(b => b.count)),
    [timeSeriesBuckets]
  );

  const summaryCards = [
    {
      id: 'submitted',
      title: 'Total Reports Submitted',
      value: personalStats.totalSubmitted,
      subtext: 'Your civic issue reports',
      icon: FileText,
      iconBg: '#EFF6FF',
      iconColor: '#1D4ED8',
      dotColor: '#2563EB',
      path: '#/citizen/my-reports'
    },
    {
      id: 'resolved',
      title: 'Issues Resolved',
      value: personalStats.resolved,
      subtext: `${personalStats.resolutionRate}% resolution rate`,
      icon: CheckCircle2,
      iconBg: '#F0FDFA',
      iconColor: '#0F766E',
      dotColor: '#0D9488',
      path: '#/citizen/my-reports'
    },
    {
      id: 'in-progress',
      title: 'Issues In Progress',
      value: personalStats.inProgress,
      subtext: 'Under review or active repair',
      icon: Wrench,
      iconBg: '#F0F9FF',
      iconColor: '#0369A1',
      dotColor: '#0284C7',
      path: '#/citizen/my-reports'
    },
    {
      id: 'contributions',
      title: 'Community Contributions',
      value: personalStats.communityContributions,
      subtext: `${personalStats.validSubmitted} reports + ${personalStats.photoEvidenceCount} photos`,
      icon: Sparkles,
      iconBg: '#ECFDF5',
      iconColor: '#047857',
      dotColor: '#10B981',
      path: '#/citizen/report-problem'
    }
  ];

  return (
    <div className="citizen-impact-page" style={{ display: 'flex', flexDirection: 'column', gap: '1.35rem' }}>
      {/* 1. Header Card */}
      <header className="citizen-impact-header-card">
        <Breadcrumbs
          items={[
            { label: 'Citizen Portal', path: '#/citizen/overview' },
            { label: 'My Impact', isCurrent: true }
          ]}
          onNavigate={onNavigate}
        />

        <div className="citizen-community-header-top">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
              <h1 className="citizen-community-title">My Civic Impact</h1>
              <span className="citizen-impact-pill">
                <Award size={13} />
                <span>{unlockedCount} of {achievements.length} Achievements Unlocked</span>
              </span>
            </div>
            <p className="citizen-community-subtitle">
              Track how your civic reports, photo evidence, and neighbourhood participation help improve {user.district || 'your city'}.
            </p>
          </div>

          <div className="citizen-community-header-actions">
            <button
              type="button"
              onClick={() => onNavigate('#/citizen/my-reports')}
              className="citizen-btn-secondary"
            >
              <FileText size={15} />
              <span>My Reports</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('#/citizen/report-problem')}
              className="citizen-btn-teal"
            >
              <PlusCircle size={16} />
              <span>Report a Problem</span>
            </button>
          </div>
        </div>
      </header>

      {/* 2. Impact Summary Cards */}
      <section className="citizen-stats-grid" aria-label="Personal impact summary">
        {summaryCards.map(card => {
          const IconComp = card.icon;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => onNavigate(card.path)}
              className="citizen-stat-card citizen-impact-stat-card"
            >
              <div className="citizen-stat-header">
                <span className="citizen-stat-label">{card.title}</span>
                <span
                  className="citizen-stat-icon"
                  style={{ backgroundColor: card.iconBg, color: card.iconColor }}
                >
                  <IconComp size={18} />
                </span>
              </div>
              <div className="citizen-stat-value">{card.value}</div>
              <div className="citizen-stat-footer">
                <span
                  className="citizen-status-dot"
                  style={{ backgroundColor: card.dotColor }}
                  aria-hidden="true"
                />
                <span>{card.subtext}</span>
              </div>
            </button>
          );
        })}
      </section>

      {/* 3. My Contribution Analytics */}
      <section className="citizen-panel-card" aria-label="My Contribution Analytics">
        <div className="citizen-panel-header">
          <div>
            <h2 className="citizen-panel-title">My Contribution Analytics</h2>
            <p className="citizen-panel-subtitle">
              Visual summary based exclusively on reports submitted under your citizen account ({user.email}).
            </p>
          </div>
        </div>

        {personalReports.length === 0 ? (
          <EmptyState
            title="No Personal Contributions Recorded Yet"
            description="Once you submit your first civic problem report, your submission trends, category breakdown, and resolution analytics will appear here."
            actionText="Submit Your First Report"
            onAction={() => onNavigate('#/citizen/report-problem')}
          />
        ) : (
          <div className="citizen-analytics-grid">
            {/* Chart 1: Reports Submitted Over Time */}
            <div className="citizen-analytics-card">
              <div className="citizen-analytics-card-head">
                <span className="citizen-analytics-icon" style={{ backgroundColor: '#EFF6FF', color: '#1D4ED8' }}>
                  <BarChart3 size={16} />
                </span>
                <div>
                  <h3 className="citizen-analytics-title">Reports Submitted Over Time</h3>
                  <p className="citizen-analytics-sub">Chronological submission activity</p>
                </div>
              </div>

              <div className="citizen-bar-chart" role="img" aria-label="Bar chart of reports submitted over time">
                {timeSeriesBuckets.map(bucket => {
                  const pct = Math.max(12, Math.round((bucket.count / maxBucketCount) * 100));
                  return (
                    <div key={bucket.key} className="citizen-bar-col">
                      <span className="citizen-bar-value">{bucket.count}</span>
                      <div className="citizen-bar-track">
                        <div
                          className="citizen-bar-fill"
                          style={{ height: `${pct}%` }}
                          title={`${bucket.label}: ${bucket.count} report(s)`}
                        />
                      </div>
                      <span className="citizen-bar-label">{bucket.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Chart 2: Breakdown of Reported Civic Categories */}
            <div className="citizen-analytics-card">
              <div className="citizen-analytics-card-head">
                <span className="citizen-analytics-icon" style={{ backgroundColor: '#F0FDFA', color: '#0F766E' }}>
                  <TrendingUp size={16} />
                </span>
                <div>
                  <h3 className="citizen-analytics-title">Civic Problem Categories</h3>
                  <p className="citizen-analytics-sub">Distribution across your reports</p>
                </div>
              </div>

              <div className="citizen-cat-breakdown-list">
                {personalCategoryBreakdown.map(cat => (
                  <div key={cat.id} className="citizen-cat-breakdown-row">
                    <div className="citizen-cat-breakdown-labels">
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', fontWeight: 600, color: '#0F172A' }}>
                        <NavIcon name={cat.iconName} size={13} style={{ color: cat.color }} />
                        <span>{cat.shortLabel}</span>
                      </span>
                      <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.75rem', color: '#475569' }}>
                        {cat.count} ({cat.percent}%)
                      </span>
                    </div>
                    <div className="citizen-progress-track">
                      <div
                        className="citizen-progress-fill"
                        style={{ width: `${cat.percent}%`, backgroundColor: cat.color }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Chart 3: Resolved vs Pending Reports */}
            <div className="citizen-analytics-card">
              <div className="citizen-analytics-card-head">
                <span className="citizen-analytics-icon" style={{ backgroundColor: '#ECFDF5', color: '#047857' }}>
                  <PieChart size={16} />
                </span>
                <div>
                  <h3 className="citizen-analytics-title">Resolved vs Pending</h3>
                  <p className="citizen-analytics-sub">Current resolution progress</p>
                </div>
              </div>

              <div className="citizen-donut-wrap">
                <svg width="116" height="116" viewBox="0 0 116 116" aria-label="Resolved vs pending donut chart">
                  <circle
                    cx="58"
                    cy="58"
                    r={donutMetrics.radius}
                    fill="none"
                    stroke="#DBEAFE"
                    strokeWidth="12"
                  />
                  {personalStats.resolved > 0 && (
                    <circle
                      cx="58"
                      cy="58"
                      r={donutMetrics.radius}
                      fill="none"
                      stroke="#0D9488"
                      strokeWidth="12"
                      strokeDasharray={`${donutMetrics.resolvedDash} ${donutMetrics.pendingDash}`}
                      strokeLinecap="round"
                      transform="rotate(-90 58 58)"
                    />
                  )}
                  <text
                    x="58"
                    y="55"
                    textAnchor="middle"
                    style={{ fontSize: '18px', fontWeight: 800, fill: '#0F172A', fontFamily: 'var(--font-mono)' }}
                  >
                    {personalStats.resolutionRate}%
                  </text>
                  <text
                    x="58"
                    y="72"
                    textAnchor="middle"
                    style={{ fontSize: '10px', fontWeight: 600, fill: '#64748B' }}
                  >
                    Resolved
                  </text>
                </svg>

                <div className="citizen-donut-legend">
                  <div className="citizen-donut-legend-item">
                    <span className="citizen-legend-dot" style={{ backgroundColor: '#0D9488' }} />
                    <span>Resolved</span>
                    <strong>{personalStats.resolved}</strong>
                  </div>
                  <div className="citizen-donut-legend-item">
                    <span className="citizen-legend-dot" style={{ backgroundColor: '#2563EB' }} />
                    <span>Pending / Active</span>
                    <strong>{personalStats.inProgress}</strong>
                  </div>
                  {personalStats.rejected > 0 && (
                    <div className="citizen-donut-legend-item">
                      <span className="citizen-legend-dot" style={{ backgroundColor: '#94A3B8' }} />
                      <span>Not Accepted</span>
                      <strong>{personalStats.rejected}</strong>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 4. Citizen Achievements */}
      <section className="citizen-panel-card" aria-label="Citizen Achievements">
        <div className="citizen-panel-header">
          <div>
            <h2 className="citizen-panel-title">Citizen Achievements</h2>
            <p className="citizen-panel-subtitle">
              Milestones unlocked automatically from your verified problem submissions and resolutions.
            </p>
          </div>
          <span className="citizen-id-pill">
            {unlockedCount} / {achievements.length} Unlocked
          </span>
        </div>

        <div className="citizen-achievements-grid">
          {achievements.map(ach => (
            <article
              key={ach.id}
              className={`citizen-achievement-card ${ach.unlocked ? 'unlocked' : 'locked'}`}
            >
              <div className="citizen-achievement-top">
                <div className={`citizen-achievement-icon ${ach.unlocked ? 'unlocked' : 'locked'}`}>
                  <NavIcon name={ach.iconName} size={20} />
                </div>

                <span className={`citizen-achievement-status ${ach.unlocked ? 'unlocked' : 'locked'}`}>
                  {ach.unlocked ? (
                    <>
                      <Unlock size={12} />
                      <span>Unlocked</span>
                    </>
                  ) : (
                    <>
                      <Lock size={12} />
                      <span>Locked</span>
                    </>
                  )}
                </span>
              </div>

              <h3 className="citizen-achievement-title">{ach.title}</h3>
              <p className="citizen-achievement-desc">{ach.description}</p>

              <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem', color: '#64748B', fontWeight: 600 }}>
                  <span>Progress</span>
                  <span>{ach.progressLabel}</span>
                </div>
                <div className="citizen-progress-track">
                  <div
                    className="citizen-progress-fill"
                    style={{
                      width: `${Math.round((ach.progressCurrent / ach.progressTarget) * 100)}%`,
                      backgroundColor: ach.unlocked ? '#0D9488' : '#94A3B8'
                    }}
                  />
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* 5. Neighbourhood Impact & 6. Recent Activity Timeline */}
      <div className="citizen-impact-bottom-grid">
        {/* Neighbourhood Impact */}
        <section className="citizen-panel-card" aria-label="Neighbourhood Impact">
          <div className="citizen-panel-header">
            <div>
              <h2 className="citizen-panel-title">Neighbourhood Impact</h2>
              <p className="citizen-panel-subtitle">
                Collective civic progress across {neighbourhoodImpact.scopeLabel}.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('#/citizen/community-issues')}
              className="citizen-link-btn"
            >
              <span>Explore Issues</span>
              <ArrowRight size={14} />
            </button>
          </div>

          <div className="citizen-neighbourhood-kpis">
            <div className="citizen-neighbourhood-kpi">
              <span className="citizen-kpi-label">Total Neighbourhood Issues Reported</span>
              <strong className="citizen-kpi-value">{neighbourhoodImpact.totalCount}</strong>
            </div>
            <div className="citizen-neighbourhood-kpi">
              <span className="citizen-kpi-label">Resolved Neighbourhood Issues</span>
              <strong className="citizen-kpi-value" style={{ color: '#0F766E' }}>
                {neighbourhoodImpact.resolvedCount}
                <span style={{ fontSize: '0.78rem', fontWeight: 600, color: '#64748B', marginLeft: '0.4rem' }}>
                  ({neighbourhoodImpact.resolutionPct}%)
                </span>
              </strong>
            </div>
          </div>

          {/* Neighbourhood Impact Map */}
          <div>
            <RiskMapLeaflet
              incidents={neighbourhoodImpact.mapIssues}
              selectedIncident={selectedMapIssue}
              onSelectIncident={setSelectedMapIssue}
              activeLayer="standard"
              selectedDistrict={user.district}
              height="300px"
              citizenMode={true}
            />
          </div>

          {selectedMapIssue && (
            <div className="citizen-map-selection-bar">
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: '0.875rem', color: '#0F172A' }}>
                  {selectedMapIssue.title}
                </div>
                <div style={{ fontSize: '0.75rem', color: '#64748B' }}>
                  {selectedMapIssue.area}, {selectedMapIssue.district} • {getReadableStatus(selectedMapIssue.status)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate(`#/incidents/${selectedMapIssue.id}`)}
                className="citizen-link-btn"
              >
                <span>View Details</span>
                <ArrowRight size={14} />
              </button>
            </div>
          )}

          {/* Recently Resolved Community Problems */}
          <div>
            <h3 style={{ fontSize: '0.875rem', fontWeight: 700, color: '#0F172A', margin: '0 0 0.6rem 0' }}>
              Recently Resolved Community Problems
            </h3>
            {neighbourhoodImpact.recentlyResolved.length === 0 ? (
              <p style={{ margin: 0, fontSize: '0.8125rem', color: '#64748B', fontStyle: 'italic' }}>
                No resolved community issues recorded in this neighbourhood yet.
              </p>
            ) : (
              <div className="citizen-issue-list">
                {neighbourhoodImpact.recentlyResolved.map(item => {
                  const cat = mapIncidentToCitizenCategory(item);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onNavigate(`#/incidents/${item.id}`)}
                      className="citizen-resolved-row"
                    >
                      <div style={{ minWidth: 0, textAlign: 'left' }}>
                        <div style={{ fontWeight: 700, fontSize: '0.84rem', color: '#0F172A' }}>
                          {item.title}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', fontSize: '0.74rem', color: '#64748B', marginTop: '0.2rem' }}>
                          <span>{cat.shortLabel}</span>
                          <span>•</span>
                          <span className="citizen-meta-entry">
                            <MapPin size={11} />
                            <span>{item.area}</span>
                          </span>
                          <span>•</span>
                          <span>Resolved {formatDate(item.resolvedAt || item.updatedAt)}</span>
                        </div>
                      </div>
                      <ArrowRight size={15} style={{ color: '#0D9488', flexShrink: 0 }} />
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Recent Activity Timeline */}
        <section className="citizen-panel-card" aria-label="Recent Activity Timeline">
          <div className="citizen-panel-header">
            <div>
              <h2 className="citizen-panel-title">Recent Activity Timeline</h2>
              <p className="citizen-panel-subtitle">
                Chronological lifecycle updates for reports you have submitted.
              </p>
            </div>
            {personalReports.length > 0 && (
              <button
                type="button"
                onClick={() => onNavigate('#/citizen/my-reports')}
                className="citizen-link-btn"
              >
                <span>All My Reports</span>
                <ArrowRight size={14} />
              </button>
            )}
          </div>

          {activityTimeline.length === 0 ? (
            <EmptyState
              title="No Personal Activity Yet"
              description="When you submit a report, every milestone—from submission and acknowledgment to work in progress and resolution—will be tracked here."
              actionText="Report a Problem"
              onAction={() => onNavigate('#/citizen/report-problem')}
            />
          ) : (
            <div className="citizen-timeline-list">
              {activityTimeline.map(item => (
                <div key={item.id} className="citizen-timeline-item">
                  <div
                    className={`citizen-timeline-dot ${
                      item.stageLabel === 'Issue resolved'
                        ? 'resolved'
                        : item.stageLabel === 'Work in progress' || item.stageLabel === 'Awaiting audit'
                          ? 'progress'
                          : 'submitted'
                    }`}
                    aria-hidden="true"
                  />

                  <div className="citizen-timeline-card">
                    <div className="citizen-timeline-top">
                      <span className="citizen-timeline-stage">{item.stageLabel}</span>
                      <StatusBadge
                        label={getReadableStatus(item.currentStatus)}
                        variant={getStatusBadgeVariant(item.currentStatus)}
                        size="sm"
                      />
                    </div>

                    <button
                      type="button"
                      onClick={() => onNavigate(`#/incidents/${item.incidentId}`)}
                      className="citizen-timeline-title-btn"
                    >
                      {item.reportTitle}
                    </button>

                    <div className="citizen-timeline-meta">
                      <span
                        className="citizen-cat-badge"
                        style={{
                          backgroundColor: item.categoryBg,
                          color: item.categoryColor,
                          borderColor: item.categoryBorder
                        }}
                      >
                        <NavIcon name={item.categoryIcon} size={11} />
                        <span>{item.categoryLabel}</span>
                      </span>
                      <span className="citizen-id-pill">{item.incidentId}</span>
                      <span className="citizen-meta-entry">
                        <Calendar size={12} />
                        <span>{formatDate(item.timestamp, true)}</span>
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
