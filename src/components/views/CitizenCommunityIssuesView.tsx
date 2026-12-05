import React, { useState, useMemo, useEffect, useCallback } from 'react';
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
  CITIZEN_CIVIC_CATEGORIES,
  isCitizenCivicIncident,
  mapIncidentToCitizenCategory,
  type CitizenCivicCategoryId
} from '../../config/citizenCategories';
import type { UrbanIncident, IncidentStatus } from '../../types/incident';
import type { UserProfile } from '../../types/auth';
import {
  Search,
  List,
  Map as MapIcon,
  MapPin,
  Calendar,
  ArrowRight,
  Clock,
  Wrench,
  CheckCircle2,
  Layers,
  X,
  RotateCcw,
  PlusCircle,
  AlertCircle,
  Camera,
  Sparkles
} from 'lucide-react';

interface CitizenCommunityIssuesViewProps {
  user: UserProfile;
  onNavigate: (path: string) => void;
}

type ViewMode = 'list' | 'map';
type StatusFilterValue = 'all' | 'newly_reported' | 'in_progress' | 'resolved' | 'rejected';
type SortOrder = 'latest' | 'oldest';

function getIssueStatusGroup(status: IncidentStatus): Exclude<StatusFilterValue, 'all'> {
  if (status === 'resolved') return 'resolved';
  if (status === 'rejected') return 'rejected';
  if (
    status === 'submitted' ||
    status === 'under_verification' ||
    status === 'reported' ||
    status === 'verified'
  ) {
    return 'newly_reported';
  }
  return 'in_progress';
}

