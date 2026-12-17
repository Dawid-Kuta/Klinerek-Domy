import React, { useState } from 'react';
import confetti from 'canvas-confetti';
import {
  CheckCheck,
  CheckCircle2,
  ClipboardList,
  Eye,
  Lock,
  PartyPopper,
  Pencil,
  Plus,
  RotateCcw,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserCheck,
} from 'lucide-react';
import type {
  AppStatePayload,
  MemberProfile,
  PersonalTaskItem,
  ZoneItem,
  ZoneTaskItem,
} from '../lib/backend';
import { formatTimestampPl, getAssignedZonesForUser, type ZoneId } from '../shared/rotation';
import { EMPTY_ZONE_TEMPLATES, type ZoneIconKey } from '../shared/seedData';
import { MemberAvatar } from './MascotArt';
import { TaskEditorDialog } from './TaskEditorDialog';
import { ZoneIcon } from './ZoneIcon';

interface MyTasksViewProps {
  state: AppStatePayload;
  onToggleTask: (taskId: string, checked: boolean) => Promise<void>;
  onSetAllTasksChecked: (zoneId: ZoneId, checked: boolean) => Promise<void>;
  onSignZone: (zoneId: ZoneId, signed: boolean) => Promise<void>;
  onCreateZoneTask: (zoneId: ZoneId, title: string) => Promise<void>;
  onUpdateZoneTask: (taskId: string, title: string) => Promise<void>;
  onDeleteZoneTask: (taskId: string) => Promise<void>;
  onCreateZone: (payload: {
    name: string;
    subtitle?: string;
    iconKey?: ZoneIconKey;
    accentColor?: string;
  }) => Promise<void>;
  onCreatePersonalTask: (payload: { title: string; assignedUserId?: string }) => Promise<void>;
  onTogglePersonalTask: (taskId: string, checked: boolean) => Promise<void>;
  onUpdatePersonalTask: (taskId: string, title: string) => Promise<void>;
  onDeletePersonalTask: (taskId: string) => Promise<void>;
  onOpenRules: () => void;
  onOpenSettings: () => void;
}

type DialogConfig =
  | { open: false }
  | { open: true; kind: 'zone-create'; zone: ZoneItem }
  | { open: true; kind: 'zone-edit'; zone: ZoneItem; task: ZoneTaskItem }
  | { open: true; kind: 'personal-create'; forAnyMember: boolean }
  | { open: true; kind: 'personal-edit'; task: PersonalTaskItem };

