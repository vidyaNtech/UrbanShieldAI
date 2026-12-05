import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { RiskMapLeaflet } from '../map/RiskMapLeaflet';
import { StatusBadge } from '../common/StatusBadge';
import { NavIcon } from '../common/NavIcon';
import { EmptyState } from '../common/EmptyState';
import {
  incidentService,
  getStatusBadgeVariant
} from '../../services/incidentService';
import {
  CITIZEN_CIVIC_CATEGORIES,
  isCitizenCivicIncident,
  mapIncidentToCitizenCategory,
  type CitizenCivicCategoryId
} from '../../config/citizenCategories';
import type { UrbanIncident, IncidentStatus } from '../../types/incident';
import type { UserProfile } from '../../types/auth';
import {
  PlusCircle,
  FileText,
  Clock,
  Wrench,
  CheckCircle2,
  MapPin,
  Calendar,
  ArrowRight,
  AlertCircle,
  Map as MapIcon,
  RefreshCw,
  Info
} from 'lucide-react';

interface CitizenOverviewDashboardProps {
  user: UserProfile;
  onNavigate: (path: string) => void;
}

function getTimeBasedGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function getCitizenDisplayName(fullName: string): string {
  const trimmed = fullName.trim();
  if (!trimmed) return 'Citizen';
  const first = trimmed.split(/\s+/)[0];
  return first || 'Citizen';
}

