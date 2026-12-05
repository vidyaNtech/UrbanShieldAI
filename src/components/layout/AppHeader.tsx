import React, { useState, useRef, useEffect, useMemo } from 'react';
import { BrandLogo } from '../common/BrandLogo';
import { NavIcon } from '../common/NavIcon';
import { NotificationDropdown } from './NotificationDropdown';
import { TOP_NAV_ITEMS, findNavItemByPath } from '../../config/navigation';
import { incidentService } from '../../services/incidentService';
import { isCitizenCivicIncident, mapIncidentToCitizenCategory } from '../../config/citizenCategories';
import type { UserProfile, UserRole } from '../../types/auth';
import { 
  Menu, 
  X, 
  ChevronDown, 
  ChevronRight,
  User, 
  LogOut, 
  Sparkles,
  Search,
  MapPin
} from 'lucide-react';

interface AppHeaderProps {
  user: UserProfile;
  currentPath: string;
  onNavigate: (path: string) => void;
  onLogout: () => void;
  onToggleMobileMenu: () => void;
  isMobileMenuOpen: boolean;
  onOpenProfile: () => void;
  onSwitchRoleDemo?: (role: UserRole) => void;
}

export const AppHeader: React.FC<AppHeaderProps> = ({
  user,
  currentPath,
  onNavigate,
  onLogout,
  onToggleMobileMenu,
  isMobileMenuOpen,
  onOpenProfile,
  onSwitchRoleDemo
}) => {
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isRoleSwitcherOpen, setIsRoleSwitcherOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchFocused, setIsSearchFocused] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);
  const roleSwitcherRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);

  // Close menus on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (profileRef.current && !profileRef.current.contains(e.target as Node)) {
        setIsProfileOpen(false);
      }
      if (roleSwitcherRef.current && !roleSwitcherRef.current.contains(e.target as Node)) {
        setIsRoleSwitcherOpen(false);
      }
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setIsSearchFocused(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Derive clean page title & breadcrumb for Citizen top navigation bar
  const citizenHeaderMeta = useMemo(() => {
    if (currentPath === '#/' || currentPath === '#/overview' || currentPath === '#/citizen/overview') {
      return { title: 'Citizen Overview', section: 'Overview' };
    }
    if (currentPath === '#/citizen/report-problem' || currentPath === '#/report-problem' || currentPath === '#/report') {
      return { title: 'Report a Problem', section: 'Report a Problem' };
    }
    if (currentPath === '#/citizen/my-reports' || currentPath === '#/my-reports' || currentPath === '#/community-reports') {
      return { title: 'My Reports', section: 'My Reports' };
    }
    if (currentPath.startsWith('#/incidents/')) {
      const incId = currentPath.replace('#/incidents/', '').trim();
      return { title: `Issue ${incId}`, section: 'Issue Details' };
    }
    if (currentPath === '#/risk-map') {
      return { title: 'Live Civic Risk Map', section: 'Live Civic Risk Map' };
    }
    const navMatch = findNavItemByPath(currentPath, user.role);
    if (navMatch) {
      return { title: navMatch.label, section: navMatch.label };
    }
    return { title: 'Citizen Portal', section: 'Portal' };
  }, [currentPath, user.role]);

  // Search civic issues for Citizen top search bar
  const citizenSearchResults = useMemo(() => {
    if (user.role !== 'citizen' || searchQuery.trim().length < 2) return [];
    const q = searchQuery.toLowerCase().trim();
    return incidentService
      .getAllIncidents()
      .filter(isCitizenCivicIncident)
      .filter(inc =>
        inc.title.toLowerCase().includes(q) ||
        inc.id.toLowerCase().includes(q) ||
        inc.area.toLowerCase().includes(q) ||
        inc.cityOrTown.toLowerCase().includes(q) ||
        inc.district.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [searchQuery, user.role]);

  const getRoleDisplayName = (role: UserRole) => {
    switch (role) {
      case 'citizen': return 'Citizen';
      case 'authority': return 'Authority (BBMP/KDMA)';
      case 'ai_operator': return 'AI Operator (NOC)';
      case 'administrator': return 'System Admin';
    }
  };

  const getRoleBadgeClass = (role: UserRole) => {
    switch (role) {
      case 'citizen': return 'emerald';
      case 'authority': return 'amber';
      case 'ai_operator': return 'blue';
      case 'administrator': return 'purple';
      default: return 'emerald';
    }
  };

  if (user.role === 'citizen') {
    return (
      <header className="app-header citizen-top-header">
        {/* LEFT: Mobile Menu Trigger + Page Title & Breadcrumb */}
        <div className="header-left" style={{ minWidth: 0 }}>
          <button
            type="button"
            className="mobile-menu-btn"
            onClick={onToggleMobileMenu}
            aria-label={isMobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={isMobileMenuOpen}
          >
            {isMobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>

          <div className="citizen-header-title-block">
            <nav aria-label="Breadcrumb" className="citizen-header-breadcrumb">
              <a
                href="#/citizen/overview"
                onClick={e => {
                  e.preventDefault();
                  onNavigate('#/citizen/overview');
                }}
              >
                Citizen Portal
              </a>
              <ChevronRight size={12} />
              <span aria-current="page">{citizenHeaderMeta.section}</span>
            </nav>
            <div className="citizen-header-page-title">{citizenHeaderMeta.title}</div>
          </div>
        </div>

        {/* CENTER/RIGHT: Search Option, Notifications, Role Preview, Citizen Profile & Account Menu */}
        <div className="header-right" style={{ gap: '0.65rem' }}>
          {/* Civic Issue Search */}
          <div ref={searchRef} className="citizen-header-search-wrap">
            <div className="citizen-header-search-box">
              <Search size={15} className="citizen-search-icon" aria-hidden="true" />
              <input
                id="citizen-header-search"
                type="search"
                value={searchQuery}
                onFocus={() => setIsSearchFocused(true)}
                onChange={e => {
                  setSearchQuery(e.target.value);
                  setIsSearchFocused(true);
                }}
                onKeyDown={e => {
                  if (e.key === 'Escape') {
                    setIsSearchFocused(false);
                  }
                }}
                placeholder="Search civic issues, IDs, or areas..."
                aria-label="Search civic issues"
                className="citizen-header-search-input"
              />
            </div>

            {isSearchFocused && searchQuery.trim().length >= 2 && (
              <div className="citizen-search-dropdown" role="listbox" aria-label="Matching civic issues">
                {citizenSearchResults.length === 0 ? (
                  <div className="citizen-search-empty">
                    No civic issues found matching &ldquo;{searchQuery.trim()}&rdquo;
                  </div>
                ) : (
                  citizenSearchResults.map(inc => {
                    const cat = mapIncidentToCitizenCategory(inc);
                    return (
                      <button
                        key={inc.id}
                        type="button"
                        className="citizen-search-result-btn"
                        onClick={() => {
                          setIsSearchFocused(false);
                          setSearchQuery('');
                          onNavigate(`#/incidents/${inc.id}`);
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                          <span style={{ fontWeight: 700, fontSize: '0.8125rem', color: '#0F172A' }}>
                            {inc.title}
                          </span>
                          <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.6875rem', color: '#1D4ED8', fontWeight: 700 }}>
                            {inc.id}
                          </span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.72rem', color: '#64748B', marginTop: '0.15rem' }}>
                          <MapPin size={11} />
                          <span>{inc.area}, {inc.district}</span>
                          <span>•</span>
                          <span>{cat.shortLabel}</span>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* Prototype Role Switcher (preserved for evaluation) */}
          {onSwitchRoleDemo && (
            <div ref={roleSwitcherRef} className="role-switcher-container">
              <button
                type="button"
                onClick={() => setIsRoleSwitcherOpen(prev => !prev)}
                className="role-preview-btn"
                title="Switch role perspective for prototype evaluation"
                aria-expanded={isRoleSwitcherOpen}
              >
                <Sparkles size={13} style={{ color: '#2563EB' }} />
                <span className="role-preview-label">Role: {getRoleDisplayName(user.role)}</span>
                <ChevronDown size={13} />
              </button>

              {isRoleSwitcherOpen && (
                <div className="role-switcher-dropdown">
                  <div className="role-switcher-header">
                    <span>Prototype Role Simulator</span>
                    <p>Preview experience as different civic personas</p>
                  </div>
                  <div className="role-switcher-list">
                    {(['citizen', 'authority', 'ai_operator', 'administrator'] as UserRole[]).map(roleOption => (
                      <button
                        key={roleOption}
                        type="button"
                        className={`role-switcher-item ${user.role === roleOption ? 'active' : ''}`}
                        onClick={() => {
                          onSwitchRoleDemo(roleOption);
                          setIsRoleSwitcherOpen(false);
                        }}
                      >
                        <span className={`role-dot ${roleOption}`} />
                        <span>{getRoleDisplayName(roleOption)}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Notifications Icon */}
          <NotificationDropdown />

          {/* Citizen Profile / Avatar & Account Menu */}
          <div ref={profileRef} style={{ position: 'relative' }}>
            <button
              type="button"
              onClick={() => setIsProfileOpen(prev => !prev)}
              className="user-profile-trigger"
              aria-expanded={isProfileOpen}
              aria-label="User account menu"
            >
              <div className="user-avatar-circle citizen-avatar-blue">
                {user.fullName.charAt(0).toUpperCase()}
              </div>
              <div className="user-info-text">
                <span className="user-name">{user.fullName}</span>
                <span className="role-badge blue" style={{ padding: '0.1rem 0.4rem', fontSize: '0.625rem' }}>
                  Citizen
                </span>
              </div>
              <ChevronDown size={14} style={{ color: 'var(--text-muted)' }} />
            </button>

            {isProfileOpen && (
              <div className="user-dropdown-menu">
                <div className="user-dropdown-header">
                  <div style={{ fontWeight: 700, color: 'var(--text-primary)', fontSize: '0.875rem' }}>
                    {user.fullName}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.1rem' }}>
                    {user.email}
                  </div>
                  <div style={{ fontSize: '0.6875rem', color: '#1D4ED8', marginTop: '0.35rem', fontWeight: 600 }}>
                    {user.district || 'Karnataka'} • Citizen Account
                  </div>
                </div>

                <div className="user-dropdown-body">
                  <button
                    type="button"
                    className="dropdown-item"
                    onClick={() => {
                      setIsProfileOpen(false);
                      onOpenProfile();
                    }}
                  >
                    <User size={15} />
                    <span>Session Profile Details</span>
                  </button>

                  <div className="dropdown-divider" />

                  <button
                    type="button"
                    className="dropdown-item text-danger"
                    onClick={() => {
                      setIsProfileOpen(false);
                      onLogout();
                    }}
                  >
                    <LogOut size={15} />
                    <span>Sign Out Session</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>
    );
  }

  return (
    <header className="app-header">
      {/* LEFT SECTION: Brand Logo & Product Descriptor */}
      <div className="header-left">
        {/* Mobile menu trigger */}
        <button
          type="button"
          className="mobile-menu-btn"
          onClick={onToggleMobileMenu}
          aria-label={isMobileMenuOpen ? 'Close navigation drawer' : 'Open navigation drawer'}
          aria-expanded={isMobileMenuOpen}
        >
          {isMobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
        </button>

        <a
          href="#/overview"
          onClick={e => {
            e.preventDefault();
            onNavigate('#/overview');
          }}
          style={{ textDecoration: 'none' }}
          title="UrbanShield AI Home"
        >
          <BrandLogo size="sm" variant="dark" showSubtitle={false} />
        </a>

        <div className="header-descriptor-divider" />
        <span className="header-descriptor-text">
          Karnataka Urban Risk Intelligence
        </span>
      </div>

      {/* CENTRE SECTION: Top Navigation Links */}
      <nav className="header-nav" aria-label="Main Navigation">
        {TOP_NAV_ITEMS.map(item => {
          const isActive = currentPath === item.path || (item.path === '#/overview' && currentPath.endsWith('/overview'));
          return (
            <a
              key={item.id}
              href={item.path}
              onClick={e => {
                e.preventDefault();
                onNavigate(item.path);
              }}
              className={`header-nav-link ${isActive ? 'active' : ''}`}
              title={item.description}
            >
              <NavIcon name={item.iconName} size={15} />
              <span>{item.label}</span>
              {item.badge && (
                <span className={`header-nav-badge ${item.badgeVariant || 'default'}`}>
                  {item.badge}
                </span>
              )}
            </a>
          );
        })}
      </nav>

      {/* RIGHT SECTION: Notifications, Role Preview Switcher, User Avatar & Menu */}
      <div className="header-right">
        {/* Prototype Role Switcher Quick Pill */}
        {onSwitchRoleDemo && (
          <div ref={roleSwitcherRef} className="role-switcher-container">
            <button
              type="button"
              onClick={() => setIsRoleSwitcherOpen(prev => !prev)}
              className="role-preview-btn"
              title="Switch role perspective for prototype evaluation"
              aria-expanded={isRoleSwitcherOpen}
            >
              <Sparkles size={13} style={{ color: 'var(--brand-primary)' }} />
              <span className="role-preview-label">Role: {getRoleDisplayName(user.role)}</span>
              <ChevronDown size={13} />
            </button>

            {isRoleSwitcherOpen && (
              <div className="role-switcher-dropdown">
                <div className="role-switcher-header">
                  <span>Prototype Role Simulator</span>
                  <p>Preview experience as different civic personas</p>
                </div>
                <div className="role-switcher-list">
                  {(['citizen', 'authority', 'ai_operator', 'administrator'] as UserRole[]).map(roleOption => (
                    <button
                      key={roleOption}
                      type="button"
                      className={`role-switcher-item ${user.role === roleOption ? 'active' : ''}`}
                      onClick={() => {
                        onSwitchRoleDemo(roleOption);
                        setIsRoleSwitcherOpen(false);
                      }}
                    >
                      <span className={`role-dot ${roleOption}`} />
                      <span>{getRoleDisplayName(roleOption)}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Notifications Dropdown */}
        <NotificationDropdown />

        {/* User Profile Menu */}
        <div ref={profileRef} style={{ position: 'relative' }}>
          <button
            type="button"
            onClick={() => setIsProfileOpen(prev => !prev)}
            className="user-profile-trigger"
            aria-expanded={isProfileOpen}
            aria-label="User account menu"
          >
            <div className="user-avatar-circle">
              {user.fullName.charAt(0).toUpperCase()}
            </div>
            <div className="user-info-text">
              <span className="user-name">{user.fullName}</span>
              <span className={`role-badge ${getRoleBadgeClass(user.role)}`} style={{ padding: '0.1rem 0.4rem', fontSize: '0.625rem' }}>
                {getRoleDisplayName(user.role)}
              </span>
            </div>
            <ChevronDown size={14} style={{ color: 'var(--text-muted)' }} />
          </button>

          {isProfileOpen && (
            <div className="user-dropdown-menu">
              {/* Profile Card Summary */}
              <div className="user-dropdown-header">
                <div style={{ fontWeight: 700, color: 'var(--text-primary)', fontSize: '0.875rem' }}>
                  {user.fullName}
                </div>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.1rem' }}>
                  {user.email}
                </div>
                <div style={{ fontSize: '0.6875rem', color: '#059669', marginTop: '0.35rem', fontWeight: 600 }}>
                  {user.department || 'Karnataka Public Access'}
                </div>
              </div>

              {/* Menu items */}
              <div className="user-dropdown-body">
                <button
                  type="button"
                  className="dropdown-item"
                  onClick={() => {
                    setIsProfileOpen(false);
                    onOpenProfile();
                  }}
                >
                  <User size={15} />
                  <span>Session Profile Details</span>
                </button>

                <div className="dropdown-divider" />

                <button
                  type="button"
                  className="dropdown-item text-danger"
                  onClick={() => {
                    setIsProfileOpen(false);
                    onLogout();
                  }}
                >
                  <LogOut size={15} />
                  <span>Sign Out Session</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
