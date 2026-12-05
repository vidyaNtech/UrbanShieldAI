import React, { useState } from 'react';
import { ROLE_SIDEBAR_NAV } from '../../config/navigation';
import { NavIcon } from '../common/NavIcon';
import { BrandLogo } from '../common/BrandLogo';
import type { UserProfile } from '../../types/auth';
import { 
  ChevronLeft, 
  ChevronRight, 
  Radio, 
  X,
  LogOut,
  Shield
} from 'lucide-react';

interface AppSidebarProps {
  user: UserProfile;
  currentPath: string;
  onNavigate: (path: string) => void;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
  onOpenProfile?: () => void;
  onLogout?: () => void;
}

function isCitizenNavItemActive(itemPath: string, currentPath: string): boolean {
  if (currentPath === itemPath) return true;
  if (itemPath === '#/citizen/overview') {
    return currentPath === '#/' || currentPath === '#/overview';
  }
  if (itemPath === '#/citizen/report-problem') {
    return currentPath === '#/report-problem' || currentPath === '#/report';
  }
  if (itemPath === '#/citizen/my-reports') {
    return currentPath === '#/my-reports' || currentPath === '#/community-reports';
  }
  return false;
}

export const AppSidebar: React.FC<AppSidebarProps> = ({
  user,
  currentPath,
  onNavigate,
  isMobileOpen,
  onCloseMobile,
  onOpenProfile,
  onLogout
}) => {
  const [isCollapsed, setIsCollapsed] = useState(false);

  const roleNav = ROLE_SIDEBAR_NAV[user.role] || ROLE_SIDEBAR_NAV.citizen;
  const isCitizen = user.role === 'citizen';

  const handleItemClick = (path: string) => {
    onNavigate(path);
    if (isMobileOpen) {
      onCloseMobile();
    }
  };

  if (isCitizen) {
    return (
      <>
        {isMobileOpen && (
          <div
            className="sidebar-backdrop"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
        )}

        <aside
          className={`app-sidebar citizen-sidebar ${isCollapsed ? 'collapsed' : ''} ${isMobileOpen ? 'mobile-open' : ''}`}
          aria-label="Citizen Sidebar Navigation"
        >
          {/* Mobile Drawer Close Header */}
          <div className="sidebar-mobile-header">
            <BrandLogo size="sm" variant="dark" showSubtitle={false} />
            <button
              type="button"
              onClick={onCloseMobile}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--text-muted)',
                cursor: 'pointer',
                padding: '4px',
                display: 'flex'
              }}
              aria-label="Close navigation menu"
            >
              <X size={20} />
            </button>
          </div>

          {/* Desktop Brand Header inside Persistent Left Sidebar */}
          <div className="citizen-sidebar-brand">
            <a
              href="#/citizen/overview"
              onClick={e => {
                e.preventDefault();
                handleItemClick('#/citizen/overview');
              }}
              style={{ textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '0.65rem', minWidth: 0 }}
              title="UrbanShield AI Citizen Portal"
            >
              {!isCollapsed ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                  <BrandLogo size="sm" variant="dark" showSubtitle={false} />
                  <span className="citizen-sidebar-portal-tag">
                    Citizen Civic Portal
                  </span>
                </div>
              ) : (
                <div
                  style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: '10px',
                    backgroundColor: '#EFF6FF',
                    color: '#1D4ED8',
                    border: '1px solid #BFDBFE',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    margin: '0 auto'
                  }}
                >
                  <Shield size={18} />
                </div>
              )}
            </a>
          </div>

          {/* Citizen Navigation Links */}
          <nav className="sidebar-nav-list" aria-label="Citizen Navigation">
            {roleNav.items.map(item => {
              const isActive = isCitizenNavItemActive(item.path, currentPath);
              return (
                <a
                  key={item.id}
                  href={item.path}
                  onClick={e => {
                    e.preventDefault();
                    handleItemClick(item.path);
                  }}
                  className={`sidebar-nav-item ${isActive ? 'active' : ''}`}
                  title={item.description || item.label}
                  aria-current={isActive ? 'page' : undefined}
                >
                  <div className="sidebar-icon-wrap">
                    <NavIcon name={item.iconName} size={18} />
                  </div>

                  {!isCollapsed && (
                    <span className="sidebar-item-label">
                      {item.label}
                    </span>
                  )}

                  {!isCollapsed && item.badge && (
                    <span className={`sidebar-item-badge ${item.badgeVariant || 'default'}`}>
                      {item.badge}
                    </span>
                  )}
                </a>
              );
            })}
          </nav>

          {/* Citizen Profile Section & Collapse Control at Bottom of Sidebar */}
          <div className="sidebar-footer citizen-sidebar-footer">
            <div className={`citizen-sidebar-profile ${isCollapsed ? 'collapsed' : ''}`}>
              <button
                type="button"
                onClick={() => {
                  if (onOpenProfile) onOpenProfile();
                  if (isMobileOpen) onCloseMobile();
                }}
                className="citizen-sidebar-profile-btn"
                title="View Citizen Profile"
              >
                <div className="citizen-avatar-badge">
                  {user.fullName.charAt(0).toUpperCase()}
                </div>
                {!isCollapsed && (
                  <div className="citizen-profile-meta">
                    <span className="citizen-profile-name">{user.fullName}</span>
                    <span className="citizen-profile-district">
                      {user.district || 'Karnataka'} • Citizen
                    </span>
                  </div>
                )}
              </button>

              {!isCollapsed && onLogout && (
                <button
                  type="button"
                  onClick={onLogout}
                  className="citizen-sidebar-logout-btn"
                  title="Sign Out"
                  aria-label="Sign Out"
                >
                  <LogOut size={15} />
                </button>
              )}
            </div>

            <button
              type="button"
              className="sidebar-collapse-btn"
              onClick={() => setIsCollapsed(prev => !prev)}
              aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {isCollapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
              {!isCollapsed && <span>Collapse Sidebar</span>}
            </button>
          </div>
        </aside>
      </>
    );
  }

  return (
    <>
      {/* Mobile Backdrop Overlay */}
      {isMobileOpen && (
        <div
          className="sidebar-backdrop"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      {/* Main Sidebar Container */}
      <aside
        className={`app-sidebar ${isCollapsed ? 'collapsed' : ''} ${isMobileOpen ? 'mobile-open' : ''}`}
        aria-label="Sidebar Navigation"
      >
        {/* Mobile Header (Close Button) */}
        <div className="sidebar-mobile-header">
          <span style={{ fontWeight: 700, fontSize: '0.9375rem', color: 'var(--text-primary)' }}>
            UrbanShield Navigation
          </span>
          <button
            type="button"
            onClick={onCloseMobile}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--text-muted)',
              cursor: 'pointer',
              padding: '4px'
            }}
            aria-label="Close sidebar"
          >
            <X size={20} />
          </button>
        </div>

        {/* Role Section Title & Clearance Header */}
        <div className="sidebar-section-header">
          {!isCollapsed ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
              <span className="sidebar-section-title">
                {roleNav.sectionTitle}
              </span>
              <span className="sidebar-section-subtitle">
                {user.department || user.district || 'Karnataka State Grid'}
              </span>
            </div>
          ) : (
            <div style={{ textAlign: 'center', width: '100%' }}>
              <Radio size={16} style={{ color: 'var(--brand-primary)' }} />
            </div>
          )}
        </div>

        {/* Navigation List */}
        <nav className="sidebar-nav-list" aria-label="Role Navigation">
          {roleNav.items.map(item => {
            const isActive = currentPath === item.path;
            return (
              <a
                key={item.id}
                href={item.path}
                onClick={e => {
                  e.preventDefault();
                  handleItemClick(item.path);
                }}
                className={`sidebar-nav-item ${isActive ? 'active' : ''}`}
                title={item.description || item.label}
              >
                <div className="sidebar-icon-wrap">
                  <NavIcon name={item.iconName} size={17} />
                </div>

                {!isCollapsed && (
                  <span className="sidebar-item-label">
                    {item.label}
                  </span>
                )}

                {!isCollapsed && item.badge && (
                  <span className={`sidebar-item-badge ${item.badgeVariant || 'default'}`}>
                    {item.badge}
                  </span>
                )}
              </a>
            );
          })}
        </nav>

        {/* Sidebar Footer with Status and Desktop Collapse Toggle */}
        <div className="sidebar-footer">
          {!isCollapsed && (
            <div className="sidebar-telemetry-badge">
              <span className="telemetry-dot" />
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <span style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>
                  31 Districts Live
                </span>
                <span style={{ fontSize: '0.6875rem', color: 'var(--text-muted)' }}>
                  GIS & Telemetry Online
                </span>
              </div>
            </div>
          )}

          {/* Desktop Collapse / Expand Toggle Button */}
          <button
            type="button"
            className="sidebar-collapse-btn"
            onClick={() => setIsCollapsed(prev => !prev)}
            aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {isCollapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
            {!isCollapsed && <span>Collapse Sidebar</span>}
          </button>
        </div>
      </aside>
    </>
  );
};