function getConciseStatusLabel(status: IncidentStatus): string {
  switch (status) {
    case 'submitted':
    case 'under_verification':
    case 'reported':
      return 'Under Review';
    case 'verified':
      return 'Verified';
    case 'prioritized':
      return 'Prioritized';
    case 'assigned':
      return 'Team Assigned';
    case 'in_progress':
    case 'under_service':
      return 'In Progress';
    case 'resolution_submitted':
    case 'awaiting_verification':
      return 'Pending Verification';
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

function formatIssueDate(isoString: string): string {
  const date = new Date(isoString);
  if (isNaN(date.getTime())) return 'Date unavailable';
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
}

export const CitizenOverviewDashboard: React.FC<CitizenOverviewDashboardProps> = ({
  user,
  onNavigate
}) => {
  const [storeVersion, setStoreVersion] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<CitizenCivicCategoryId | 'all'>('all');
  const [selectedMapIncident, setSelectedMapIncident] = useState<UrbanIncident | undefined>(undefined);

  useEffect(() => {
    const timer = window.setTimeout(() => setIsLoading(false), 120);
    const unsubscribe = incidentService.subscribe(() => {
      setStoreVersion(v => v + 1);
    });
    return () => {
      window.clearTimeout(timer);
      unsubscribe();
    };
  }, []);

  const loadData = useCallback(() => {
    setLoadError(null);
    setIsLoading(true);
    try {
      incidentService.getAllIncidents();
      setStoreVersion(v => v + 1);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load civic issue data.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  const { allCivicIncidents, myReports, dataError } = useMemo(() => {
    try {
      const all = incidentService
        .getAllIncidents()
        .filter(isCitizenCivicIncident)
        .sort((a, b) => new Date(b.reportedAt).getTime() - new Date(a.reportedAt).getTime());

      const mine = incidentService
        .getMyReports(user.id)
        .filter(isCitizenCivicIncident)
        .sort((a, b) => new Date(b.reportedAt).getTime() - new Date(a.reportedAt).getTime());

      return { allCivicIncidents: all, myReports: mine, dataError: null as string | null };
    } catch (err) {
      return {
        allCivicIncidents: [] as UrbanIncident[],
        myReports: [] as UrbanIncident[],
        dataError: err instanceof Error ? err.message : 'Failed to load civic issue records.'
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id, storeVersion]);

  const activeError = loadError || dataError;

  // Civic statistics calculated from the citizen's submitted reports
  const citizenStats = useMemo(() => {
    const total = myReports.length;
    const underReview = myReports.filter(r =>
      r.status === 'submitted' ||
      r.status === 'under_verification' ||
      r.status === 'reported' ||
      r.status === 'verified'
    ).length;
    const inProgress = myReports.filter(r =>
      r.status === 'prioritized' ||
      r.status === 'assigned' ||
      r.status === 'in_progress' ||
      r.status === 'under_service' ||
      r.status === 'resolution_submitted' ||
      r.status === 'awaiting_verification' ||
      r.status === 'reopened'
    ).length;
    const resolved = myReports.filter(r => r.status === 'resolved').length;

    return { total, underReview, inProgress, resolved };
  }, [myReports]);

  // Count civic issues per Citizen category for legend
  const categoryCounts = useMemo(() => {
    const counts: Record<CitizenCivicCategoryId, number> = {
      potholes_roads: 0,
      drainage: 0,
      waste: 0,
      streetlights: 0,
      public_transport: 0,
      footpaths: 0,
      other_infrastructure: 0
    };
    allCivicIncidents.forEach(inc => {
      const mapped = mapIncidentToCitizenCategory(inc);
      counts[mapped.id] += 1;
    });
    return counts;
  }, [allCivicIncidents]);

  // Filtered incidents for map and recent community issues feed
  const filteredCivicIncidents = useMemo(() => {
    if (selectedCategory === 'all') return allCivicIncidents;
    return allCivicIncidents.filter(inc => mapIncidentToCitizenCategory(inc).id === selectedCategory);
  }, [allCivicIncidents, selectedCategory]);

  const recentCommunityIssues = useMemo(
    () => filteredCivicIncidents.slice(0, 5),
    [filteredCivicIncidents]
  );

  const myRecentReports = useMemo(
    () => myReports.slice(0, 4),
    [myReports]
  );

  const greeting = getTimeBasedGreeting();
  const displayName = getCitizenDisplayName(user.fullName);

  const statCards = [
    {
      id: 'total',
      label: 'Total Reports Submitted',
      value: citizenStats.total,
      statusText: 'Your civic submissions',
      dotColor: '#2563EB',
      iconBg: '#EFF6FF',
      iconColor: '#1D4ED8',
      icon: FileText
    },
    {
      id: 'review',
      label: 'Reports Under Review',
      value: citizenStats.underReview,
      statusText: 'Awaiting triage & verification',
      dotColor: '#D97706',
      iconBg: '#FFFBEB',
      iconColor: '#B45309',
      icon: Clock
    },
    {
      id: 'progress',
      label: 'Reports In Progress',
      value: citizenStats.inProgress,
      statusText: 'Assigned & under repair',
      dotColor: '#0284C7',
      iconBg: '#F0F9FF',
      iconColor: '#0369A1',
      icon: Wrench
    },
    {
      id: 'resolved',
      label: 'Issues Resolved',
      value: citizenStats.resolved,
      statusText: 'Verified & closed',
      dotColor: '#059669',
      iconBg: '#ECFDF5',
      iconColor: '#047857',
      icon: CheckCircle2
    }
  ];

  return (
    <div className="citizen-dashboard" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Error State Banner */}
      {activeError && (
        <div
          role="alert"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem',
            padding: '0.875rem 1.125rem',
            backgroundColor: '#FEF2F2',
            border: '1px solid #FECACA',
            borderRadius: '12px',
            color: '#991B1B',
            fontSize: '0.875rem'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <AlertCircle size={18} />
            <span>{activeError}</span>
          </div>
          <button
            type="button"
            onClick={loadData}
            className="citizen-btn-secondary"
            style={{ padding: '0.35rem 0.75rem', fontSize: '0.8125rem' }}
          >
            <RefreshCw size={14} />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* 1. Welcome Banner Section */}
      <section className="citizen-welcome-card" aria-label="Welcome">
        <div className="citizen-welcome-content">
          <div className="citizen-location-pill">
            <MapPin size={13} />
            <span>{user.district || 'Bengaluru Urban'}, Karnataka</span>
          </div>
          <h1 className="citizen-welcome-title">
            {greeting}, {displayName}!
          </h1>
          <p className="citizen-welcome-subtitle">
            Stay informed about your neighbourhood and help make your city better.
          </p>
        </div>

        <div className="citizen-welcome-actions">
          <button
            type="button"
            onClick={() => onNavigate('#/citizen/report-problem')}
            className="citizen-btn-primary"
          >
            <PlusCircle size={18} />
            <span>Report a Problem</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('#/citizen/my-reports')}
            className="citizen-btn-secondary"
          >
            <FileText size={16} />
            <span>My Reports</span>
          </button>
        </div>
      </section>

      {/* 2. Civic Statistics Cards */}
      <section aria-label="Civic statistics">
        {isLoading ? (
          <div className="citizen-stats-grid">
            {[1, 2, 3, 4].map(n => (
              <div key={n} className="citizen-stat-card citizen-skeleton" style={{ height: '122px' }} />
            ))}
          </div>
        ) : (
          <div className="citizen-stats-grid">
            {statCards.map(card => {
              const IconComp = card.icon;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => onNavigate('#/citizen/my-reports')}
                  className="citizen-stat-card"
                >
                  <div className="citizen-stat-header">
                    <span className="citizen-stat-label">{card.label}</span>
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
                    <span>{card.statusText}</span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. Live Civic Risk Map Section */}
      <section className="citizen-panel-card" aria-label="Live Civic Risk Map">
        <div className="citizen-panel-header">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <h2 className="citizen-panel-title">Live Civic Risk Map</h2>
              <span className="citizen-registry-tag">
                <Info size={12} />
                Sample &amp; Citizen-Submitted Registry
              </span>
            </div>
            <p className="citizen-panel-subtitle">
              Reported potholes, drainage blockages, waste spots, and public infrastructure issues across Karnataka.
            </p>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('#/risk-map')}
            className="citizen-btn-secondary"
          >
            <MapIcon size={15} />
            <span>Open Full Map</span>
          </button>
        </div>

        {/* Category Legend & Filter Bar (7 Citizen Civic Categories) */}
        <div className="citizen-legend-bar" role="toolbar" aria-label="Civic Issue Category Legend">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`citizen-legend-chip ${selectedCategory === 'all' ? 'active' : ''}`}
            aria-pressed={selectedCategory === 'all'}
          >
            <span>All Civic Issues</span>
            <span className="citizen-chip-count">{allCivicIncidents.length}</span>
          </button>

          {CITIZEN_CIVIC_CATEGORIES.map(cat => {
            const isActive = selectedCategory === cat.id;
            const count = categoryCounts[cat.id] || 0;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(isActive ? 'all' : cat.id)}
                className={`citizen-legend-chip ${isActive ? 'active' : ''}`}
                style={
                  isActive
                    ? {
                        backgroundColor: cat.bgColor,
                        borderColor: cat.color,
                        color: cat.color
                      }
                    : undefined
                }
                title={cat.label}
                aria-pressed={isActive}
              >
                <span
                  className="citizen-legend-dot"
                  style={{ backgroundColor: cat.color }}
                  aria-hidden="true"
                />
                <span>{cat.shortLabel}</span>
                <span className="citizen-chip-count">{count}</span>
              </button>
            );
          })}
        </div>

        {/* Map Canvas */}
        <div style={{ position: 'relative' }}>
          <RiskMapLeaflet
            incidents={filteredCivicIncidents}
            selectedIncident={selectedMapIncident}
            onSelectIncident={setSelectedMapIncident}
            activeLayer="standard"
            height="380px"
          />
        </div>

        {/* Selected Map Marker Summary Bar */}
        {selectedMapIncident && (() => {
          const catMeta = mapIncidentToCitizenCategory(selectedMapIncident);
          return (
            <div className="citizen-map-selection-bar">
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <span className="citizen-id-pill">{selectedMapIncident.id}</span>
                  <span
                    className="citizen-cat-badge"
                    style={{
                      backgroundColor: catMeta.bgColor,
                      color: catMeta.color,
                      borderColor: catMeta.borderColor
                    }}
                  >
                    <NavIcon name={catMeta.iconName} size={12} />
                    <span>{catMeta.shortLabel}</span>
                  </span>
                  <StatusBadge
                    label={getConciseStatusLabel(selectedMapIncident.status)}
                    variant={getStatusBadgeVariant(selectedMapIncident.status)}
                    size="sm"
                  />
                </div>
                <div style={{ fontWeight: 700, fontSize: '0.9375rem', color: '#0F172A' }}>
                  {selectedMapIncident.title}
                </div>
                <div style={{ fontSize: '0.78rem', color: '#64748B', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                  <MapPin size={13} />
                  <span>{selectedMapIncident.area}, {selectedMapIncident.cityOrTown} ({selectedMapIncident.district})</span>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>
                <button
                  type="button"
                  onClick={() => onNavigate(`#/incidents/${selectedMapIncident.id}`)}
                  className="citizen-btn-primary"
                  style={{ padding: '0.45rem 0.9rem', fontSize: '0.8125rem' }}
                >
                  <span>View details</span>
                  <ArrowRight size={14} />
                </button>
              </div>
            </div>
          );
        })()}
      </section>

      {/* 4. Two-Column Lists: Recent Community Issues & My Recent Reports */}
      <div className="citizen-lists-grid">
        {/* Recent Community Issues */}
        <section className="citizen-panel-card" aria-label="Recent Community Issues">
          <div className="citizen-panel-header">
            <div>
              <h2 className="citizen-panel-title">Recent Community Issues</h2>
              <p className="citizen-panel-subtitle">
                Latest infrastructure problems reported across neighbourhoods
                {selectedCategory !== 'all' ? ' (filtered by selected category)' : ''}.
              </p>
            </div>
            {selectedCategory !== 'all' && (
              <button
                type="button"
                onClick={() => setSelectedCategory('all')}
                className="citizen-link-btn"
              >
                Show all
              </button>
            )}
          </div>

          {isLoading ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {[1, 2, 3].map(n => (
                <div key={n} className="citizen-skeleton" style={{ height: '92px', borderRadius: '10px' }} />
              ))}
            </div>
          ) : recentCommunityIssues.length === 0 ? (
            <EmptyState
              title="No Community Issues Found"
              description="No reported civic issues match the selected category filter."
              actionText={selectedCategory !== 'all' ? 'Reset Category Filter' : 'Report a Problem'}
              onAction={() =>
                selectedCategory !== 'all'
                  ? setSelectedCategory('all')
                  : onNavigate('#/citizen/report-problem')
              }
            />
          ) : (
            <div className="citizen-issue-list">
              {recentCommunityIssues.map(issue => {
                const catMeta = mapIncidentToCitizenCategory(issue);
                return (
                  <article key={issue.id} className="citizen-issue-item">
                    <div className="citizen-issue-top">
                      <span
                        className="citizen-cat-badge"
                        style={{
                          backgroundColor: catMeta.bgColor,
                          color: catMeta.color,
                          borderColor: catMeta.borderColor
                        }}
                      >
                        <NavIcon name={catMeta.iconName} size={12} />
                        <span>{catMeta.label}</span>
                      </span>
                      <StatusBadge
                        label={getConciseStatusLabel(issue.status)}
                        variant={getStatusBadgeVariant(issue.status)}
                        size="sm"
                      />
                    </div>

                    <h3 className="citizen-issue-title">{issue.title}</h3>

                    <div className="citizen-issue-meta">
                      <span className="citizen-meta-entry">
                        <MapPin size={13} />
                        <span>{issue.area}, {issue.cityOrTown}</span>
                      </span>
                      <span className="citizen-meta-entry">
                        <Calendar size={13} />
                        <span>{formatIssueDate(issue.reportedAt)}</span>
                      </span>
                    </div>

                    <div className="citizen-issue-footer">
                      <span className="citizen-id-pill">{issue.id}</span>
                      <button
                        type="button"
                        onClick={() => onNavigate(`#/incidents/${issue.id}`)}
                        className="citizen-link-btn"
                      >
                        <span>View details</span>
                        <ArrowRight size={14} />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* My Recent Reports */}
        <section className="citizen-panel-card" aria-label="My Recent Reports">
          <div className="citizen-panel-header">
            <div>
              <h2 className="citizen-panel-title">My Recent Reports</h2>
              <p className="citizen-panel-subtitle">
                Track progress on issues you have submitted.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('#/citizen/my-reports')}
              className="citizen-link-btn"
            >
              <span>View all reports</span>
              <ArrowRight size={14} />
            </button>
          </div>

          {isLoading ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {[1, 2, 3].map(n => (
                <div key={n} className="citizen-skeleton" style={{ height: '92px', borderRadius: '10px' }} />
              ))}
            </div>
          ) : myRecentReports.length === 0 ? (
            <EmptyState
              title="No Submitted Reports Yet"
              description="Spot a pothole, blocked drain, garbage pile, or broken streetlight? Submit a report to track municipal action."
              actionText="Report a Problem"
              onAction={() => onNavigate('#/citizen/report-problem')}
            />
          ) : (
            <div className="citizen-issue-list">
              {myRecentReports.map(report => {
                const catMeta = mapIncidentToCitizenCategory(report);
                return (
                  <article key={report.id} className="citizen-issue-item">
                    <div className="citizen-issue-top">
                      <span className="citizen-id-pill">{report.id}</span>
                      <StatusBadge
                        label={getConciseStatusLabel(report.status)}
                        variant={getStatusBadgeVariant(report.status)}
                        size="sm"
                      />
                    </div>

                    <h3 className="citizen-issue-title">{report.title}</h3>

                    <div className="citizen-issue-meta">
                      <span className="citizen-meta-entry">
                        <NavIcon name={catMeta.iconName} size={13} style={{ color: catMeta.color }} />
                        <span>{catMeta.shortLabel}</span>
                      </span>
                      <span className="citizen-meta-entry">
                        <MapPin size={13} />
                        <span>{report.area}, {report.district}</span>
                      </span>
                      <span className="citizen-meta-entry">
                        <Calendar size={13} />
                        <span>{formatIssueDate(report.reportedAt)}</span>
                      </span>
                    </div>

                    <div className="citizen-issue-footer">
                      <span style={{ fontSize: '0.75rem', color: '#64748B' }}>
                        {report.assignedTeam ? `Assigned: ${report.assignedTeam}` : 'Status tracking active'}
                      </span>
                      <button
                        type="button"
                        onClick={() => onNavigate(`#/incidents/${report.id}`)}
                        className="citizen-link-btn"
                      >
                        <span>View details</span>
                        <ArrowRight size={14} />
                      </button>
                    </div>
                  </article>
                );
              })}

              <div style={{ paddingTop: '0.25rem' }}>
                <button
                  type="button"
                  onClick={() => onNavigate('#/citizen/my-reports')}
                  className="citizen-btn-secondary"
                  style={{ width: '100%', justifyContent: 'center' }}
                >
                  <span>View all reports ({myReports.length})</span>
                  <ArrowRight size={15} />
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
