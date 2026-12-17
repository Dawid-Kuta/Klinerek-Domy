import React from 'react';
import { CalendarDays, KeyRound, LogOut, Users } from 'lucide-react';
import type { HomeSummary, MemberProfile } from '../lib/backend';
import { formatWeekRangePl } from '../shared/rotation';
import { CopyCodeButton } from './CopyCodeButton';
import { HomeBrandMascot, MemberAvatar } from './MascotArt';

interface HeaderProps {
  home: HomeSummary;
  user: MemberProfile;
  memberCount: number;
  currentWeekStart: string;
  cycleWeek: number;
  cycleLength: number;
  onLogout: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  home,
  user,
  memberCount,
  currentWeekStart,
  cycleWeek,
  cycleLength,
  onLogout,
}) => {
  return (
    <header className="app-header">
      <div className="header-top-row">
        <div className="brand-lockup">
          <HomeBrandMascot size={48} />
          <div>
            <h1 className="brand-title">{home.name}</h1>
            <div className="brand-subtitle">
              <span className="week-pill">
                <CalendarDays size={14} aria-hidden="true" />
                Tydzień {cycleWeek} z {cycleLength} • {formatWeekRangePl(currentWeekStart)}
              </span>
              <span className="week-pill" style={{ background: 'var(--bg-soft)', color: 'var(--text-main)', borderColor: 'var(--border-soft)' }}>
                <Users size={13} aria-hidden="true" />
                {memberCount} {memberCount === 1 ? 'osoba' : memberCount >= 2 && memberCount <= 4 ? 'osoby' : 'osób'}
              </span>
              <span className="live-badge" title="Zmiany w Twoim domu są synchronizowane na żywo">
                <span className="live-dot" aria-hidden="true" />
                Live
              </span>
            </div>
          </div>
        </div>
      </div>

      {user.role === 'admin' && home.inviteCode && (
        <div className="invite-bar">
          <div className="invite-bar-code">
            <KeyRound size={15} aria-hidden="true" />
            <span>Kod zaproszenia do domu:</span>
            <code>{home.inviteCode}</code>
          </div>
          <CopyCodeButton code={home.inviteCode} label="Kopiuj kod" />
        </div>
      )}

      <div className="header-user-bar">
        <div className="user-chip">
          <MemberAvatar avatarKey={user.avatarKey} size={28} />
          <span>
            {user.role === 'admin'
              ? `Admin domu: ${user.displayName}`
              : `Domownik: ${user.displayName}`}
          </span>
        </div>

        <button type="button" className="btn btn-ghost btn-sm" onClick={onLogout}>
          <LogOut size={16} aria-hidden="true" />
          Wyloguj
        </button>
      </div>
    </header>
  );
};
