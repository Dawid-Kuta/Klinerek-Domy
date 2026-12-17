import React, { useCallback, useEffect, useState } from 'react';
import { BottomNav, type AppTab } from './components/BottomNav';
import { Header } from './components/Header';
import { LoginScreen } from './components/LoginScreen';
import { MyTasksView } from './components/MyTasksView';
import { RulesView } from './components/RulesView';
import { ScheduleView } from './components/ScheduleView';
import { SettingsView } from './components/SettingsView';
import { getBackendClient, type AppStatePayload } from './lib/backend';
import { getCycleLength, getCycleWeekNumber, msUntilNextWarsawMonday } from './shared/rotation';
import { DEFAULT_THEME_COLORS, type ThemeColors } from './shared/seedData';

const backend = getBackendClient();

function applyThemeVariables(colors: ThemeColors): void {
  const root = document.documentElement.style;
  root.setProperty('--brand-primary', colors.brandPrimary);
  root.setProperty('--secondary-accent', colors.secondaryAccent);
  root.setProperty('--tertiary-accent', colors.tertiaryAccent);
}

export const App: React.FC = () => {
  const [state, setState] = useState<AppStatePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<AppTab>('tasks');

  const refreshState = useCallback(async () => {
    try {
      const next = await backend.getCurrentState();
      setState(next);
      setLoadError(null);
      if (next && next.currentUser.role !== 'admin') {
        setActiveTab((prev) => (prev === 'settings' ? 'tasks' : prev));
      }
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Błąd połączenia z bazą danych.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshState();
  }, [refreshState]);

  useEffect(() => {
    applyThemeVariables(state?.settings.themeColors ?? DEFAULT_THEME_COLORS);
  }, [state?.settings.themeColors]);

  useEffect(() => {
    if (!state) return;
    const unsubscribe = backend.subscribe(() => {
      void refreshState();
    });
    return unsubscribe;
  }, [state?.currentUser.id, state?.home.id, refreshState]);

  useEffect(() => {
    if (!state) return;
    const ms = msUntilNextWarsawMonday();
    const timer = window.setTimeout(() => {
      void refreshState();
    }, Math.min(ms + 500, 2147483000));
    return () => window.clearTimeout(timer);
  }, [state?.currentWeekStart, refreshState]);

  if (loading) {
    return (
      <main className="login-page" style={{ textAlign: 'center' }}>
        <div className="card">
          <h1 style={{ fontSize: '1.25rem', marginBottom: '0.4rem' }}>
            Klinerek – Grafik Twojego Domu
          </h1>
          <p className="small-note">Wczytywanie stanu z bazy danych...</p>
        </div>
      </main>
    );
  }

  if (!state) {
    return (
      <>
        {loadError && (
          <div style={{ maxWidth: '480px', margin: '1rem auto 0', paddingInline: '1rem' }}>
            <div className="alert-error" role="alert">
              {loadError}
            </div>
          </div>
        )}
        <LoginScreen
          backendMode={backend.modeName}
          onLogin={async (username, password) => {
            const next = await backend.login(username, password);
            setState(next);
            setActiveTab('tasks');
          }}
          onCreateHome={async (payload) => {
            const next = await backend.createHome(payload);
            setState(next);
            setActiveTab('tasks');
          }}
          onJoinHome={async (payload) => {
            const next = await backend.joinHome(payload);
            setState(next);
            setActiveTab('tasks');
          }}
        />
      </>
    );
  }

  const isAdmin = state.currentUser.role === 'admin';
  const safeTab: AppTab = !isAdmin && activeTab === 'settings' ? 'tasks' : activeTab;
  const participantCount = state.settings.rotationOrder.length;
  const cycleLength = getCycleLength(participantCount);
  const cycleWeek = getCycleWeekNumber(
    state.currentWeekStart,
    state.settings.anchorWeekStart,
    participantCount,
  );

  return (
    <div className="app-shell">
      <Header
        home={state.home}
        user={state.currentUser}
        memberCount={state.members.length}
        currentWeekStart={state.currentWeekStart}
        cycleWeek={cycleWeek}
        cycleLength={cycleLength}
        onLogout={async () => {
          await backend.logout();
          setState(null);
          setActiveTab('tasks');
        }}
      />

      <main>
        {safeTab === 'tasks' && (
          <MyTasksView
            state={state}
            onToggleTask={async (taskId, checked) => {
              setState(await backend.toggleTask(taskId, checked));
            }}
            onSetAllTasksChecked={async (zoneId, checked) => {
              setState(await backend.setAllZoneTasksChecked(zoneId, checked));
            }}
            onSignZone={async (zoneId, signed) => {
              setState(await backend.signZone(zoneId, signed));
            }}
            onCreateZoneTask={async (zoneId, title) => {
              setState(await backend.createZoneTask(zoneId, title));
            }}
            onUpdateZoneTask={async (taskId, title) => {
              setState(await backend.updateZoneTask(taskId, title));
            }}
            onDeleteZoneTask={async (taskId) => {
              setState(await backend.deleteZoneTask(taskId));
            }}
            onCreateZone={async (payload) => {
              setState(await backend.createZone(payload));
            }}
            onCreatePersonalTask={async (payload) => {
              setState(await backend.createPersonalTask(payload));
            }}
            onTogglePersonalTask={async (taskId, checked) => {
              setState(await backend.togglePersonalTask(taskId, checked));
            }}
            onUpdatePersonalTask={async (taskId, title) => {
              setState(await backend.updatePersonalTask(taskId, title));
            }}
            onDeletePersonalTask={async (taskId) => {
              setState(await backend.deletePersonalTask(taskId));
            }}
            onOpenRules={() => setActiveTab('rules')}
            onOpenSettings={() => setActiveTab('settings')}
          />
        )}

        {safeTab === 'schedule' && <ScheduleView state={state} />}

        {safeTab === 'rules' && (
          <RulesView
            state={state}
            onCreateRule={async (payload) => {
              setState(await backend.createHomeRule(payload));
            }}
            onDeleteRule={async (ruleId) => {
              setState(await backend.deleteHomeRule(ruleId));
            }}
          />
        )}

        {safeTab === 'settings' && isAdmin && (
          <SettingsView
            state={state}
            onUpdateHomeInfo={async (payload) => {
              setState(await backend.updateHomeInfo(payload));
            }}
            onCreateZone={async (payload) => {
              setState(await backend.createZone(payload));
            }}
            onUpdateZone={async (zoneId, payload) => {
              setState(await backend.updateZone(zoneId, payload));
            }}
            onDeleteZone={async (zoneId) => {
              setState(await backend.deleteZone(zoneId));
            }}
            onSaveRotation={async (anchorWeekStart, rotationOrder) => {
              setState(await backend.updateRotationSettings(anchorWeekStart, rotationOrder));
            }}
            onSaveTheme={async (themeColors) => {
              setState(await backend.updateThemeColors(themeColors));
            }}
            onAdminCreateMember={async (payload) => {
              setState(await backend.adminCreateMember(payload));
            }}
            onAdminUpdateMember={async (targetUserId, payload) => {
              setState(await backend.adminUpdateMember(targetUserId, payload));
            }}
            onAdminDeleteMember={async (targetUserId) => {
              setState(await backend.adminDeleteMember(targetUserId));
            }}
          />
        )}
      </main>

      <BottomNav activeTab={safeTab} isAdmin={isAdmin} onSelectTab={setActiveTab} />
    </div>
  );
};

export default App;
