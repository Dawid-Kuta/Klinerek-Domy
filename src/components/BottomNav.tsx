import React from 'react';
import { CalendarDays, CheckSquare, HeartHandshake, Settings } from 'lucide-react';

export type AppTab = 'tasks' | 'schedule' | 'rules' | 'settings';

interface BottomNavProps {
  activeTab: AppTab;
  isAdmin: boolean;
  onSelectTab: (tab: AppTab) => void;
}

export const BottomNav: React.FC<BottomNavProps> = ({ activeTab, isAdmin, onSelectTab }) => {
  const navItems: ReadonlyArray<{
    id: AppTab;
    label: string;
    Icon: React.ComponentType<{ size?: number; 'aria-hidden'?: boolean }>;
  }> = isAdmin
    ? [
        { id: 'tasks', label: 'Zadania', Icon: CheckSquare },
        { id: 'schedule', label: 'Grafik', Icon: CalendarDays },
        { id: 'rules', label: 'Zasady', Icon: HeartHandshake },
        { id: 'settings', label: 'Ustawienia', Icon: Settings },
      ]
    : [
        { id: 'tasks', label: 'Zadania', Icon: CheckSquare },
        { id: 'schedule', label: 'Grafik', Icon: CalendarDays },
        { id: 'rules', label: 'Zasady', Icon: HeartHandshake },
      ];

  return (
    <nav className="bottom-nav" aria-label="Nawigacja główna">
      <ul className={`bottom-nav-list ${isAdmin ? '' : 'is-three-cols'}`}>
        {navItems.map(({ id, label, Icon }) => {
          const isCurrent = activeTab === id;
          return (
            <li key={id}>
              <button
                type="button"
                className="bottom-nav-btn"
                aria-current={isCurrent ? 'page' : undefined}
                onClick={() => onSelectTab(id)}
              >
                <Icon size={20} aria-hidden={true} />
                <span>{label}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
};
