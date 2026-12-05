import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { Breadcrumbs } from '../layout/Breadcrumbs';
import { NavIcon } from '../common/NavIcon';
import { EmptyState } from '../common/EmptyState';
import {
  citizenNotificationService,
  type CitizenNotification,
  type CitizenNotificationGroup,
  type CitizenNotificationPreferences
} from '../../services/citizenNotificationService';
import type { UserProfile } from '../../types/auth';
import {
  Bell,
  BellOff,
  CheckCheck,
  Check,
  Search,
  SlidersHorizontal,
  ArrowRight,
  Clock,
  FileText,
  MapPin,
  Megaphone,
  AlertCircle,
  RefreshCw,
  X,
  Info
} from 'lucide-react';

interface CitizenAlertsViewProps {
  user: UserProfile;
  onNavigate: (path: string) => void;
}

type AlertsFilterTab =
  | 'all'
  | 'unread'
  | 'my_report_updates'
  | 'nearby_civic_alerts'
  | 'government_announcements';

function getGroupMeta(group: CitizenNotificationGroup): {
  label: string;
  badgeBg: string;
  badgeColor: string;
  badgeBorder: string;
  iconBg: string;
  iconColor: string;
} {
  switch (group) {
    case 'my_report_updates':
      return {
        label: 'My Report Update',
        badgeBg: '#EFF6FF',
        badgeColor: '#1D4ED8',
        badgeBorder: '#BFDBFE',
        iconBg: '#DBEAFE',
        iconColor: '#1E40AF'
      };
    case 'nearby_civic_alerts':
      return {
        label: 'Nearby Civic Alert',
        badgeBg: '#F0F9FF',
        badgeColor: '#0369A1',
        badgeBorder: '#BAE6FD',
        iconBg: '#E0F2FE',
        iconColor: '#0284C7'
      };
    case 'government_announcements':
      return {
        label: 'Government Announcement',
        badgeBg: '#F8FAFC',
        badgeColor: '#334155',
        badgeBorder: '#CBD5E1',
        iconBg: '#F1F5F9',
        iconColor: '#0F172A'
      };
  }
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return 'Date unavailable';
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

export const CitizenAlertsView: React.FC<CitizenAlertsViewProps> = ({
  user,
  onNavigate
}) => {
  const [storeVersion, setStoreVersion] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [manualError, setManualError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<AlertsFilterTab>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showPrefsModal, setShowPrefsModal] = useState(false);
  const [selectedAnnouncement, setSelectedAnnouncement] = useState<CitizenNotification | null>(null);

  const [draftPrefs, setDraftPrefs] = useState<CitizenNotificationPreferences>(() =>
    citizenNotificationService.getPreferences(user.id)
  );

  useEffect(() => {
    const timer = window.setTimeout(() => setIsLoading(false), 120);
    const unsub = citizenNotificationService.subscribe(() => {
      setStoreVersion(v => v + 1);
    });
    return () => {
      window.clearTimeout(timer);
      unsub();
    };
  }, []);

  useEffect(() => {
    setDraftPrefs(citizenNotificationService.getPreferences(user.id));
  }, [user.id, storeVersion]);

  useEffect(() => {
    if (!showPrefsModal && !selectedAnnouncement) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShowPrefsModal(false);
        setSelectedAnnouncement(null);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [showPrefsModal, selectedAnnouncement]);

  const { notifications, dataError } = useMemo(() => {
    try {
      const list = citizenNotificationService.getNotifications(user);
      return { notifications: list, dataError: null as string | null };
    } catch (err) {
      return {
        notifications: [] as CitizenNotification[],
        dataError: err instanceof Error ? err.message : 'Unable to load notifications.'
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, storeVersion]);

  const activeError = manualError || dataError;

  const counts = useMemo(() => {
    const total = notifications.length;
    const unread = notifications.filter(n => !n.read).length;
    const reportUpdates = notifications.filter(n => n.group === 'my_report_updates').length;
    const nearbyAlerts = notifications.filter(n => n.group === 'nearby_civic_alerts').length;
    const announcements = notifications.filter(n => n.group === 'government_announcements').length;
    return { total, unread, reportUpdates, nearbyAlerts, announcements };
  }, [notifications]);

  const filteredNotifications = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return notifications.filter(n => {
      if (activeTab === 'unread' && n.read) return false;
      if (activeTab === 'my_report_updates' && n.group !== 'my_report_updates') return false;
      if (activeTab === 'nearby_civic_alerts' && n.group !== 'nearby_civic_alerts') return false;
      if (activeTab === 'government_announcements' && n.group !== 'government_announcements') return false;

      if (q.length > 0) {
        const matches =
          n.title.toLowerCase().includes(q) ||
          n.description.toLowerCase().includes(q) ||
          n.subtype.toLowerCase().includes(q) ||
          (n.relatedIncidentId ? n.relatedIncidentId.toLowerCase().includes(q) : false) ||
          (n.locationLabel ? n.locationLabel.toLowerCase().includes(q) : false);
        if (!matches) return false;
      }

      return true;
    });
  }, [notifications, activeTab, searchQuery]);

  const handleMarkAsRead = useCallback(
    (id: string) => {
      citizenNotificationService.markAsRead(user.id, id);
    },
    [user.id]
  );

  const handleMarkAllAsRead = useCallback(() => {
    const unreadIds = notifications.filter(n => !n.read).map(n => n.id);
    if (unreadIds.length > 0) {
      citizenNotificationService.markAllAsRead(user.id, unreadIds);
    }
  }, [notifications, user.id]);

  const handleViewDetails = useCallback(
    (notif: CitizenNotification) => {
      citizenNotificationService.markAsRead(user.id, notif.id);
      if (notif.relatedIncidentId) {
        onNavigate(`#/incidents/${notif.relatedIncidentId}`);
      } else {
        setSelectedAnnouncement(notif);
      }
    },
    [user.id, onNavigate]
  );

  const handleSavePreferences = useCallback(() => {
    citizenNotificationService.savePreferences(user.id, draftPrefs);
    setShowPrefsModal(false);
  }, [user.id, draftPrefs]);

  const handleRetry = useCallback(() => {
    setManualError(null);
    setIsLoading(true);
    try {
      citizenNotificationService.getNotifications(user);
      setStoreVersion(v => v + 1);
    } catch (err) {
      setManualError(err instanceof Error ? err.message : 'Unable to reload notifications.');
    } finally {
      setIsLoading(false);
    }
  }, [user]);

  const summaryCards: Array<{
    id: AlertsFilterTab;
    label: string;
    value: number;
    desc: string;
    icon: React.ComponentType<{ size?: number }>;
    iconBg: string;
    iconColor: string;
    dotColor: string;
  }> = [
    {
      id: 'all',
      label: 'Total Notifications',
      value: counts.total,
      desc: 'All active civic notifications',
      icon: Bell,
      iconBg: '#EFF6FF',
      iconColor: '#1D4ED8',
      dotColor: '#2563EB'
    },
    {
      id: 'unread',
      label: 'Unread Notifications',
      value: counts.unread,
      desc: counts.unread > 0 ? 'Awaiting your review' : 'All notifications read',
      icon: BellOff,
      iconBg: '#FFFBEB',
      iconColor: '#B45309',
      dotColor: '#D97706'
    },
    {
      id: 'my_report_updates',
      label: 'Report Updates',
      value: counts.reportUpdates,
      desc: 'Progress on your submissions',
      icon: FileText,
      iconBg: '#F0F9FF',
      iconColor: '#0369A1',
      dotColor: '#0284C7'
    },
    {
      id: 'nearby_civic_alerts',
      label: 'Nearby Civic Alerts',
      value: counts.nearbyAlerts,
      desc: 'Neighbourhood infrastructure notices',
      icon: MapPin,
      iconBg: '#EEF2FF',
      iconColor: '#4338CA',
      dotColor: '#4F46E5'
    }
  ];

  const filterTabs: Array<{ id: AlertsFilterTab; label: string; count: number }> = [
    { id: 'all', label: 'All', count: counts.total },
    { id: 'unread', label: 'Unread', count: counts.unread },
    { id: 'my_report_updates', label: 'My Report Updates', count: counts.reportUpdates },
    { id: 'nearby_civic_alerts', label: 'Nearby Civic Alerts', count: counts.nearbyAlerts },
    { id: 'government_announcements', label: 'Government Announcements', count: counts.announcements }
  ];

  return (
    <div className="citizen-alerts-page" style={{ display: 'flex', flexDirection: 'column', gap: '1.35rem' }}>
      {/* 1. Page Header */}
      <header className="citizen-community-header-card">
        <Breadcrumbs
          items={[
            { label: 'Citizen Portal', path: '#/citizen/overview' },
            { label: 'Alerts', isCurrent: true }
          ]}
          onNavigate={onNavigate}
        />

        <div className="citizen-community-header-top">
          <div>
            <h1 className="citizen-community-title">Notifications &amp; Alerts</h1>
            <p className="citizen-community-subtitle">
              Stay informed about your reported issues, neighbourhood problems and important civic announcements.
            </p>
          </div>

          <div className="citizen-community-header-actions">
            <button
              type="button"
              onClick={handleMarkAllAsRead}
              disabled={counts.unread === 0}
              className="citizen-btn-secondary"
              style={{
                opacity: counts.unread === 0 ? 0.55 : 1,
                cursor: counts.unread === 0 ? 'not-allowed' : 'pointer'
              }}
            >
              <CheckCheck size={16} />
              <span>Mark All as Read</span>
            </button>

            <button
              type="button"
              onClick={() => setShowPrefsModal(true)}
              className="citizen-btn-primary"
            >
              <SlidersHorizontal size={15} />
              <span>Notification Preferences</span>
            </button>
          </div>
        </div>
      </header>

      {/* Error State */}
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
            onClick={handleRetry}
            className="citizen-btn-secondary"
            style={{ padding: '0.35rem 0.75rem', fontSize: '0.8125rem' }}
          >
            <RefreshCw size={14} />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* 2. Four Summary Cards */}
      <section className="citizen-stats-grid" aria-label="Notification summary">
        {summaryCards.map(card => {
          const IconComp = card.icon;
          const isSelected = activeTab === card.id && card.id !== 'all';
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => setActiveTab(card.id)}
              className={`citizen-stat-card ${isSelected ? 'is-selected' : ''}`}
              aria-pressed={activeTab === card.id}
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
                <span>{card.desc}</span>
              </div>
            </button>
          );
        })}
      </section>

      {/* 3. Filter Tabs & Search Bar */}
      <section className="citizen-panel-card" aria-label="Notification filters and search">
        <div className="citizen-community-controls-row">
          {/* Notification Search */}
          <div className="citizen-community-search-wrap">
            <Search size={16} className="citizen-community-search-icon" aria-hidden="true" />
            <input
              id="alerts-search"
              type="search"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search notification titles, descriptions, or report IDs..."
              aria-label="Search notifications"
              className="citizen-community-search-input"
            />
          </div>

          {searchQuery.trim().length > 0 && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="citizen-clear-filters-btn"
            >
              <X size={14} />
              <span>Clear Search</span>
            </button>
          )}
        </div>

        {/* Filter Tabs */}
        <div className="citizen-alerts-tabs" role="tablist" aria-label="Notification categories">
          {filterTabs.map(tab => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setActiveTab(tab.id)}
                className={`citizen-alerts-tab-btn ${isActive ? 'active' : ''}`}
              >
                <span>{tab.label}</span>
                <span className="citizen-alerts-tab-count">{tab.count}</span>
              </button>
            );
          })}
        </div>

        {activeTab === 'government_announcements' && (
          <div className="citizen-alerts-fallback-banner">
            <Info size={15} style={{ flexShrink: 0, color: '#1D4ED8' }} />
            <span>
              <strong>Prototype Fallback Notice:</strong> No live government announcement feed is connected yet. Entries below are clearly labeled sample civic notices for demonstration.
            </span>
          </div>
        )}
      </section>

      {/* 4. Notifications Feed (Loading / Empty / List) */}
      <section aria-label="Notifications list">
        {isLoading ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            {[1, 2, 3, 4].map(n => (
              <div key={n} className="citizen-skeleton" style={{ height: '114px', borderRadius: '14px' }} />
            ))}
          </div>
        ) : notifications.length === 0 ? (
          <div className="citizen-panel-card">
            <EmptyState
              title="No Notifications Available"
              description="You do not have any active notifications right now. Check your Notification Preferences or submit a civic problem report to start receiving status updates."
              actionText="Open Notification Preferences"
              onAction={() => setShowPrefsModal(true)}
            />
          </div>
        ) : filteredNotifications.length === 0 ? (
          <div className="citizen-panel-card">
            {searchQuery.trim().length > 0 ? (
              <EmptyState
                title="No Matching Notifications"
                description={`No notifications matched "${searchQuery.trim()}". Try a different keyword or clear the search filter.`}
                actionText="Clear Search"
                onAction={() => setSearchQuery('')}
              />
            ) : activeTab === 'unread' ? (
              <EmptyState
                title="No Unread Notifications"
                description="You're all caught up! All your report updates, nearby civic alerts, and announcements have been read."
                actionText="View All Notifications"
                onAction={() => setActiveTab('all')}
              />
            ) : (
              <EmptyState
                title="No Notifications in This Category"
                description="There are currently no notifications under this filter. Try viewing all notifications or submitting a civic report."
                actionText="View All Notifications"
                onAction={() => setActiveTab('all')}
              />
            )}
          </div>
        ) : (
          <div className="citizen-alerts-list">
            {filteredNotifications.map(notif => {
              const groupMeta = getGroupMeta(notif.group);
              const isUnread = !notif.read;

              return (
                <article
                  key={notif.id}
                  className={`citizen-alert-card ${isUnread ? 'unread' : 'read'}`}
                >
                  {/* Icon Column */}
                  <div
                    className="citizen-alert-icon"
                    style={{ backgroundColor: groupMeta.iconBg, color: groupMeta.iconColor }}
                    aria-hidden="true"
                  >
                    <NavIcon name={notif.iconName} size={20} />
                  </div>

                  {/* Main Body */}
                  <div className="citizen-alert-body">
                    <div className="citizen-alert-top-row">
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                        <span
                          className="citizen-cat-badge"
                          style={{
                            backgroundColor: groupMeta.badgeBg,
                            color: groupMeta.badgeColor,
                            borderColor: groupMeta.badgeBorder
                          }}
                        >
                          {groupMeta.label}
                        </span>

                        <span className="citizen-alert-subtype">{notif.subtype}</span>

                        {notif.isSampleFallback && (
                          <span className="citizen-sample-pill">Sample Fallback</span>
                        )}

                        {notif.relatedIncidentId && (
                          <span className="citizen-id-pill">{notif.relatedIncidentId}</span>
                        )}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        {isUnread ? (
                          <span className="citizen-unread-pill">
                            <span className="citizen-unread-dot" aria-hidden="true" />
                            <span>Unread</span>
                          </span>
                        ) : (
                          <span className="citizen-read-pill">Read</span>
                        )}
                      </div>
                    </div>

                    <h2 className="citizen-alert-title">{notif.title}</h2>

                    <p className="citizen-alert-desc">{notif.description}</p>

                    <div className="citizen-alert-footer">
                      <div className="citizen-alert-meta">
                        <span className="citizen-meta-entry">
                          <Clock size={13} />
                          <span>{formatDateTime(notif.timestamp)}</span>
                        </span>
                        {notif.locationLabel && (
                          <span className="citizen-meta-entry">
                            <MapPin size={13} style={{ color: '#2563EB' }} />
                            <span>{notif.locationLabel}</span>
                          </span>
                        )}
                      </div>

                      <div className="citizen-alert-actions">
                        {isUnread && (
                          <button
                            type="button"
                            onClick={() => handleMarkAsRead(notif.id)}
                            className="citizen-mark-read-btn"
                          >
                            <Check size={14} />
                            <span>Mark as Read</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => handleViewDetails(notif)}
                          className="citizen-btn-primary"
                          style={{ padding: '0.42rem 0.85rem', fontSize: '0.8125rem' }}
                        >
                          <span>View Details</span>
                          <ArrowRight size={14} />
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* 5. Notification Preferences Modal */}
      {showPrefsModal && (
        <div
          className="citizen-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="citizen-prefs-title"
          onClick={() => setShowPrefsModal(false)}
        >
          <div className="citizen-modal-panel" style={{ maxWidth: '500px' }} onClick={e => e.stopPropagation()}>
            <div className="citizen-modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <SlidersHorizontal size={18} style={{ color: '#1D4ED8' }} />
                <h2 id="citizen-prefs-title" style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#0F172A' }}>
                  Notification Preferences
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowPrefsModal(false)}
                className="citizen-modal-close"
                aria-label="Close notification preferences"
              >
                <X size={18} />
              </button>
            </div>

            <div className="citizen-modal-body">
              <p style={{ margin: 0, fontSize: '0.84rem', color: '#475569', lineHeight: 1.5 }}>
                Choose which notification categories appear in your Citizen Notification Centre. Preferences are saved locally in your browser.
              </p>

              <label className="citizen-pref-row">
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.875rem', color: '#0F172A' }}>
                    My Report Updates
                  </div>
                  <div style={{ fontSize: '0.78rem', color: '#64748B' }}>
                    Status changes when your submitted reports are reviewed, assigned, worked on, or resolved.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={draftPrefs.myReportUpdates}
                  onChange={e => setDraftPrefs(prev => ({ ...prev, myReportUpdates: e.target.checked }))}
                  style={{ width: '18px', height: '18px', accentColor: '#2563EB' }}
                />
              </label>

              <label className="citizen-pref-row">
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.875rem', color: '#0F172A' }}>
                    Nearby Civic Alerts
                  </div>
                  <div style={{ fontSize: '0.78rem', color: '#64748B' }}>
                    Pothole, road damage, drainage, waste, streetlight, and bus stand reports in your district.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={draftPrefs.nearbyCivicAlerts}
                  onChange={e => setDraftPrefs(prev => ({ ...prev, nearbyCivicAlerts: e.target.checked }))}
                  style={{ width: '18px', height: '18px', accentColor: '#2563EB' }}
                />
              </label>

              <label className="citizen-pref-row">
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.875rem', color: '#0F172A' }}>
                    Government Announcements (Sample Fallback)
                  </div>
                  <div style={{ fontSize: '0.78rem', color: '#64748B' }}>
                    Road repair, public infrastructure maintenance, and civic service notices.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={draftPrefs.governmentAnnouncements}
                  onChange={e => setDraftPrefs(prev => ({ ...prev, governmentAnnouncements: e.target.checked }))}
                  style={{ width: '18px', height: '18px', accentColor: '#2563EB' }}
                />
              </label>
            </div>

            <div className="citizen-modal-footer">
              <button
                type="button"
                onClick={() => setShowPrefsModal(false)}
                className="citizen-btn-secondary"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSavePreferences}
                className="citizen-btn-primary"
              >
                Save Preferences
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 6. Sample Government Announcement Details Modal */}
      {selectedAnnouncement && (
        <div
          className="citizen-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="citizen-announcement-title"
          onClick={() => setSelectedAnnouncement(null)}
        >
          <div className="citizen-modal-panel" style={{ maxWidth: '540px' }} onClick={e => e.stopPropagation()}>
            <div className="citizen-modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <Megaphone size={17} style={{ color: '#1D4ED8' }} />
                <span className="citizen-alert-subtype">{selectedAnnouncement.subtype}</span>
                {selectedAnnouncement.isSampleFallback && (
                  <span className="citizen-sample-pill">Sample Fallback</span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedAnnouncement(null)}
                className="citizen-modal-close"
                aria-label="Close announcement details"
              >
                <X size={18} />
              </button>
            </div>

            <div className="citizen-modal-body">
              <h2 id="citizen-announcement-title" style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: '#0F172A' }}>
                {selectedAnnouncement.title}
              </h2>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.85rem', fontSize: '0.8rem', color: '#64748B' }}>
                <span className="citizen-meta-entry">
                  <Clock size={13} />
                  <span>{formatDateTime(selectedAnnouncement.timestamp)}</span>
                </span>
                {selectedAnnouncement.locationLabel && (
                  <span className="citizen-meta-entry">
                    <MapPin size={13} />
                    <span>{selectedAnnouncement.locationLabel}</span>
                  </span>
                )}
              </div>
              <div className="citizen-detail-block">
                <p style={{ margin: 0, fontSize: '0.875rem', color: '#334155', lineHeight: 1.6 }}>
                  {selectedAnnouncement.description}
                </p>
              </div>
            </div>

            <div className="citizen-modal-footer">
              <button
                type="button"
                onClick={() => setSelectedAnnouncement(null)}
                className="citizen-btn-primary"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