function getCitizenStatusLabel(status: IncidentStatus): string {
  switch (status) {
    case 'submitted':
    case 'under_verification':
    case 'reported':
      return 'Newly Reported';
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
      return 'Resolution Submitted';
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

function formatCitizenDate(isoString: string, includeTime = false): string {
  const date = new Date(isoString);
  if (isNaN(date.getTime())) return 'Date unavailable';
  if (includeTime) {
    return date.toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  });
}

function getPrimaryPhotoUrl(incident: UrbanIncident): string | null {
  if (incident.evidencePhotos && incident.evidencePhotos.length > 0 && incident.evidencePhotos[0].dataUrl) {
    return incident.evidencePhotos[0].dataUrl;
  }
  if (incident.imageUrls && incident.imageUrls.length > 0 && incident.imageUrls[0]) {
    return incident.imageUrls[0];
  }
  return null;
}

function getAllCitizenPhotos(incident: UrbanIncident): { id: string; url: string; label: string }[] {
  if (incident.evidencePhotos && incident.evidencePhotos.length > 0) {
    return incident.evidencePhotos
      .filter(p => Boolean(p.dataUrl))
      .map((p, idx) => ({ id: p.id, url: p.dataUrl, label: `Photo #${idx + 1}` }));
  }
  if (incident.imageUrls && incident.imageUrls.length > 0) {
    return incident.imageUrls
      .filter(Boolean)
      .map((url, idx) => ({ id: `img-${idx}`, url, label: `Photo #${idx + 1}` }));
  }
  return [];
}

export const CitizenCommunityIssuesView: React.FC<CitizenCommunityIssuesViewProps> = ({
  user,
  onNavigate
}) => {
  const [storeVersion, setStoreVersion] = useState(0);
  const [viewMode, setViewMode] = useState<ViewMode>('list');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<CitizenCivicCategoryId | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilterValue>('all');
  const [sortOrder, setSortOrder] = useState<SortOrder>('latest');

  // Map view selection & focus coordinates
  const [selectedMapIncident, setSelectedMapIncident] = useState<UrbanIncident | undefined>(undefined);
  const [mapFocusCoords, setMapFocusCoords] = useState<[number, number] | undefined>(undefined);
  const [mapFocusZoom, setMapFocusZoom] = useState<number | undefined>(undefined);

  // Citizen-safe Issue Details modal
  const [detailIssue, setDetailIssue] = useState<UrbanIncident | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  useEffect(() => {
    return incidentService.subscribe(() => {
      setStoreVersion(v => v + 1);
    });
  }, []);

  // Close details modal on Escape
  useEffect(() => {
    if (!detailIssue && !lightboxUrl) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (lightboxUrl) {
          setLightboxUrl(null);
        } else {
          setDetailIssue(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [detailIssue, lightboxUrl]);

  const { allCivicIncidents, loadError } = useMemo(() => {
    try {
      const list = incidentService
        .getAllIncidents()
        .filter(isCitizenCivicIncident);
      return { allCivicIncidents: list, loadError: null as string | null };
    } catch (err) {
      return {
        allCivicIncidents: [] as UrbanIncident[],
        loadError: err instanceof Error ? err.message : 'Unable to load community issues.'
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeVersion]);

  // Summary counts from real available civic records
  const summaryCounts = useMemo(() => {
    let newlyReported = 0;
    let inProgress = 0;
    let resolved = 0;

    allCivicIncidents.forEach(inc => {
      const grp = getIssueStatusGroup(inc.status);
      if (grp === 'newly_reported') newlyReported += 1;
      else if (grp === 'in_progress') inProgress += 1;
      else if (grp === 'resolved') resolved += 1;
    });

    return {
      total: allCivicIncidents.length,
      newlyReported,
      inProgress,
      resolved
    };
  }, [allCivicIncidents]);

  // Category counts for the 7 Citizen categories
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
      const cat = mapIncidentToCitizenCategory(inc);
      counts[cat.id] += 1;
    });
    return counts;
  }, [allCivicIncidents]);

  // Filtered and sorted issues
  const filteredIssues = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    const filtered = allCivicIncidents.filter(inc => {
      if (selectedCategory !== 'all') {
        const mapped = mapIncidentToCitizenCategory(inc);
        if (mapped.id !== selectedCategory) return false;
      }

      if (statusFilter !== 'all') {
        if (getIssueStatusGroup(inc.status) !== statusFilter) return false;
      }

      if (q.length > 0) {
        const matches =
          inc.title.toLowerCase().includes(q) ||
          inc.area.toLowerCase().includes(q) ||
          inc.cityOrTown.toLowerCase().includes(q) ||
          inc.district.toLowerCase().includes(q) ||
          (inc.landmark ? inc.landmark.toLowerCase().includes(q) : false) ||
          inc.id.toLowerCase().includes(q);
        if (!matches) return false;
      }

      return true;
    });

    return [...filtered].sort((a, b) => {
      const timeA = new Date(a.reportedAt).getTime();
      const timeB = new Date(b.reportedAt).getTime();
      return sortOrder === 'latest' ? timeB - timeA : timeA - timeB;
    });
  }, [allCivicIncidents, selectedCategory, statusFilter, searchQuery, sortOrder]);

  const hasActiveFilters =
    searchQuery.trim().length > 0 ||
    selectedCategory !== 'all' ||
    statusFilter !== 'all' ||
    sortOrder !== 'latest';

  const handleClearFilters = useCallback(() => {
    setSearchQuery('');
    setSelectedCategory('all');
    setStatusFilter('all');
    setSortOrder('latest');
    setSelectedMapIncident(undefined);
  }, []);

  const handleLocateOnMap = useCallback((inc: UrbanIncident) => {
    setDetailIssue(null);
    setSelectedMapIncident(inc);
    setMapFocusCoords([inc.latitude, inc.longitude]);
    setMapFocusZoom(15);
    setViewMode('map');
  }, []);

  const summaryCards: Array<{
    id: StatusFilterValue;
    title: string;
    count: number;
    label: string;
    icon: React.ComponentType<{ size?: number }>;
    iconBg: string;
    iconColor: string;
    dotColor: string;
  }> = [
    {
      id: 'all',
      title: 'Total Community Issues',
      count: summaryCounts.total,
      label: 'All civic reports on record',
      icon: Layers,
      iconBg: '#EFF6FF',
      iconColor: '#1D4ED8',
      dotColor: '#2563EB'
    },
    {
      id: 'newly_reported',
      title: 'Newly Reported',
      count: summaryCounts.newlyReported,
      label: 'Submitted or awaiting review',
      icon: Clock,
      iconBg: '#FFFBEB',
      iconColor: '#B45309',
      dotColor: '#D97706'
    },
    {
      id: 'in_progress',
      title: 'In Progress',
      count: summaryCounts.inProgress,
      label: 'Assigned or active repair',
      icon: Wrench,
      iconBg: '#F0F9FF',
      iconColor: '#0369A1',
      dotColor: '#0284C7'
    },
    {
      id: 'resolved',
      title: 'Resolved',
      count: summaryCounts.resolved,
      label: 'Completed & verified',
      icon: CheckCircle2,
      iconBg: '#ECFDF5',
      iconColor: '#047857',
      dotColor: '#059669'
    }
  ];

  return (
    <div className="citizen-community-page" style={{ display: 'flex', flexDirection: 'column', gap: '1.35rem' }}>
      {/* 1. Page Header with Breadcrumbs, Search & View Switch */}
      <header className="citizen-community-header-card">
        <Breadcrumbs
          items={[
            { label: 'Citizen Portal', path: '#/citizen/overview' },
            { label: 'Community Issues', isCurrent: true }
          ]}
          onNavigate={onNavigate}
        />

        <div className="citizen-community-header-top">
          <div>
            <h1 className="citizen-community-title">Community Issues</h1>
            <p className="citizen-community-subtitle">
              Stay informed about civic problems in your neighbourhood and see how your community is improving.
            </p>
          </div>

          <div className="citizen-community-header-actions">
            {/* List / Map View Switch */}
            <div className="citizen-view-toggle" role="group" aria-label="View mode">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`citizen-view-toggle-btn ${viewMode === 'list' ? 'active' : ''}`}
                aria-pressed={viewMode === 'list'}
              >
                <List size={15} />
                <span>List View</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('map')}
                className={`citizen-view-toggle-btn ${viewMode === 'map' ? 'active' : ''}`}
                aria-pressed={viewMode === 'map'}
              >
                <MapIcon size={15} />
                <span>Map View</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => onNavigate('#/citizen/report-problem')}
              className="citizen-btn-primary"
            >
              <PlusCircle size={16} />
              <span>Report a Problem</span>
            </button>
          </div>
        </div>
      </header>

      {/* Error State */}
      {loadError && (
        <div
          role="alert"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            padding: '0.875rem 1rem',
            backgroundColor: '#FEF2F2',
            border: '1px solid #FECACA',
            borderRadius: '12px',
            color: '#991B1B',
            fontSize: '0.875rem'
          }}
        >
          <AlertCircle size={18} />
          <span>{loadError}</span>
        </div>
      )}

      {/* 2. Four Compact Summary Cards */}
      <section className="citizen-stats-grid" aria-label="Community issue statistics">
        {summaryCards.map(card => {
          const IconComp = card.icon;
          const isSelected = statusFilter === card.id && card.id !== 'all';
          return (
            <button
              key={card.id}
              type="button"
              onClick={() =>
                setStatusFilter(prev =>
                  card.id === 'all' ? 'all' : prev === card.id ? 'all' : card.id
                )
              }
              className={`citizen-stat-card ${isSelected ? 'is-selected' : ''}`}
              aria-pressed={isSelected}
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
              <div className="citizen-stat-value">{card.count}</div>
              <div className="citizen-stat-footer">
                <span
                  className="citizen-status-dot"
                  style={{ backgroundColor: card.dotColor }}
                  aria-hidden="true"
                />
                <span>{card.label}</span>
              </div>
            </button>
          );
        })}
      </section>

      {/* 3. Search, Category Pills & Status/Sort Controls */}
      <section className="citizen-panel-card" aria-label="Search and filters">
        <div className="citizen-community-controls-row">
          {/* Search Bar */}
          <div className="citizen-community-search-wrap">
            <Search size={16} className="citizen-community-search-icon" aria-hidden="true" />
            <input
              id="community-issues-search"
              type="search"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder={`Search by issue title or location (e.g. ${user.district || 'Bengaluru'}, Indiranagar, pothole)...`}
              aria-label="Search community issues by title or location"
              className="citizen-community-search-input"
            />
          </div>

          {/* Status & Sort Dropdowns + Clear Filters */}
          <div className="citizen-community-select-group">
            <select
              id="community-status-filter"
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value as StatusFilterValue)}
              aria-label="Filter by status"
              className="citizen-community-select"
            >
              <option value="all">All Statuses</option>
              <option value="newly_reported">Newly Reported</option>
              <option value="in_progress">In Progress</option>
              <option value="resolved">Resolved</option>
              <option value="rejected">Not Accepted</option>
            </select>

            <select
              id="community-sort-order"
              value={sortOrder}
              onChange={e => setSortOrder(e.target.value as SortOrder)}
              aria-label="Sort community issues"
              className="citizen-community-select"
            >
              <option value="latest">Latest Reports First</option>
              <option value="oldest">Oldest Reports First</option>
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleClearFilters}
                className="citizen-clear-filters-btn"
              >
                <RotateCcw size={14} />
                <span>Clear Filters</span>
              </button>
            )}
          </div>
        </div>

        {/* 7 Citizen-Facing Civic Category Filter Pills */}
        <div className="citizen-legend-bar" role="toolbar" aria-label="Civic issue categories">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`citizen-legend-chip ${selectedCategory === 'all' ? 'active' : ''}`}
            aria-pressed={selectedCategory === 'all'}
          >
            <span>All Issues</span>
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
                aria-pressed={isActive}
              >
                <span
                  className="citizen-legend-dot"
                  style={{ backgroundColor: cat.color }}
                  aria-hidden="true"
                />
                <span>{cat.filterLabel}</span>
                <span className="citizen-chip-count">{count}</span>
              </button>
            );
          })}
        </div>

        <div className="citizen-results-meta">
          <span>
            Showing <strong>{filteredIssues.length}</strong> of <strong>{allCivicIncidents.length}</strong> community civic issues
          </span>
          <span>Sorted by: <strong>{sortOrder === 'latest' ? 'Latest First' : 'Oldest First'}</strong></span>
        </div>
      </section>

      {/* 4. Main Content Area: LIST VIEW or MAP VIEW */}
      {viewMode === 'map' ? (
        <section className="citizen-panel-card" aria-label="Community Issues Map View">
          <div className="citizen-panel-header">
            <div>
              <h2 className="citizen-panel-title">Neighbourhood Civic Issues Map</h2>
              <p className="citizen-panel-subtitle">
                Markers show reported issue coordinates colored by civic category. Select any marker to inspect details.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className="citizen-btn-secondary"
              style={{ padding: '0.45rem 0.9rem', fontSize: '0.8125rem' }}
            >
              <List size={15} />
              <span>Switch to List View</span>
            </button>
          </div>

          {filteredIssues.length === 0 ? (
            <EmptyState
              title="No Issues Match Current Map Filters"
              description="Adjust your search term, category, or status filter to view civic issue markers on the map."
              actionText="Clear Filters"
              onAction={handleClearFilters}
            />
          ) : (
            <div className="citizen-community-map-layout">
              <div style={{ minWidth: 0 }}>
                <RiskMapLeaflet
                  incidents={filteredIssues}
                  selectedIncident={selectedMapIncident}
                  onSelectIncident={setSelectedMapIncident}
                  activeLayer="standard"
                  focusCoordinates={mapFocusCoords}
                  focusZoom={mapFocusZoom}
                  height="500px"
                  citizenMode={true}
                />
              </div>

              {/* Map Side Inspector Card */}
              <aside className="citizen-map-inspector" aria-label="Selected map issue">
                {selectedMapIncident ? (() => {
                  const catMeta = mapIncidentToCitizenCategory(selectedMapIncident);
                  const photoUrl = getPrimaryPhotoUrl(selectedMapIncident);
                  return (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                      {photoUrl ? (
                        <div className="citizen-inspector-photo">
                          <img src={photoUrl} alt={selectedMapIncident.title} />
                        </div>
                      ) : (
                        <div
                          className="citizen-inspector-photo-empty"
                          style={{ backgroundColor: catMeta.bgColor, color: catMeta.color }}
                        >
                          <NavIcon name={catMeta.iconName} size={28} />
                          <span>No photograph attached</span>
                        </div>
                      )}

                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <span className="citizen-id-pill">{selectedMapIncident.id}</span>
                        <StatusBadge
                          label={getCitizenStatusLabel(selectedMapIncident.status)}
                          variant={getStatusBadgeVariant(selectedMapIncident.status)}
                          size="sm"
                        />
                      </div>

                      <span
                        className="citizen-cat-badge"
                        style={{
                          width: 'fit-content',
                          backgroundColor: catMeta.bgColor,
                          color: catMeta.color,
                          borderColor: catMeta.borderColor
                        }}
                      >
                        <NavIcon name={catMeta.iconName} size={12} />
                        <span>{catMeta.filterLabel}</span>
                      </span>

                      <h3 style={{ fontSize: '1rem', fontWeight: 700, color: '#0F172A', lineHeight: 1.35, margin: 0 }}>
                        {selectedMapIncident.title}
                      </h3>

                      <p style={{ fontSize: '0.8125rem', color: '#475569', lineHeight: 1.5, margin: 0 }}>
                        {selectedMapIncident.description}
                      </p>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: '0.78rem', color: '#64748B' }}>
                        <span className="citizen-meta-entry">
                          <MapPin size={13} />
                          <span>{selectedMapIncident.area}, {selectedMapIncident.cityOrTown} ({selectedMapIncident.district})</span>
                        </span>
                        <span className="citizen-meta-entry">
                          <Calendar size={13} />
                          <span>Reported {formatCitizenDate(selectedMapIncident.reportedAt)}</span>
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => setDetailIssue(selectedMapIncident)}
                        className="citizen-btn-primary"
                        style={{ width: '100%', justifyContent: 'center' }}
                      >
                        <span>View Details</span>
                        <ArrowRight size={15} />
                      </button>
                    </div>
                  );
                })() : (
                  <div className="citizen-map-inspector-empty">
                    <MapPin size={28} style={{ color: '#2563EB' }} />
                    <h3 style={{ fontSize: '0.9375rem', fontWeight: 700, color: '#0F172A', margin: 0 }}>
                      Select a Map Marker
                    </h3>
                    <p style={{ fontSize: '0.8125rem', color: '#64748B', lineHeight: 1.5, margin: 0 }}>
                      Click any civic issue marker on the map to inspect its neighbourhood location, status, and details.
                    </p>
                  </div>
                )}
              </aside>
            </div>
          )}
        </section>
      ) : filteredIssues.length === 0 ? (
        <section className="citizen-panel-card">
          <EmptyState
            title={allCivicIncidents.length === 0 ? 'No Community Issues Reported Yet' : 'No Matching Community Issues'}
            description={
              allCivicIncidents.length === 0
                ? 'There are currently no civic issues recorded in your neighbourhood. Report a pothole, blocked drain, or streetlight fault to alert local authorities.'
                : 'No civic issues matched your current search or filter criteria. Try clearing filters to view all neighbourhood reports.'
            }
            actionText={allCivicIncidents.length === 0 ? 'Report a Problem' : 'Clear Filters'}
            onAction={
              allCivicIncidents.length === 0
                ? () => onNavigate('#/citizen/report-problem')
                : handleClearFilters
            }
          />
        </section>
      ) : (
        /* LIST VIEW: Responsive Issue Cards Grid */
        <section className="citizen-community-grid" aria-label="Community issues list">
          {filteredIssues.map(issue => {
            const catMeta = mapIncidentToCitizenCategory(issue);
            const photoUrl = getPrimaryPhotoUrl(issue);
            const photoCount = getAllCitizenPhotos(issue).length;

            return (
              <article key={issue.id} className="citizen-community-card">
                {/* Optional Issue Photo Header */}
                <div className="citizen-community-card-media">
                  {photoUrl ? (
                    <img src={photoUrl} alt={issue.title} />
                  ) : (
                    <div
                      className="citizen-community-card-placeholder"
                      style={{ backgroundColor: catMeta.bgColor, color: catMeta.color }}
                    >
                      <NavIcon name={catMeta.iconName} size={28} />
                      <span>{catMeta.filterLabel}</span>
                    </div>
                  )}

                  {photoCount > 1 && (
                    <span className="citizen-photo-count-pill">
                      <Camera size={11} />
                      <span>{photoCount}</span>
                    </span>
                  )}

                  <div className="citizen-card-status-overlay">
                    <StatusBadge
                      label={getCitizenStatusLabel(issue.status)}
                      variant={getStatusBadgeVariant(issue.status)}
                      size="sm"
                    />
                  </div>
                </div>

                {/* Card Body */}
                <div className="citizen-community-card-body">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <span
                      className="citizen-cat-badge"
                      style={{
                        backgroundColor: catMeta.bgColor,
                        color: catMeta.color,
                        borderColor: catMeta.borderColor
                      }}
                    >
                      <NavIcon name={catMeta.iconName} size={12} />
                      <span>{catMeta.filterLabel}</span>
                    </span>
                    <span className="citizen-id-pill">{issue.id}</span>
                  </div>

                  <h3 className="citizen-community-card-title">{issue.title}</h3>

                  <p className="citizen-community-card-desc">{issue.description}</p>

                  <div className="citizen-community-card-meta">
                    <span className="citizen-meta-entry">
                      <MapPin size={13} style={{ color: '#2563EB', flexShrink: 0 }} />
                      <span>{issue.area}, {issue.cityOrTown} ({issue.district})</span>
                    </span>
                    <span className="citizen-meta-entry">
                      <Calendar size={13} style={{ flexShrink: 0 }} />
                      <span>Reported {formatCitizenDate(issue.reportedAt)}</span>
                    </span>
                  </div>

                  <div className="citizen-community-card-footer">
                    <button
                      type="button"
                      onClick={() => handleLocateOnMap(issue)}
                      className="citizen-link-btn"
                      style={{ color: '#475569', fontWeight: 600 }}
                    >
                      <MapIcon size={14} />
                      <span>View on Map</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setDetailIssue(issue)}
                      className="citizen-btn-primary"
                      style={{ padding: '0.45rem 0.85rem', fontSize: '0.8125rem' }}
                    >
                      <span>View Details</span>
                      <ArrowRight size={14} />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* 5. Citizen-Safe Issue Details Modal (Never exposes private reporter info or internal Authority notes) */}
      {detailIssue && (() => {
        const catMeta = mapIncidentToCitizenCategory(detailIssue);
        const photos = getAllCitizenPhotos(detailIssue);
        const hasPublicResolutionUpdate =
          Boolean(detailIssue.resolutionSummary) &&
          (detailIssue.status === 'resolution_submitted' ||
            detailIssue.status === 'awaiting_verification' ||
            detailIssue.status === 'resolved');

        return (
          <div
            className="citizen-modal-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="citizen-issue-detail-title"
            onClick={() => setDetailIssue(null)}
          >
            <div className="citizen-modal-panel" onClick={e => e.stopPropagation()}>
              {/* Modal Header */}
              <div className="citizen-modal-header">
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <span className="citizen-id-pill">{detailIssue.id}</span>
                  <span
                    className="citizen-cat-badge"
                    style={{
                      backgroundColor: catMeta.bgColor,
                      color: catMeta.color,
                      borderColor: catMeta.borderColor
                    }}
                  >
                    <NavIcon name={catMeta.iconName} size={12} />
                    <span>{catMeta.filterLabel}</span>
                  </span>
                  <StatusBadge
                    label={getCitizenStatusLabel(detailIssue.status)}
                    variant={getStatusBadgeVariant(detailIssue.status)}
                    size="sm"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setDetailIssue(null)}
                  className="citizen-modal-close"
                  aria-label="Close issue details"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Modal Body */}
              <div className="citizen-modal-body">
                <h2 id="citizen-issue-detail-title" style={{ fontSize: '1.25rem', fontWeight: 800, color: '#0F172A', margin: 0, lineHeight: 1.3 }}>
                  {detailIssue.title}
                </h2>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', fontSize: '0.8125rem', color: '#64748B' }}>
                  <span className="citizen-meta-entry">
                    <MapPin size={14} style={{ color: '#2563EB' }} />
                    <span>
                      {detailIssue.area}, {detailIssue.cityOrTown}, {detailIssue.district}, Karnataka
                      {detailIssue.landmark ? ` (Near ${detailIssue.landmark})` : ''}
                    </span>
                  </span>
                  <span className="citizen-meta-entry">
                    <Calendar size={14} />
                    <span>Reported {formatCitizenDate(detailIssue.reportedAt, true)}</span>
                  </span>
                </div>

                {/* Issue Description */}
                <div className="citizen-detail-block">
                  <div className="citizen-detail-label">Issue Description</div>
                  <p style={{ margin: 0, fontSize: '0.875rem', color: '#334155', lineHeight: 1.6 }}>
                    {detailIssue.description}
                  </p>
                  {detailIssue.firstObserved && (
                    <div style={{ marginTop: '0.5rem', fontSize: '0.8125rem', color: '#64748B' }}>
                      <strong>First Observed:</strong> {detailIssue.firstObserved}
                    </div>
                  )}
                </div>

                {/* Photographs */}
                <div className="citizen-detail-block">
                  <div className="citizen-detail-label">
                    Photographic Evidence ({photos.length})
                  </div>
                  {photos.length === 0 ? (
                    <p style={{ margin: 0, fontSize: '0.8125rem', color: '#64748B', fontStyle: 'italic' }}>
                      No photographs were attached to this civic report.
                    </p>
                  ) : (
                    <div className="citizen-detail-photo-grid">
                      {photos.map(photo => (
                        <button
                          key={photo.id}
                          type="button"
                          onClick={() => setLightboxUrl(photo.url)}
                          className="citizen-detail-photo-btn"
                          title="Click to enlarge photograph"
                        >
                          <img src={photo.url} alt={`${detailIssue.title} — ${photo.label}`} />
                          <span>{photo.label}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Public Resolution Updates (when available) */}
                {hasPublicResolutionUpdate && (
                  <div
                    className="citizen-detail-block"
                    style={{ backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' }}
                  >
                    <div className="citizen-detail-label" style={{ color: '#065F46', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                      <Sparkles size={14} />
                      <span>Public Resolution Update</span>
                    </div>
                    <p style={{ margin: 0, fontSize: '0.875rem', color: '#064E3B', fontWeight: 600, lineHeight: 1.5 }}>
                      {detailIssue.resolutionSummary}
                    </p>
                    {(detailIssue.resolvedAt || detailIssue.resolutionWorkCompletedAt) && (
                      <div style={{ marginTop: '0.4rem', fontSize: '0.78rem', color: '#047857' }}>
                        Updated: {formatCitizenDate(detailIssue.resolvedAt || detailIssue.resolutionWorkCompletedAt!, true)}
                      </div>
                    )}
                    {detailIssue.resolutionEvidencePhotos && detailIssue.resolutionEvidencePhotos.length > 0 && (
                      <div className="citizen-detail-photo-grid" style={{ marginTop: '0.65rem' }}>
                        {detailIssue.resolutionEvidencePhotos.map((p, idx) => (
                          <button
                            key={p.id}
                            type="button"
                            onClick={() => setLightboxUrl(p.dataUrl)}
                            className="citizen-detail-photo-btn"
                          >
                            <img src={p.dataUrl} alt={`After repair #${idx + 1}`} />
                            <span>After Repair #{idx + 1}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {!hasPublicResolutionUpdate && detailIssue.status !== 'rejected' && (
                  <div className="citizen-detail-block">
                    <div className="citizen-detail-label">Current Status Update</div>
                    <p style={{ margin: 0, fontSize: '0.8125rem', color: '#475569' }}>
                      Current stage: <strong>{getCitizenStatusLabel(detailIssue.status)}</strong>
                      {detailIssue.assignedTeam ? ` • Assigned unit: ${detailIssue.assignedTeam}` : ''}.
                      Last updated on {formatCitizenDate(detailIssue.updatedAt, true)}.
                    </p>
                  </div>
                )}
              </div>

              {/* Modal Footer */}
              <div className="citizen-modal-footer">
                <button
                  type="button"
                  onClick={() => handleLocateOnMap(detailIssue)}
                  className="citizen-btn-secondary"
                >
                  <MapIcon size={15} />
                  <span>Show on Map</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDetailIssue(null)}
                  className="citizen-btn-primary"
                >
                  <span>Close</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Photo Lightbox */}
      {lightboxUrl && (
        <div
          className="citizen-modal-backdrop"
          style={{ zIndex: 1300, backgroundColor: 'rgba(15, 23, 42, 0.85)' }}
          onClick={() => setLightboxUrl(null)}
        >
          <div style={{ position: 'relative', maxWidth: '90vw', maxHeight: '85vh' }} onClick={e => e.stopPropagation()}>
            <img
              src={lightboxUrl}
              alt="Enlarged civic issue photograph"
              style={{ maxWidth: '100%', maxHeight: '85vh', borderRadius: '10px', display: 'block' }}
            />
            <button
              type="button"
              onClick={() => setLightboxUrl(null)}
              aria-label="Close image preview"
              style={{
                position: 'absolute',
                top: '-12px',
                right: '-12px',
                width: '34px',
                height: '34px',
                borderRadius: '50%',
                backgroundColor: '#ffffff',
                color: '#0f172a',
                border: '1px solid #cbd5e1',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer'
              }}
            >
              <X size={16} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