export const MyTasksView: React.FC<MyTasksViewProps> = ({
  state,
  onToggleTask,
  onSetAllTasksChecked,
  onSignZone,
  onCreateZoneTask,
  onUpdateZoneTask,
  onDeleteZoneTask,
  onCreateZone,
  onCreatePersonalTask,
  onTogglePersonalTask,
  onUpdatePersonalTask,
  onDeletePersonalTask,
  onOpenRules,
  onOpenSettings,
}) => {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [justSignedZone, setJustSignedZone] = useState<ZoneId | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<DialogConfig>({ open: false });

  const isAdmin = state.currentUser.role === 'admin';
  const zoneIds = state.zones.map((z) => z.id);
  const myAssignedZoneIds = getAssignedZonesForUser(
    state.currentUser.id,
    state.currentWeekStart,
    state.settings.anchorWeekStart,
    state.settings.rotationOrder,
    zoneIds,
  );
  const myAssignedSet = new Set(myAssignedZoneIds);

  const myZones = state.zones.filter((z) => myAssignedSet.has(z.id));
  const otherZones = state.zones.filter((z) => !myAssignedSet.has(z.id));

  const currentSchedule = state.scheduleWeeks[0];
  const checkedSet = new Set(state.currentChecks.map((c) => c.taskId));
  const signatureByZone = new Map(state.currentSignatures.map((s) => [s.zoneId, s]));
  const memberById = new Map<string, MemberProfile>(state.members.map((m) => [m.id, m]));

  const myPersonalTasks = state.personalTasks.filter(
    (t) => t.assignedUserId === state.currentUser.id,
  );
  const othersPersonalTasks = state.personalTasks.filter(
    (t) => t.assignedUserId !== state.currentUser.id,
  );

  const fireCelebration = () => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    void confetti({
      particleCount: 75,
      spread: 68,
      origin: { y: 0.72 },
      colors: ['#e06d53', '#2e86a6', '#7255b3', '#fbbf24', '#34d399'],
    });
  };

  const runAction = async (key: string, fn: () => Promise<void>) => {
    setActionError(null);
    setBusyId(key);
    try {
      await fn();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Nie udało się wykonać operacji.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {actionError && (
        <div className="alert-error" role="alert">
          {actionError}
        </div>
      )}

      {/* Pusta konfiguracja stref nowego domu */}
      {state.zones.length === 0 && (
        <section className="card" aria-labelledby="empty-zones-heading">
          <div className="zone-header" style={{ marginBottom: '0.65rem' }}>
            <div>
              <span className="zone-eyebrow">Nowy dom</span>
              <h2 id="empty-zones-heading" className="zone-heading">
                Brak utworzonych stref sprzątania
              </h2>
              <p className="zone-sub">
                {isAdmin
                  ? 'Dodaj pierwszą pustą strefę jednym kliknięciem lub skonfiguruj własne strefy w Ustawieniach, a następnie dodajcie do nich zadania.'
                  : 'Administrator domu nie dodał jeszcze stref rotacyjnych. Możesz już teraz dodawać własne zadania poniżej!'}
              </p>
            </div>
          </div>

          {isAdmin && (
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.65rem' }}>
              {EMPTY_ZONE_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.name}
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={busyId === `tpl-${tpl.name}`}
                  onClick={() =>
                    void runAction(`tpl-${tpl.name}`, () =>
                      onCreateZone({
                        name: tpl.name,
                        subtitle: tpl.subtitle,
                        iconKey: tpl.iconKey,
                        accentColor: tpl.accentColor,
                      }),
                    )
                  }
                >
                  <Plus size={15} aria-hidden="true" />
                  Dodaj pustą strefę: {tpl.name}
                </button>
              ))}
              <button type="button" className="btn btn-primary btn-sm" onClick={onOpenSettings}>
                <Settings size={15} aria-hidden="true" />
                Własna strefa w Ustawieniach
              </button>
            </div>
          )}
        </section>
      )}

      {/* Informacja gdy użytkownik bierze udział w rotacji, ale w tym tygodniu ma wolne (gdy osób > stref) */}
      {state.zones.length > 0 &&
        state.currentUser.participatesInRotation &&
        myZones.length === 0 && (
          <section className="card">
            <span className="zone-eyebrow" style={{ color: 'var(--success-text)' }}>
              Wolny dyżur w tym tygodniu
            </span>
            <h2 className="zone-heading">Brak przypisanej strefy na bieżący tydzień</h2>
            <p className="zone-sub">
              W domu jest więcej osób w rotacji niż stref sprzątania, więc w tym tygodniu masz wolne od dyżuru strefowego. Nadal możesz dodawać i odhaczać swoje zadania indywidualne poniżej.
            </p>
          </section>
        )}

      {/* Strefy przypisane zalogowanemu użytkownikowi w bieżącym tygodniu */}
      {myZones.map((zone) => {
        const zoneTasks = state.tasks.filter((t) => t.zoneId === zone.id);
        const completedCount = zoneTasks.filter((t) => checkedSet.has(t.id)).length;
        const totalCount = zoneTasks.length;
        const allDone = totalCount > 0 && completedCount === totalCount;
        const signature = signatureByZone.get(zone.id);
        const bulkBusy = busyId === `bulk-${zone.id}`;
        const signBusy = busyId === `sign-${zone.id}`;

        return (
          <section
            key={zone.id}
            className="card card-dynamic-zone"
            style={{ '--zone-accent': zone.accentColor } as React.CSSProperties}
            aria-labelledby={`my-zone-heading-${zone.id}`}
          >
            <div className="zone-header">
              <div className="zone-title-wrap">
                <div className="zone-icon-box">
                  <ZoneIcon iconKey={zone.iconKey} size={24} />
                </div>
                <div>
                  <span className="zone-eyebrow">Twoja strefa na bieżący tydzień</span>
                  <h2 id={`my-zone-heading-${zone.id}`} className="zone-heading">
                    {zone.name}
                  </h2>
                  {zone.subtitle && <p className="zone-sub">{zone.subtitle}</p>}
                </div>
              </div>

              <div className="zone-header-actions">
                {totalCount > 0 && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={bulkBusy}
                    onClick={() =>
                      void runAction(`bulk-${zone.id}`, async () => {
                        await onSetAllTasksChecked(zone.id, !allDone);
                        if (allDone) setJustSignedZone(null);
                      })
                    }
                  >
                    {allDone ? (
                      <>
                        <RotateCcw size={16} aria-hidden="true" />
                        {bulkBusy ? 'Zapisywanie...' : 'Odznacz wszystko'}
                      </>
                    ) : (
                      <>
                        <CheckCheck size={16} aria-hidden="true" />
                        {bulkBusy ? 'Zapisywanie...' : 'Zaznacz wszystko'}
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => setDialog({ open: true, kind: 'zone-create', zone })}
                >
                  <Plus size={16} aria-hidden="true" />
                  Dodaj zadanie
                </button>
              </div>
            </div>

            <div className="progress-row">
              <div className="progress-meta">
                <span>
                  Postęp strefy:{' '}
                  <strong>
                    {completedCount}/{totalCount}
                  </strong>
                </span>
                <span>{totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0}%</span>
              </div>
              <progress
                className="zone-progress"
                value={completedCount}
                max={Math.max(1, totalCount)}
                aria-label={`Postęp strefy ${zone.name}: ${completedCount} z ${totalCount} zadań`}
              />
            </div>

            {zoneTasks.length === 0 ? (
              <p className="small-note" style={{ paddingBlock: '0.35rem' }}>
                Ta strefa nie ma jeszcze żadnych zadań. Kliknij <strong>Dodaj zadanie</strong>, aby utworzyć pierwszą pozycję na liście.
              </p>
            ) : (
              <ul className="task-list">
                {zoneTasks.map((task) => {
                  const isChecked = checkedSet.has(task.id);
                  const isBusy = busyId === task.id;
                  return (
                    <li key={task.id} className={`task-item ${isChecked ? 'is-done' : ''}`}>
                      <label className="task-check-label">
                        <input
                          type="checkbox"
                          className="checkbox-custom"
                          checked={isChecked}
                          disabled={isBusy}
                          onChange={(e) =>
                            void runAction(task.id, async () => {
                              await onToggleTask(task.id, e.target.checked);
                              if (!e.target.checked) setJustSignedZone(null);
                            })
                          }
                        />
                        <span className="task-title">{task.title}</span>
                      </label>

                      <div className="task-actions">
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={`Edytuj zadanie: ${task.title}`}
                          onClick={() =>
                            setDialog({ open: true, kind: 'zone-edit', zone, task })
                          }
                        >
                          <Pencil size={16} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="icon-btn danger"
                          aria-label={`Usuń zadanie: ${task.title}`}
                          disabled={isBusy}
                          onClick={() =>
                            void runAction(task.id, () => onDeleteZoneTask(task.id))
                          }
                        >
                          <Trash2 size={16} aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            {totalCount > 0 && (
              <div className="zone-footer-actions">
                {signature ? (
                  <>
                    <div className="signature-banner">
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                        <CheckCircle2 size={22} aria-hidden="true" />
                        <div>
                          <div style={{ fontWeight: 800 }}>
                            Status: Posprzątane (Podpis: {state.currentUser.displayName})
                          </div>
                          <div style={{ fontSize: '0.82rem' }}>
                            Podpisano: {formatTimestampPl(signature.signedAt)}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={signBusy}
                        onClick={() =>
                          void runAction(`sign-${zone.id}`, async () => {
                            await onSignZone(zone.id, false);
                            setJustSignedZone(null);
                          })
                        }
                      >
                        <RotateCcw size={15} aria-hidden="true" />
                        Cofnij podpis
                      </button>
                    </div>

                    {(justSignedZone === zone.id || allDone) && (
                      <div className="congrats-card" role="status" aria-live="polite">
                        <PartyPopper
                          size={24}
                          style={{ color: '#b45309', flexShrink: 0 }}
                          aria-hidden="true"
                        />
                        <div>
                          <strong>
                            Świetna robota, {state.currentUser.displayName}! Strefa {zone.name} gotowa na 100%!
                          </strong>
                          <p className="small-note" style={{ color: '#473c2d' }}>
                            Twój podpis jest już widoczny na żywo dla całego domu.
                          </p>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <button
                    type="button"
                    className="btn btn-zone"
                    disabled={!allDone || signBusy}
                    onClick={() =>
                      void runAction(`sign-${zone.id}`, async () => {
                        await onSignZone(zone.id, true);
                        setJustSignedZone(zone.id);
                        fireCelebration();
                      })
                    }
                  >
                    <Sparkles size={19} aria-hidden="true" />
                    {signBusy
                      ? 'Zapisywanie podpisu...'
                      : allDone
                        ? 'Oznacz strefę jako posprzątaną / Podpisz tydzień'
                        : `Odhacz jeszcze ${totalCount - completedCount} zad., aby podpisać tydzień`}
                  </button>
                )}
              </div>
            )}
          </section>
        );
      })}

      {/* Zadania indywidualne (dodawane samemu sobie oraz przez administratora domu) */}
      <section className="card" aria-labelledby="personal-tasks-heading">
        <div className="zone-header" style={{ marginBottom: '0.75rem' }}>
          <div className="zone-title-wrap">
            <div className="zone-icon-box" style={{ background: 'var(--brand-primary)' }}>
              <ClipboardList size={22} aria-hidden="true" />
            </div>
            <div>
              <span className="zone-eyebrow">Zadania własne i od admina domu</span>
              <h2 id="personal-tasks-heading" className="zone-heading">
                Twoje zadania indywidualne
              </h2>
              <p className="zone-sub">
                Zadania dodane przez Ciebie lub przypisane Ci przez administratora domu.
              </p>
            </div>
          </div>

          <div className="zone-header-actions">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() =>
                setDialog({ open: true, kind: 'personal-create', forAnyMember: false })
              }
            >
              <Plus size={15} aria-hidden="true" />
              Dodaj sobie zadanie
            </button>
            {isAdmin && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() =>
                  setDialog({ open: true, kind: 'personal-create', forAnyMember: true })
                }
              >
                <UserCheck size={15} aria-hidden="true" />
                Przypisz domownikowi
              </button>
            )}
          </div>
        </div>

        {myPersonalTasks.length === 0 ? (
          <p className="small-note">
            Nie masz teraz żadnych dodatkowych zadań indywidualnych.
          </p>
        ) : (
          <ul className="task-list">
            {myPersonalTasks.map((pt) => {
              const author =
                pt.createdByUserId && pt.createdByUserId !== state.currentUser.id
                  ? memberById.get(pt.createdByUserId)
                  : undefined;
              const isBusy = busyId === `pt-${pt.id}`;
              return (
                <li key={pt.id} className={`task-item ${pt.isChecked ? 'is-done' : ''}`}>
                  <label className="task-check-label">
                    <input
                      type="checkbox"
                      className="checkbox-custom"
                      checked={pt.isChecked}
                      disabled={isBusy}
                      onChange={(e) =>
                        void runAction(`pt-${pt.id}`, () =>
                          onTogglePersonalTask(pt.id, e.target.checked),
                        )
                      }
                    />
                    <span style={{ display: 'flex', flexDirection: 'column', gap: '0.1rem' }}>
                      <span className="task-title">{pt.title}</span>
                      {author && (
                        <span className="small-note" style={{ fontSize: '0.76rem' }}>
                          Przypisał(a): <strong>{author.displayName}</strong>
                        </span>
                      )}
                    </span>
                  </label>

                  <div className="task-actions">
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Edytuj zadanie: ${pt.title}`}
                      onClick={() => setDialog({ open: true, kind: 'personal-edit', task: pt })}
                    >
                      <Pencil size={16} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="icon-btn danger"
                      aria-label={`Usuń zadanie: ${pt.title}`}
                      disabled={isBusy}
                      onClick={() =>
                        void runAction(`pt-${pt.id}`, () => onDeletePersonalTask(pt.id))
                      }
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {/* Widok admina: zadania indywidualne pozostałych domowników */}
        {isAdmin && othersPersonalTasks.length > 0 && (
          <div style={{ marginTop: '1rem', paddingTop: '0.85rem', borderTop: '1px dashed var(--border-soft)' }}>
            <h3 style={{ fontSize: '0.96rem', marginBottom: '0.55rem' }}>
              Zadania indywidualne pozostałych domowników
            </h3>
            <ul className="task-list">
              {othersPersonalTasks.map((pt) => {
                const owner = memberById.get(pt.assignedUserId);
                const isBusy = busyId === `pt-${pt.id}`;
                return (
                  <li key={pt.id} className={`task-item ${pt.isChecked ? 'is-done' : ''}`}>
                    <label className="task-check-label">
                      <input
                        type="checkbox"
                        className="checkbox-custom"
                        checked={pt.isChecked}
                        disabled={isBusy}
                        onChange={(e) =>
                          void runAction(`pt-${pt.id}`, () =>
                            onTogglePersonalTask(pt.id, e.target.checked),
                          )
                        }
                      />
                      <span style={{ display: 'flex', flexDirection: 'column', gap: '0.15rem' }}>
                        <span className="task-title">{pt.title}</span>
                        <span className="small-note" style={{ fontSize: '0.76rem' }}>
                          Domownik: <strong>{owner?.displayName ?? '—'}</strong>
                        </span>
                      </span>
                    </label>

                    <div className="task-actions">
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`Edytuj zadanie osoby ${owner?.displayName ?? ''}: ${pt.title}`}
                        onClick={() => setDialog({ open: true, kind: 'personal-edit', task: pt })}
                      >
                        <Pencil size={16} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="icon-btn danger"
                        aria-label={`Usuń zadanie osoby ${owner?.displayName ?? ''}: ${pt.title}`}
                        disabled={isBusy}
                        onClick={() =>
                          void runAction(`pt-${pt.id}`, () => onDeletePersonalTask(pt.id))
                        }
                      >
                        <Trash2 size={16} aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </section>

      {/* Pozostałe strefy w domu (podgląd dla domowników, pełne zarządzanie listą zadań dla admina domu!) */}
      {otherZones.length > 0 && (
        <>
          <div className="section-heading-row">
            <h2 style={{ fontSize: '1.1rem' }}>
              {myZones.length === 0
                ? 'Wszystkie strefy w domu (bieżący tydzień)'
                : 'Pozostałe strefy w domu (na żywo)'}
            </h2>
            {isAdmin ? (
              <span className="done-badge" style={{ background: 'var(--brand-pastel)', color: 'var(--brand-primary-dark)', borderColor: 'var(--brand-primary)' }}>
                <ShieldCheck size={13} aria-hidden="true" />
                Admin: możesz dodawać i edytować zadania
              </span>
            ) : (
              <span className="readonly-badge">
                <Lock size={13} aria-hidden="true" />
                Tylko odczyt
              </span>
            )}
          </div>

          <div className="readonly-grid">
            {otherZones.map((zone) => {
              const ownerId = currentSchedule?.assignments[zone.id];
              const owner = ownerId ? memberById.get(ownerId) : undefined;
              const zoneTasks = state.tasks.filter((t) => t.zoneId === zone.id);
              const doneCount = zoneTasks.filter((t) => checkedSet.has(t.id)).length;
              const totalCount = zoneTasks.length;
              const signature = signatureByZone.get(zone.id);

              return (
                <article
                  key={zone.id}
                  className="card card-dynamic-zone"
                  style={{ '--zone-accent': zone.accentColor } as React.CSSProperties}
                  aria-label={`${zone.name} – ${owner?.displayName ?? 'Brak przypisanej osoby'}`}
                >
                  <div className="zone-header">
                    <div className="zone-title-wrap">
                      <div className="zone-icon-box" style={{ inlineSize: '40px', blockSize: '40px' }}>
                        <ZoneIcon iconKey={zone.iconKey} size={20} />
                      </div>
                      <div>
                        <span className="zone-eyebrow">{zone.name}</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginTop: '0.15rem' }}>
                          {owner && <MemberAvatar avatarKey={owner.avatarKey} size={24} />}
                          <strong style={{ fontSize: '1rem' }}>
                            {owner ? owner.displayName : 'Brak osoby w rotacji'}
                          </strong>
                        </div>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                      {signature ? (
                        <span className="done-badge">
                          <CheckCircle2 size={14} aria-hidden="true" />
                          Zrobione
                        </span>
                      ) : (
                        <span className="readonly-badge">
                          <Eye size={13} aria-hidden="true" />
                          Podgląd
                        </span>
                      )}
                      {isAdmin && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setDialog({ open: true, kind: 'zone-create', zone })}
                        >
                          <Plus size={14} aria-hidden="true" />
                          Zadanie
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="progress-row">
                    <div className="progress-meta">
                      <span>
                        Wykonano:{' '}
                        <strong>
                          {doneCount}/{totalCount}
                        </strong>
                      </span>
                      <span>{totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0}%</span>
                    </div>
                    <progress
                      className="zone-progress"
                      value={doneCount}
                      max={Math.max(1, totalCount)}
                      aria-label={`Postęp w strefie ${zone.name}: ${doneCount} z ${totalCount}`}
                    />
                  </div>

                  {signature && (
                    <p
                      className="small-note"
                      style={{ color: 'var(--success-text)', fontWeight: 700, marginBottom: '0.5rem' }}
                    >
                      Podpisano: {formatTimestampPl(signature.signedAt)}
                    </p>
                  )}

                  {zoneTasks.length === 0 ? (
                    <p className="small-note">Brak zdefiniowanych zadań w tej strefie.</p>
                  ) : (
                    <ul className="task-list">
                      {zoneTasks.map((task) => {
                        const isChecked = checkedSet.has(task.id);
                        const isBusy = busyId === task.id;
                        return (
                          <li key={task.id} className={`task-item ${isChecked ? 'is-done' : ''}`}>
                            <label className="task-check-label is-readonly">
                              <input
                                type="checkbox"
                                className="checkbox-custom"
                                checked={isChecked}
                                disabled
                                aria-label={`${task.title} (strefa ${zone.name})`}
                              />
                              <span className="task-title" style={{ fontSize: '0.88rem' }}>
                                {task.title}
                              </span>
                            </label>

                            {isAdmin && (
                              <div className="task-actions">
                                <button
                                  type="button"
                                  className="icon-btn"
                                  aria-label={`Edytuj zadanie: ${task.title}`}
                                  onClick={() =>
                                    setDialog({ open: true, kind: 'zone-edit', zone, task })
                                  }
                                >
                                  <Pencil size={15} aria-hidden="true" />
                                </button>
                                <button
                                  type="button"
                                  className="icon-btn danger"
                                  aria-label={`Usuń zadanie: ${task.title}`}
                                  disabled={isBusy}
                                  onClick={() =>
                                    void runAction(task.id, () => onDeleteZoneTask(task.id))
                                  }
                                >
                                  <Trash2 size={15} aria-hidden="true" />
                                </button>
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </article>
              );
            })}
          </div>
        </>
      )}

      {/* Zasady wspólne domu */}
      <section className="card" aria-labelledby="home-shared-rules-heading">
        <div className="zone-header" style={{ marginBottom: '0.65rem' }}>
          <div>
            <span className="zone-eyebrow" style={{ color: 'var(--brand-primary)' }}>
              Ustalenia domowników
            </span>
            <h2 id="home-shared-rules-heading" style={{ fontSize: '1.1rem' }}>
              Zasady wspólne domu ({state.rules.length})
            </h2>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onOpenRules}>
            {isAdmin ? 'Zarządzaj zasadami' : 'Zobacz zasady'}
          </button>
        </div>

        {state.rules.length === 0 ? (
          <p className="small-note">
            Brak wpisanych zasad wspólnych w tym domu.{' '}
            {isAdmin && 'Możesz je dodać w zakładce Zasady.'}
          </p>
        ) : (
          <ul className="rules-list" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
            {state.rules.slice(0, 3).map((rule) => (
              <li key={rule.id} className="rule-card">
                <strong>{rule.title}</strong>
                <div className="rule-meta">
                  <span>
                    <strong>Kto:</strong> {rule.who}
                  </span>
                  {rule.note && <span>{rule.note}</span>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <TaskEditorDialog
        open={dialog.open}
        mode={
          dialog.open && (dialog.kind === 'zone-edit' || dialog.kind === 'personal-edit')
            ? 'edit'
            : 'create'
        }
        initialTitle={
          dialog.open && (dialog.kind === 'zone-edit' || dialog.kind === 'personal-edit')
            ? dialog.task.title
            : ''
        }
        headingLabel={
          !dialog.open
            ? 'Zadanie'
            : dialog.kind === 'zone-create'
              ? `Dodaj zadanie (${dialog.zone.name})`
              : dialog.kind === 'zone-edit'
                ? `Edytuj zadanie (${dialog.zone.name})`
                : dialog.kind === 'personal-create'
                  ? dialog.forAnyMember
                    ? 'Przypisz zadanie domownikowi'
                    : 'Dodaj własne zadanie'
                  : 'Edytuj zadanie indywidualne'
        }
        assignableMembers={
          dialog.open && dialog.kind === 'personal-create' && dialog.forAnyMember
            ? state.members
            : undefined
        }
        initialAssignedUserId={state.currentUser.id}
        onClose={() => setDialog({ open: false })}
        onSubmit={async (newTitle, assignedUserId) => {
          if (!dialog.open) return;
          if (dialog.kind === 'zone-create') {
            await onCreateZoneTask(dialog.zone.id, newTitle);
          } else if (dialog.kind === 'zone-edit') {
            await onUpdateZoneTask(dialog.task.id, newTitle);
          } else if (dialog.kind === 'personal-create') {
            await onCreatePersonalTask({
              title: newTitle,
              assignedUserId: dialog.forAnyMember ? assignedUserId : state.currentUser.id,
            });
          } else if (dialog.kind === 'personal-edit') {
            await onUpdatePersonalTask(dialog.task.id, newTitle);
          }
        }}
      />
    </div>
  );
};
