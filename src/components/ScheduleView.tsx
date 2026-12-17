import React, { useState } from 'react';
import { CalendarRange, CheckCircle2, Clock, History } from 'lucide-react';
import type { AppStatePayload, MemberProfile } from '../lib/backend';
import { formatTimestampPl, formatWeekRangePl, type ZoneId } from '../shared/rotation';
import { MemberAvatar } from './MascotArt';

interface ScheduleViewProps {
  state: AppStatePayload;
}

export const ScheduleView: React.FC<ScheduleViewProps> = ({ state }) => {
  const [subTab, setSubTab] = useState<'rotacyjny' | 'historia'>('rotacyjny');
  const memberById = new Map<string, MemberProfile>(state.members.map((p) => [p.id, p]));
  const currentSignatureMap = new Map(state.currentSignatures.map((s) => [s.zoneId, s]));
  const zoneById = new Map(state.zones.map((z) => [z.id, z]));

  const renderPersonBadge = (userId: string | undefined) => {
    if (!userId) return <span className="small-note">—</span>;
    const profile = memberById.get(userId);
    if (!profile) return <span className="small-note">—</span>;
    const isMe = profile.id === state.currentUser.id;
    return (
      <span className={`person-pill ${isMe ? 'is-me' : ''}`}>
        <MemberAvatar avatarKey={profile.avatarKey} size={20} />
        <span>{profile.displayName}</span>
      </span>
    );
  };

  const renderZoneCell = (userId: string | undefined, zoneId: ZoneId, isCurrent: boolean) => {
    if (!isCurrent) {
      return renderPersonBadge(userId);
    }
    const sig = currentSignatureMap.get(zoneId);
    const total = state.tasks.filter((t) => t.zoneId === zoneId).length;
    const done = state.currentChecks.filter((c) => c.zoneId === zoneId).length;

    return (
      <div className="schedule-cell-stack">
        {renderPersonBadge(userId)}
        {sig ? (
          <span className="status-chip is-done">
            <CheckCircle2 size={13} aria-hidden="true" />
            Zrobione
          </span>
        ) : (
          <span className="status-chip is-pending">
            <Clock size={13} aria-hidden="true" />
            W toku ({done}/{total})
          </span>
        )}
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <nav className="subnav-bar" aria-label="Widoki harmonogramu">
        <button
          type="button"
          className="subnav-btn"
          aria-current={subTab === 'rotacyjny' ? 'page' : undefined}
          onClick={() => setSubTab('rotacyjny')}
        >
          <CalendarRange size={18} aria-hidden="true" />
          Grafik rotacyjny
        </button>
        <button
          type="button"
          className="subnav-btn"
          aria-current={subTab === 'historia' ? 'page' : undefined}
          onClick={() => setSubTab('historia')}
        >
          <History size={18} aria-hidden="true" />
          Historia ({state.historyWeeks.length})
        </button>
      </nav>

      {subTab === 'rotacyjny' ? (
        <section className="card" aria-labelledby="schedule-table-caption">
          <div style={{ marginBottom: '0.75rem' }}>
            <span className="zone-eyebrow" style={{ color: 'var(--brand-primary)' }}>
              Automatyczna zmiana w każdy poniedziałek o 00:00
            </span>
            <p className="small-note" style={{ marginTop: '0.2rem' }}>
              Bieżący tydzień oraz 3 kolejne tygodnie rotacji w domu <strong>{state.home.name}</strong>.
            </p>
          </div>

          {state.zones.length === 0 || state.settings.rotationOrder.length === 0 ? (
            <div className="alert-info">
              {state.zones.length === 0
                ? 'Brak zdefiniowanych stref sprzątania w tym domu. Administrator może utworzyć strefy na ekranie Zadań lub w Ustawieniach.'
                : 'Żaden domownik nie jest obecnie włączony do rotacji sprzątania. Włącz udział w rotacji w Ustawieniach domu.'}
            </div>
          ) : (
            <div
              tabIndex={0}
              role="region"
              aria-labelledby="schedule-table-caption"
              className="table-wrapper"
            >
              <table className="schedule-table">
                <caption id="schedule-table-caption">
                  Grafik rotacyjny – {state.home.name}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">Tydzień / Okres</th>
                    {state.zones.map((zone) => (
                      <th key={zone.id} scope="col">
                        {zone.name}
                      </th>
                    ))}
                    <th scope="col">Podpisy stref</th>
                  </tr>
                </thead>
                <tbody>
                  {state.scheduleWeeks.map((week, idx) => {
                    const isCurrent = idx === 0;
                    const signedCount = isCurrent ? currentSignatureMap.size : 0;
                    const totalZones = state.zones.length;
                    return (
                      <tr key={week.weekStart} className={isCurrent ? 'is-current-week' : undefined}>
                        <th scope="row">
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                              Tydzień {week.cycleWeek} z {week.cycleLength}
                              {isCurrent && (
                                <span
                                  style={{
                                    fontSize: '0.7rem',
                                    background: 'var(--brand-primary)',
                                    color: '#fff',
                                    padding: '0.1rem 0.45rem',
                                    borderRadius: '999px',
                                  }}
                                >
                                  TERAZ
                                </span>
                              )}
                            </span>
                            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                              {formatWeekRangePl(week.weekStart)}
                            </span>
                          </div>
                        </th>

                        {state.zones.map((zone) => (
                          <td key={zone.id} data-label={zone.name}>
                            {renderZoneCell(week.assignments[zone.id], zone.id, isCurrent)}
                          </td>
                        ))}

                        <td data-label="Podpisy stref">
                          {isCurrent ? (
                            signedCount === totalZones && totalZones > 0 ? (
                              <span className="status-chip is-done">
                                <CheckCircle2 size={13} aria-hidden="true" />
                                Zrobione ({signedCount}/{totalZones})
                              </span>
                            ) : (
                              <span className="status-chip is-pending">
                                <Clock size={13} aria-hidden="true" />
                                Podpisano ({signedCount}/{totalZones})
                              </span>
                            )
                          ) : (
                            <span className="small-note">Zaplanowany</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : (
        <section aria-labelledby="history-heading" className="history-list">
          <div className="card">
            <h2 id="history-heading" style={{ fontSize: '1.15rem' }}>
              Historia poprzednich tygodni
            </h2>
            <p className="small-note" style={{ marginTop: '0.2rem' }}>
              Archiwum przypisań oraz podpisów wykonania z zakończonych tygodni w tym domu.
            </p>
          </div>

          {state.historyWeeks.length === 0 ? (
            <div className="card">
              <p className="small-note">Brak zakończonych tygodni w historii tego domu.</p>
            </div>
          ) : (
            state.historyWeeks.map((week) => {
              const weekZoneIds = Object.keys(week.assignments);
              return (
                <article key={week.weekStart} className="card">
                  <div className="zone-header">
                    <div>
                      <span className="zone-eyebrow" style={{ color: 'var(--brand-primary)' }}>
                        Tydzień {week.cycleWeek} cyklu
                      </span>
                      <h3 style={{ fontSize: '1.05rem' }}>{formatWeekRangePl(week.weekStart)}</h3>
                    </div>
                    <span className="week-pill">
                      {week.signatures.length}/{weekZoneIds.length} podpisane
                    </span>
                  </div>

                  <div className="history-zones-grid">
                    {weekZoneIds.map((zoneId) => {
                      const ownerId = week.assignments[zoneId];
                      const owner = ownerId ? memberById.get(ownerId) : undefined;
                      const sig = week.signatures.find((s) => s.zoneId === zoneId);
                      const done = week.checksCountByZone[zoneId] ?? 0;
                      const total = week.totalCountByZone[zoneId] ?? 0;
                      const zone = zoneById.get(zoneId);

                      return (
                        <div key={zoneId} className="history-zone-box">
                          <strong style={{ color: zone?.accentColor ?? 'var(--brand-primary)' }}>
                            {zone?.name ?? 'Usunięta strefa'}
                          </strong>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                            {owner && <MemberAvatar avatarKey={owner.avatarKey} size={20} />}
                            <span style={{ fontWeight: 700 }}>{owner?.displayName ?? '—'}</span>
                          </div>
                          <span className="small-note">
                            Zadania: {done}/{total}
                          </span>
                          {sig ? (
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.25rem',
                                color: 'var(--success-text)',
                                fontWeight: 700,
                                fontSize: '0.78rem',
                              }}
                            >
                              <CheckCircle2 size={14} aria-hidden="true" />
                              Zrobione ({formatTimestampPl(sig.signedAt)})
                            </span>
                          ) : (
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.25rem',
                                color: '#9a4b2a',
                                fontWeight: 700,
                                fontSize: '0.78rem',
                              }}
                            >
                              <Clock size={14} aria-hidden="true" />
                              Nie podpisano
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </article>
              );
            })
          )}
        </section>
      )}
    </div>
  );
};
