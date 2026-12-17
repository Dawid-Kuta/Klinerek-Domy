import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CalendarCheck2,
  Check,
  Home,
  LayoutGrid,
  Palette,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import type {
  AdminCreateMemberPayload,
  AdminUpdateMemberPayload,
  AppStatePayload,
  MemberProfile,
  ZoneItem,
} from '../lib/backend';
import { formatWeekRangePl, getWeekAssignments, normalizeToMonday, type ZoneId } from '../shared/rotation';
import {
  AVATAR_OPTIONS,
  DEFAULT_THEME_COLORS,
  EMPTY_ZONE_TEMPLATES,
  THEME_PRESETS,
  ZONE_ICON_OPTIONS,
  type AvatarKey,
  type ThemeColors,
  type UserRole,
  type ZoneIconKey,
} from '../shared/seedData';
import { CopyCodeButton } from './CopyCodeButton';
import { MemberAvatar } from './MascotArt';
import { ZoneIcon } from './ZoneIcon';

interface SettingsViewProps {
  state: AppStatePayload;
  onUpdateHomeInfo: (payload: { name: string; inviteCode: string }) => Promise<void>;
  onCreateZone: (payload: {
    name: string;
    subtitle?: string;
    iconKey?: ZoneIconKey;
    accentColor?: string;
  }) => Promise<void>;
  onUpdateZone: (
    zoneId: ZoneId,
    payload: {
      name: string;
      subtitle?: string;
      iconKey?: ZoneIconKey;
      accentColor?: string;
    },
  ) => Promise<void>;
  onDeleteZone: (zoneId: ZoneId) => Promise<void>;
  onSaveRotation: (anchorWeekStart: string, rotationOrder: string[]) => Promise<void>;
  onSaveTheme: (themeColors: ThemeColors) => Promise<void>;
  onAdminCreateMember: (payload: AdminCreateMemberPayload) => Promise<void>;
  onAdminUpdateMember: (targetUserId: string, payload: AdminUpdateMemberPayload) => Promise<void>;
  onAdminDeleteMember: (targetUserId: string) => Promise<void>;
}

interface UserDraft {
  username: string;
  displayName: string;
  newPassword: string;
  role: UserRole;
  participatesInRotation: boolean;
  avatarKey: AvatarKey;
}

interface ZoneDraft {
  name: string;
  subtitle: string;
  iconKey: ZoneIconKey;
  accentColor: string;
}

function randomClientInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'DOM-';
  for (let i = 0; i < 6; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  state,
  onUpdateHomeInfo,
  onCreateZone,
  onUpdateZone,
  onDeleteZone,
  onSaveRotation,
  onSaveTheme,
  onAdminCreateMember,
  onAdminUpdateMember,
  onAdminDeleteMember,
}) => {
  // 1. Dane domu i kod dostępu
  const [homeName, setHomeName] = useState(state.home.name);
  const [inviteCode, setInviteCode] = useState(state.home.inviteCode ?? '');
  const [homeSaving, setHomeSaving] = useState(false);
  const [homeMsg, setHomeMsg] = useState<string | null>(null);
  const [homeErr, setHomeErr] = useState<string | null>(null);

  // 2. Strefy sprzątania
  const [zoneDrafts, setZoneDrafts] = useState<Record<string, ZoneDraft>>({});
  const [newZoneName, setNewZoneName] = useState('');
  const [newZoneSub, setNewZoneSub] = useState('');
  const [newZoneIcon, setNewZoneIcon] = useState<ZoneIconKey>('utensils');
  const [newZoneColor, setNewZoneColor] = useState('#b84a39');
  const [zoneBusyId, setZoneBusyId] = useState<string | null>(null);
  const [zoneFeedback, setZoneFeedback] = useState<{ ok?: string; err?: string }>({});

  // 3. Domownicy
  const [userDrafts, setUserDrafts] = useState<Record<string, UserDraft>>({});
  const [savingUserId, setSavingUserId] = useState<string | null>(null);
  const [userFeedback, setUserFeedback] = useState<Record<string, { ok?: string; err?: string }>>({});

  // Ręczne dodawanie domownika przez admina
  const [newMemberName, setNewMemberName] = useState('');
  const [newMemberUsername, setNewMemberUsername] = useState('');
  const [newMemberPass, setNewMemberPass] = useState('');
  const [newMemberAvatar, setNewMemberAvatar] = useState<AvatarKey>('dog');
  const [newMemberRole, setNewMemberRole] = useState<UserRole>('member');
  const [newMemberInRot, setNewMemberInRot] = useState(true);
  const [addingMember, setAddingMember] = useState(false);
  const [addMemberMsg, setAddMemberMsg] = useState<string | null>(null);
  const [addMemberErr, setAddMemberErr] = useState<string | null>(null);

  // 4. Rotacja i data startowa
  const [anchorDate, setAnchorDate] = useState(state.settings.anchorWeekStart);
  const [order, setOrder] = useState<string[]>(state.settings.rotationOrder);
  const [rotationSaving, setRotationSaving] = useState(false);
  const [rotationMsg, setRotationMsg] = useState<string | null>(null);
  const [rotationErr, setRotationErr] = useState<string | null>(null);

  // 5. Kolory motywu
  const [colors, setColors] = useState<ThemeColors>(state.settings.themeColors);
  const [themeSaving, setThemeSaving] = useState(false);
  const [themeMsg, setThemeMsg] = useState<string | null>(null);
  const [themeErr, setThemeErr] = useState<string | null>(null);

  useEffect(() => {
    setHomeName(state.home.name);
    setInviteCode(state.home.inviteCode ?? '');
  }, [state.home.name, state.home.inviteCode]);

  useEffect(() => {
    setColors(state.settings.themeColors);
  }, [state.settings.themeColors]);

  useEffect(() => {
    setAnchorDate(state.settings.anchorWeekStart);
    setOrder(state.settings.rotationOrder);
  }, [state.settings.anchorWeekStart, state.settings.rotationOrder]);

  useEffect(() => {
    const next: Record<string, ZoneDraft> = {};
    for (const z of state.zones) {
      next[z.id] = {
        name: z.name,
        subtitle: z.subtitle,
        iconKey: z.iconKey,
        accentColor: z.accentColor,
      };
    }
    setZoneDrafts(next);
  }, [state.zones]);

  useEffect(() => {
    setUserDrafts((prev) => {
      const next: Record<string, UserDraft> = {};
      for (const u of state.members) {
        next[u.id] = {
          username: u.username,
          displayName: u.displayName,
          newPassword: prev[u.id]?.newPassword ?? '',
          role: u.role,
          participatesInRotation: u.participatesInRotation,
          avatarKey: u.avatarKey,
        };
      }
      return next;
    });
  }, [state.members]);

  const memberById = new Map<string, MemberProfile>(state.members.map((p) => [p.id, p]));

  const swapPositions = (idxA: number, idxB: number) => {
    const next = [...order];
    const temp = next[idxA];
    next[idxA] = next[idxB];
    next[idxB] = temp;
    setOrder(next);
  };

  const normalizedAnchor = (() => {
    try {
      return normalizeToMonday(anchorDate);
    } catch {
      return state.settings.anchorWeekStart;
    }
  })();

  const previewCurrentAssignments = getWeekAssignments(
    state.currentWeekStart,
    normalizedAnchor,
    order,
    state.zones.map((z) => z.id),
  );

  const handleSaveHomeInfo = async (e: React.FormEvent) => {
    e.preventDefault();
    setHomeSaving(true);
    setHomeMsg(null);
    setHomeErr(null);
    try {
      await onUpdateHomeInfo({ name: homeName, inviteCode });
      setHomeMsg('Zaktualizowano nazwę domu oraz kod / hasło zaproszenia.');
    } catch (err) {
      setHomeErr(err instanceof Error ? err.message : 'Nie udało się zapisać danych domu.');
    } finally {
      setHomeSaving(false);
    }
  };

  const handleAddZone = async (e: React.FormEvent) => {
    e.preventDefault();
    setZoneBusyId('new');
    setZoneFeedback({});
    try {
      await onCreateZone({
        name: newZoneName,
        subtitle: newZoneSub,
        iconKey: newZoneIcon,
        accentColor: newZoneColor,
      });
      setNewZoneName('');
      setNewZoneSub('');
      setZoneFeedback({ ok: 'Dodano nową strefę do domu.' });
    } catch (err) {
      setZoneFeedback({ err: err instanceof Error ? err.message : 'Nie udało się dodać strefy.' });
    } finally {
      setZoneBusyId(null);
    }
  };

  const handleSaveZone = async (e: React.FormEvent, zone: ZoneItem) => {
    e.preventDefault();
    const draft = zoneDrafts[zone.id];
    if (!draft) return;
    setZoneBusyId(zone.id);
    setZoneFeedback({});
    try {
      await onUpdateZone(zone.id, draft);
      setZoneFeedback({ ok: `Zapisano strefę "${draft.name}".` });
    } catch (err) {
      setZoneFeedback({ err: err instanceof Error ? err.message : 'Nie udało się zapisać strefy.' });
    } finally {
      setZoneBusyId(null);
    }
  };

  const handleRemoveZone = async (zone: ZoneItem) => {
    setZoneBusyId(zone.id);
    setZoneFeedback({});
    try {
      await onDeleteZone(zone.id);
      setZoneFeedback({ ok: `Usunięto strefę "${zone.name}".` });
    } catch (err) {
      setZoneFeedback({ err: err instanceof Error ? err.message : 'Nie udało się usunąć strefy.' });
    } finally {
      setZoneBusyId(null);
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddingMember(true);
    setAddMemberMsg(null);
    setAddMemberErr(null);
    try {
      await onAdminCreateMember({
        username: newMemberUsername,
        displayName: newMemberName,
        password: newMemberPass,
        avatarKey: newMemberAvatar,
        role: newMemberRole,
        participatesInRotation: newMemberInRot,
      });
      setNewMemberName('');
      setNewMemberUsername('');
      setNewMemberPass('');
      setAddMemberMsg('Utworzono nowe konto domownika w tym domu.');
    } catch (err) {
      setAddMemberErr(err instanceof Error ? err.message : 'Nie udało się dodać domownika.');
    } finally {
      setAddingMember(false);
    }
  };

  const handleSaveUser = async (e: React.FormEvent, userId: string) => {
    e.preventDefault();
    const draft = userDrafts[userId];
    if (!draft) return;

    setSavingUserId(userId);
    setUserFeedback((prev) => ({ ...prev, [userId]: {} }));
    try {
      await onAdminUpdateMember(userId, {
        username: draft.username,
        displayName: draft.displayName,
        newPassword: draft.newPassword || undefined,
        role: draft.role,
        participatesInRotation: draft.participatesInRotation,
        avatarKey: draft.avatarKey,
      });
      setUserDrafts((prev) => ({
        ...prev,
        [userId]: { ...draft, newPassword: '' },
      }));
      setUserFeedback((prev) => ({
        ...prev,
        [userId]: { ok: 'Zapisano zmiany konta.' },
      }));
    } catch (err) {
      setUserFeedback((prev) => ({
        ...prev,
        [userId]: { err: err instanceof Error ? err.message : 'Nie udało się zaktualizować konta.' },
      }));
    } finally {
      setSavingUserId(null);
    }
  };

  const handleDeleteUser = async (userId: string) => {
    setSavingUserId(userId);
    setUserFeedback((prev) => ({ ...prev, [userId]: {} }));
    try {
      await onAdminDeleteMember(userId);
    } catch (err) {
      setUserFeedback((prev) => ({
        ...prev,
        [userId]: { err: err instanceof Error ? err.message : 'Nie udało się usunąć konta.' },
      }));
    } finally {
      setSavingUserId(null);
    }
  };

  const handleSaveRotation = async (e: React.FormEvent) => {
    e.preventDefault();
    setRotationSaving(true);
    setRotationMsg(null);
    setRotationErr(null);
    try {
      await onSaveRotation(normalizedAnchor, order);
      setAnchorDate(normalizedAnchor);
      setRotationMsg('Zapisano kolejność rotacji i datę startową w bazie danych.');
    } catch (err) {
      setRotationErr(err instanceof Error ? err.message : 'Nie udało się zapisać ustawień rotacji.');
    } finally {
      setRotationSaving(false);
    }
  };

  const handleSaveTheme = async (targetColors: ThemeColors) => {
    setThemeSaving(true);
    setThemeMsg(null);
    setThemeErr(null);
    try {
      await onSaveTheme(targetColors);
      setColors(targetColors);
      setThemeMsg('Zapisano nowe kolory motywu dla całego domu.');
    } catch (err) {
      setThemeErr(err instanceof Error ? err.message : 'Nie udało się zapisać kolorów.');
    } finally {
      setThemeSaving(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <section className="card" style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
        <div className="zone-icon-box" style={{ background: '#334155' }}>
          <ShieldCheck size={22} aria-hidden="true" />
        </div>
        <div>
          <span className="zone-eyebrow" style={{ color: '#334155' }}>
            Administracja domem
          </span>
          <h2 style={{ fontSize: '1.15rem' }}>Ustawienia domu: {state.home.name}</h2>
          <p className="small-note">
            Zarządzaj kodem dostępu do domu, strefami sprzątania, kontami domowników oraz harmonogramem rotacji.
          </p>
        </div>
      </section>

      {/* Sekcja 1: Dom i kod dostępu */}
      <section className="card" aria-labelledby="home-access-heading">
        <div className="zone-header" style={{ marginBottom: '0.75rem' }}>
          <div className="zone-title-wrap">
            <div className="zone-icon-box" style={{ background: 'var(--brand-primary)' }}>
              <Home size={22} aria-hidden="true" />
            </div>
            <div>
              <span className="zone-eyebrow">Zapraszanie użytkowników</span>
              <h2 id="home-access-heading" className="zone-heading">
                Nazwa domu i kod / hasło dołączenia
              </h2>
            </div>
          </div>
          {state.home.inviteCode && (
            <CopyCodeButton code={state.home.inviteCode} label="Kopiuj obecny kod" />
          )}
        </div>

        <form className="form-stack" onSubmit={handleSaveHomeInfo}>
          <div className="admin-user-fields" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }}>
            <div className="field-group">
              <label className="field-label" htmlFor="settings-home-name">
                Nazwa domu
              </label>
              <input
                id="settings-home-name"
                name="home_name"
                type="text"
                className="input-control"
                required
                minLength={2}
                maxLength={60}
                value={homeName}
                onChange={(e) => setHomeName(e.target.value)}
              />
            </div>

            <div className="field-group">
              <label className="field-label" htmlFor="settings-invite-code">
                Kod / hasło zaproszenia (4–32 znaki, bez spacji)
              </label>
              <div style={{ display: 'flex', gap: '0.45rem' }}>
                <input
                  id="settings-invite-code"
                  name="invite_code"
                  type="text"
                  className="input-control"
                  spellCheck={false}
                  autoCapitalize="none"
                  autoCorrect="off"
                  required
                  minLength={4}
                  maxLength={32}
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  title="Wylosuj nowy kod"
                  onClick={() => setInviteCode(randomClientInviteCode())}
                >
                  <RefreshCw size={15} aria-hidden="true" />
                  Losuj
                </button>
              </div>
            </div>
          </div>

          <p className="small-note">
            Podaj ten kod osobom z Twojego mieszkania — wpiszą go na ekranie startowym w zakładce <strong>Dołącz kodem</strong> i od razu pojawią się na liście domowników.
          </p>

          {homeErr && (
            <div className="alert-error" role="alert">
              {homeErr}
            </div>
          )}
          {homeMsg && (
            <div className="signature-banner" role="status">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontWeight: 700 }}>
                <Check size={18} aria-hidden="true" /> {homeMsg}
              </span>
            </div>
          )}

          <div>
            <button type="submit" className="btn btn-primary btn-sm" disabled={homeSaving}>
              <Save size={16} aria-hidden="true" />
              {homeSaving ? 'Zapisywanie...' : 'Zapisz dane domu i kod'}
            </button>
          </div>
        </form>
      </section>

      {/* Sekcja 2: Dynamiczne strefy sprzątania */}
      <section className="card" aria-labelledby="zones-settings-heading">
        <div className="zone-header" style={{ marginBottom: '0.75rem' }}>
          <div className="zone-title-wrap">
            <div className="zone-icon-box" style={{ background: 'var(--secondary-accent, #1d647c)' }}>
              <LayoutGrid size={22} aria-hidden="true" />
            </div>
            <div>
              <span className="zone-eyebrow" style={{ color: 'var(--secondary-accent, #1d647c)' }}>
                Obszary w domu
              </span>
              <h2 id="zones-settings-heading" className="zone-heading">
                Strefy sprzątania ({state.zones.length})
              </h2>
            </div>
          </div>
        </div>

        <div className="form-stack">
          <div>
            <span className="field-label" style={{ display: 'block', marginBottom: '0.4rem' }}>
              Szybkie dodanie pustej strefy (bez zadań)
            </span>
            <div style={{ display: 'flex', gap: '0.45rem', flexWrap: 'wrap' }}>
              {EMPTY_ZONE_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.name}
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={zoneBusyId !== null}
                  onClick={async () => {
                    setZoneBusyId(`tpl-${tpl.name}`);
                    setZoneFeedback({});
                    try {
                      await onCreateZone(tpl);
                      setZoneFeedback({ ok: `Dodano pustą strefę "${tpl.name}".` });
                    } catch (err) {
                      setZoneFeedback({
                        err: err instanceof Error ? err.message : 'Nie udało się dodać strefy.',
                      });
                    } finally {
                      setZoneBusyId(null);
                    }
                  }}
                >
                  <Plus size={14} aria-hidden="true" />
                  {tpl.name}
                </button>
              ))}
            </div>
          </div>

          {state.zones.length > 0 && (
            <div className="admin-users-list">
              {state.zones.map((zone) => {
                const draft = zoneDrafts[zone.id] ?? {
                  name: zone.name,
                  subtitle: zone.subtitle,
                  iconKey: zone.iconKey,
                  accentColor: zone.accentColor,
                };
                const isBusy = zoneBusyId === zone.id;
                return (
                  <form
                    key={zone.id}
                    className="admin-user-card"
                    onSubmit={(e) => void handleSaveZone(e, zone)}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                        <div
                          className="zone-icon-box"
                          style={{ inlineSize: '36px', blockSize: '36px', background: draft.accentColor }}
                        >
                          <ZoneIcon iconKey={draft.iconKey} size={18} />
                        </div>
                        <strong>{zone.name}</strong>
                      </div>

                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        style={{ color: 'var(--danger-text)', borderColor: 'var(--danger-border)' }}
                        disabled={isBusy}
                        onClick={() => void handleRemoveZone(zone)}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                        Usuń strefę
                      </button>
                    </div>

                    <div className="admin-user-fields">
                      <div className="field-group">
                        <label className="field-label" htmlFor={`zname-${zone.id}`}>
                          Nazwa strefy
                        </label>
                        <input
                          id={`zname-${zone.id}`}
                          type="text"
                          className="input-control"
                          required
                          minLength={2}
                          maxLength={50}
                          value={draft.name}
                          onChange={(e) =>
                            setZoneDrafts((prev) => ({
                              ...prev,
                              [zone.id]: { ...draft, name: e.target.value },
                            }))
                          }
                        />
                      </div>

                      <div className="field-group">
                        <label className="field-label" htmlFor={`zsub-${zone.id}`}>
                          Krótki opis (opcjonalnie)
                        </label>
                        <input
                          id={`zsub-${zone.id}`}
                          type="text"
                          className="input-control"
                          maxLength={120}
                          value={draft.subtitle}
                          onChange={(e) =>
                            setZoneDrafts((prev) => ({
                              ...prev,
                              [zone.id]: { ...draft, subtitle: e.target.value },
                            }))
                          }
                        />
                      </div>

                      <div className="field-group">
                        <label className="field-label" htmlFor={`zicon-${zone.id}`}>
                          Ikona i kolor
                        </label>
                        <div style={{ display: 'flex', gap: '0.45rem' }}>
                          <select
                            id={`zicon-${zone.id}`}
                            className="input-control"
                            value={draft.iconKey}
                            onChange={(e) =>
                              setZoneDrafts((prev) => ({
                                ...prev,
                                [zone.id]: { ...draft, iconKey: e.target.value as ZoneIconKey },
                              }))
                            }
                          >
                            {ZONE_ICON_OPTIONS.map((opt) => (
                              <option key={opt.key} value={opt.key}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                          <input
                            type="color"
                            aria-label={`Kolor strefy ${zone.name}`}
                            value={draft.accentColor}
                            onChange={(e) =>
                              setZoneDrafts((prev) => ({
                                ...prev,
                                [zone.id]: { ...draft, accentColor: e.target.value },
                              }))
                            }
                            style={{ inlineSize: '46px', blockSize: '46px', padding: '2px', borderRadius: '10px', border: '1.5px solid var(--border-strong)', background: '#fff', cursor: 'pointer' }}
                          />
                        </div>
                      </div>
                    </div>

                    <div>
                      <button type="submit" className="btn btn-secondary btn-sm" disabled={isBusy}>
                        <Save size={15} aria-hidden="true" />
                        {isBusy ? 'Zapisywanie...' : 'Zapisz strefę'}
                      </button>
                    </div>
                  </form>
                );
              })}
            </div>
          )}

          {/* Formularz własnej nowej strefy */}
          <form className="admin-user-card" onSubmit={handleAddZone}>
            <strong>Utwórz własną strefę</strong>
            <div className="admin-user-fields">
              <div className="field-group">
                <label className="field-label" htmlFor="new-zone-name">
                  Nazwa nowej strefy
                </label>
                <input
                  id="new-zone-name"
                  type="text"
                  className="input-control"
                  required
                  minLength={2}
                  maxLength={50}
                  value={newZoneName}
                  onChange={(e) => setNewZoneName(e.target.value)}
                  placeholder="np. Taras i ogród"
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="new-zone-sub">
                  Opis (opcjonalnie)
                </label>
                <input
                  id="new-zone-sub"
                  type="text"
                  className="input-control"
                  maxLength={120}
                  value={newZoneSub}
                  onChange={(e) => setNewZoneSub(e.target.value)}
                  placeholder="np. Zamiatanie i podlewanie roślin"
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="new-zone-icon">
                  Ikona i kolor
                </label>
                <div style={{ display: 'flex', gap: '0.45rem' }}>
                  <select
                    id="new-zone-icon"
                    className="input-control"
                    value={newZoneIcon}
                    onChange={(e) => {
                      const nextKey = e.target.value as ZoneIconKey;
                      setNewZoneIcon(nextKey);
                      const def = ZONE_ICON_OPTIONS.find((o) => o.key === nextKey)?.defaultColor;
                      if (def) setNewZoneColor(def);
                    }}
                  >
                    {ZONE_ICON_OPTIONS.map((opt) => (
                      <option key={opt.key} value={opt.key}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="color"
                    aria-label="Kolor nowej strefy"
                    value={newZoneColor}
                    onChange={(e) => setNewZoneColor(e.target.value)}
                    style={{ inlineSize: '46px', blockSize: '46px', padding: '2px', borderRadius: '10px', border: '1.5px solid var(--border-strong)', background: '#fff', cursor: 'pointer' }}
                  />
                </div>
              </div>
            </div>

            {zoneFeedback.err && (
              <div className="alert-error" role="alert">
                {zoneFeedback.err}
              </div>
            )}
            {zoneFeedback.ok && (
              <div className="signature-banner" role="status">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontWeight: 700 }}>
                  <Check size={16} aria-hidden="true" /> {zoneFeedback.ok}
                </span>
              </div>
            )}

            <div>
              <button type="submit" className="btn btn-primary btn-sm" disabled={zoneBusyId === 'new'}>
                <Plus size={16} aria-hidden="true" />
                {zoneBusyId === 'new' ? 'Dodawanie...' : 'Dodaj strefę'}
              </button>
            </div>
          </form>
        </div>
      </section>

      {/* Sekcja 3: Domownicy i ręczne dodawanie kont */}
      <section className="card" aria-labelledby="accounts-settings-heading">
        <div className="zone-header" style={{ marginBottom: '0.75rem' }}>
          <div className="zone-title-wrap">
            <div className="zone-icon-box" style={{ background: 'var(--tertiary-accent, #573d8e)' }}>
              <Users size={22} aria-hidden="true" />
            </div>
            <div>
              <span className="zone-eyebrow" style={{ color: 'var(--tertiary-accent, #573d8e)' }}>
                Konta i udział w grafiku
              </span>
              <h2 id="accounts-settings-heading" className="zone-heading">
                Domownicy ({state.members.length})
              </h2>
            </div>
          </div>
        </div>

        <div className="admin-users-list">
          {state.members.map((account) => {
            const draft = userDrafts[account.id] ?? {
              username: account.username,
              displayName: account.displayName,
              newPassword: '',
              role: account.role,
              participatesInRotation: account.participatesInRotation,
              avatarKey: account.avatarKey,
            };
            const fb = userFeedback[account.id];
            const isSaving = savingUserId === account.id;
            const isSelf = account.id === state.currentUser.id;

            return (
              <form
                key={account.id}
                className="admin-user-card"
                onSubmit={(e) => void handleSaveUser(e, account.id)}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                    <MemberAvatar avatarKey={draft.avatarKey} size={34} />
                    <div>
                      <strong>
                        {account.displayName} {isSelf ? '(Ty)' : ''}
                      </strong>
                      <div className="small-note">
                        {account.role === 'admin' ? 'Administrator domu' : 'Domownik'} •{' '}
                        {account.participatesInRotation ? 'W rotacji sprzątania' : 'Poza rotacją'}
                      </div>
                    </div>
                  </div>

                  {!isSelf && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ color: 'var(--danger-text)', borderColor: 'var(--danger-border)' }}
                      disabled={isSaving}
                      onClick={() => void handleDeleteUser(account.id)}
                    >
                      <Trash2 size={15} aria-hidden="true" />
                      Usuń z domu
                    </button>
                  )}
                </div>

                <div className="admin-user-fields">
                  <div className="field-group">
                    <label className="field-label" htmlFor={`login-${account.id}`}>
                      Login
                    </label>
                    <input
                      id={`login-${account.id}`}
                      type="text"
                      className="input-control"
                      spellCheck={false}
                      autoCapitalize="none"
                      autoCorrect="off"
                      value={draft.username}
                      onChange={(e) =>
                        setUserDrafts((prev) => ({
                          ...prev,
                          [account.id]: { ...draft, username: e.target.value },
                        }))
                      }
                      required
                    />
                  </div>

                  <div className="field-group">
                    <label className="field-label" htmlFor={`name-${account.id}`}>
                      Imię wyświetlane
                    </label>
                    <input
                      id={`name-${account.id}`}
                      type="text"
                      className="input-control"
                      value={draft.displayName}
                      onChange={(e) =>
                        setUserDrafts((prev) => ({
                          ...prev,
                          [account.id]: { ...draft, displayName: e.target.value },
                        }))
                      }
                      minLength={2}
                      maxLength={40}
                      required
                    />
                  </div>

                  <div className="field-group">
                    <label className="field-label" htmlFor={`pass-${account.id}`}>
                      Nowe hasło (opcjonalnie)
                    </label>
                    <input
                      id={`pass-${account.id}`}
                      type="password"
                      className="input-control"
                      autoComplete="new-password"
                      placeholder="Bez zmian"
                      minLength={6}
                      value={draft.newPassword}
                      onChange={(e) =>
                        setUserDrafts((prev) => ({
                          ...prev,
                          [account.id]: { ...draft, newPassword: e.target.value },
                        }))
                      }
                    />
                  </div>

                  <div className="field-group">
                    <label className="field-label" htmlFor={`avatar-${account.id}`}>
                      Awatar
                    </label>
                    <select
                      id={`avatar-${account.id}`}
                      className="input-control"
                      value={draft.avatarKey}
                      onChange={(e) =>
                        setUserDrafts((prev) => ({
                          ...prev,
                          [account.id]: { ...draft, avatarKey: e.target.value as AvatarKey },
                        }))
                      }
                    >
                      {AVATAR_OPTIONS.map((opt) => (
                        <option key={opt.key} value={opt.key}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="field-group">
                    <label className="field-label" htmlFor={`role-${account.id}`}>
                      Rola w domu
                    </label>
                    <select
                      id={`role-${account.id}`}
                      className="input-control"
                      value={draft.role}
                      onChange={(e) =>
                        setUserDrafts((prev) => ({
                          ...prev,
                          [account.id]: { ...draft, role: e.target.value as UserRole },
                        }))
                      }
                    >
                      <option value="member">Domownik</option>
                      <option value="admin">Administrator domu</option>
                    </select>
                  </div>

                  <div className="field-group" style={{ justifyContent: 'flex-end' }}>
                    <label className="inline-check-row" htmlFor={`rot-${account.id}`}>
                      <input
                        id={`rot-${account.id}`}
                        type="checkbox"
                        className="checkbox-custom"
                        checked={draft.participatesInRotation}
                        onChange={(e) =>
                          setUserDrafts((prev) => ({
                            ...prev,
                            [account.id]: {
                              ...draft,
                              participatesInRotation: e.target.checked,
                            },
                          }))
                        }
                      />
                      <span>Bierze udział w rotacji</span>
                    </label>
                  </div>
                </div>

                {fb?.err && (
                  <div className="alert-error" role="alert">
                    {fb.err}
                  </div>
                )}
                {fb?.ok && (
                  <div className="signature-banner" role="status">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontWeight: 700 }}>
                      <Check size={16} aria-hidden="true" /> {fb.ok}
                    </span>
                  </div>
                )}

                <div>
                  <button type="submit" className="btn btn-secondary btn-sm" disabled={isSaving}>
                    <Save size={15} aria-hidden="true" />
                    {isSaving ? 'Zapisywanie...' : `Zapisz konto (${account.displayName})`}
                  </button>
                </div>
              </form>
            );
          })}

          {/* Ręczne dodawanie nowego domownika przez admina */}
          <form className="admin-user-card" onSubmit={handleAddMember}>
            <strong style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
              <UserPlus size={18} aria-hidden="true" />
              Dodaj domownika ręcznie (bez użycia kodu)
            </strong>

            <div className="admin-user-fields">
              <div className="field-group">
                <label className="field-label" htmlFor="add-member-name">
                  Imię / ksywka
                </label>
                <input
                  id="add-member-name"
                  type="text"
                  className="input-control"
                  required
                  minLength={2}
                  maxLength={40}
                  value={newMemberName}
                  onChange={(e) => setNewMemberName(e.target.value)}
                  placeholder="np. Michał"
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="add-member-login">
                  Login
                </label>
                <input
                  id="add-member-login"
                  type="text"
                  className="input-control"
                  spellCheck={false}
                  autoCapitalize="none"
                  autoCorrect="off"
                  required
                  minLength={2}
                  maxLength={32}
                  value={newMemberUsername}
                  onChange={(e) => setNewMemberUsername(e.target.value)}
                  placeholder="np. michal"
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="add-member-pass">
                  Hasło startowe (min. 6 znaków)
                </label>
                <input
                  id="add-member-pass"
                  type="password"
                  className="input-control"
                  autoComplete="new-password"
                  required
                  minLength={6}
                  value={newMemberPass}
                  onChange={(e) => setNewMemberPass(e.target.value)}
                  placeholder="Hasło dla domownika"
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="add-member-avatar">
                  Awatar
                </label>
                <select
                  id="add-member-avatar"
                  className="input-control"
                  value={newMemberAvatar}
                  onChange={(e) => setNewMemberAvatar(e.target.value as AvatarKey)}
                >
                  {AVATAR_OPTIONS.map((opt) => (
                    <option key={opt.key} value={opt.key}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="add-member-role">
                  Rola
                </label>
                <select
                  id="add-member-role"
                  className="input-control"
                  value={newMemberRole}
                  onChange={(e) => setNewMemberRole(e.target.value as UserRole)}
                >
                  <option value="member">Domownik</option>
                  <option value="admin">Administrator domu</option>
                </select>
              </div>

              <div className="field-group" style={{ justifyContent: 'flex-end' }}>
                <label className="inline-check-row" htmlFor="add-member-rot">
                  <input
                    id="add-member-rot"
                    type="checkbox"
                    className="checkbox-custom"
                    checked={newMemberInRot}
                    onChange={(e) => setNewMemberInRot(e.target.checked)}
                  />
                  <span>Bierze udział w rotacji</span>
                </label>
              </div>
            </div>

            {addMemberErr && (
              <div className="alert-error" role="alert">
                {addMemberErr}
              </div>
            )}
            {addMemberMsg && (
              <div className="signature-banner" role="status">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontWeight: 700 }}>
                  <Check size={16} aria-hidden="true" /> {addMemberMsg}
                </span>
              </div>
            )}

            <div>
              <button type="submit" className="btn btn-primary btn-sm" disabled={addingMember}>
                <UserPlus size={16} aria-hidden="true" />
                {addingMember ? 'Dodawanie...' : 'Utwórz konto domownika'}
              </button>
            </div>
          </form>
        </div>
      </section>

      {/* Sekcja 4: Kolejność rotacji i data startowa */}
      <section className="card" aria-labelledby="rotation-settings-heading">
        <div className="zone-header" style={{ marginBottom: '0.75rem' }}>
          <div className="zone-title-wrap">
            <div className="zone-icon-box" style={{ background: 'var(--brand-primary)' }}>
              <CalendarCheck2 size={22} aria-hidden="true" />
            </div>
            <div>
              <span className="zone-eyebrow" style={{ color: 'var(--brand-primary)' }}>
                Konfiguracja harmonogramu
              </span>
              <h2 id="rotation-settings-heading" className="zone-heading">
                Kolejność rotacji i data startowa
              </h2>
            </div>
          </div>
        </div>

        <form className="form-stack" onSubmit={handleSaveRotation}>
          <div className="field-group">
            <label className="field-label" htmlFor="anchor-date-input">
              Data startowa cyklu (Tydzień 1 — wyrównana do poniedziałku)
            </label>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <input
                id="anchor-date-input"
                type="date"
                className="input-control"
                style={{ flex: '1 1 180px' }}
                value={anchorDate}
                onChange={(e) => setAnchorDate(e.target.value)}
                required
              />
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setAnchorDate(state.currentWeekStart)}
              >
                Ustaw bieżący tydzień jako Tydzień 1
              </button>
            </div>
            <p className="small-note">
              Tydzień 1 wypada: <strong>{formatWeekRangePl(normalizedAnchor)}</strong>
            </p>
          </div>

          {order.length === 0 ? (
            <div className="alert-info">
              Brak osób włączonych do rotacji. Zaznacz opcję <strong>Bierze udział w rotacji</strong> przy wybranych domownikach powyżej.
            </div>
          ) : (
            <div className="field-group">
              <span className="field-label">
                Kolejność osób w rotacji ({order.length} os. — zmień strzałkami)
              </span>
              <div className="rotation-list">
                {order.map((userId, idx) => {
                  const person = memberById.get(userId);
                  const startZones = state.zones.filter(
                    (_, zIdx) => zIdx % order.length === idx,
                  );
                  return (
                    <div key={userId} className="rotation-slot">
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                        {person && <MemberAvatar avatarKey={person.avatarKey} size={32} />}
                        <div>
                          <div style={{ fontWeight: 800, fontSize: '0.95rem' }}>
                            {idx + 1}. {person?.displayName ?? '—'}
                          </div>
                          <div className="small-note" style={{ fontWeight: 700 }}>
                            W Tygodniu 1:{' '}
                            {startZones.length > 0
                              ? startZones.map((z) => z.name).join(', ')
                              : 'Tydzień wolny (więcej osób niż stref)'}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={`Przesuń ${person?.displayName ?? ''} wyżej`}
                          disabled={idx === 0}
                          onClick={() => swapPositions(idx, idx - 1)}
                        >
                          <ArrowUp size={17} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="icon-btn"
                          aria-label={`Przesuń ${person?.displayName ?? ''} niżej`}
                          disabled={idx === order.length - 1}
                          onClick={() => swapPositions(idx, idx + 1)}
                        >
                          <ArrowDown size={17} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {state.zones.length > 0 && order.length > 0 && (
            <div className="alert-info">
              <div style={{ fontWeight: 800, marginBottom: '0.25rem' }}>
                Podgląd przypisań na bieżący tydzień ({formatWeekRangePl(state.currentWeekStart)}):
              </div>
              <div style={{ fontSize: '0.85rem' }}>
                {state.zones.map((z, idx) => (
                  <span key={z.id}>
                    {idx > 0 ? ' • ' : ''}
                    {z.name}:{' '}
                    <strong>{memberById.get(previewCurrentAssignments[z.id])?.displayName ?? '—'}</strong>
                  </span>
                ))}
              </div>
            </div>
          )}

          {rotationErr && (
            <div className="alert-error" role="alert">
              {rotationErr}
            </div>
          )}
          {rotationMsg && (
            <div className="signature-banner" role="status">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontWeight: 700 }}>
                <Check size={18} aria-hidden="true" /> {rotationMsg}
              </span>
            </div>
          )}

          <div>
            <button type="submit" className="btn btn-primary btn-sm" disabled={rotationSaving}>
              <Save size={16} aria-hidden="true" />
              {rotationSaving ? 'Zapisywanie...' : 'Zapisz ustawienia rotacji'}
            </button>
          </div>
        </form>
      </section>

      {/* Sekcja 5: Kolory i motyw */}
      <section className="card" aria-labelledby="theme-settings-heading">
        <div className="zone-header" style={{ marginBottom: '0.75rem' }}>
          <div className="zone-title-wrap">
            <div className="zone-icon-box" style={{ background: colors.brandPrimary }}>
              <Palette size={22} aria-hidden="true" />
            </div>
            <div>
              <span className="zone-eyebrow" style={{ color: colors.brandPrimary }}>
                Wygląd domu
              </span>
              <h2 id="theme-settings-heading" className="zone-heading">
                Kolory motywu aplikacji
              </h2>
            </div>
          </div>
        </div>

        <div className="form-stack">
          <div className="field-group">
            <span className="field-label">Gotowe palety pastelowe</span>
            <div className="preset-grid">
              {THEME_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className="preset-btn"
                  disabled={themeSaving}
                  onClick={() => void handleSaveTheme(preset.colors)}
                >
                  <span className="preset-swatches" aria-hidden="true">
                    <span style={{ background: preset.colors.brandPrimary }} />
                    <span style={{ background: preset.colors.secondaryAccent }} />
                    <span style={{ background: preset.colors.tertiaryAccent }} />
                  </span>
                  <span>{preset.name}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="color-pickers-grid">
            <label className="color-picker-card">
              <input
                type="color"
                value={colors.brandPrimary}
                onChange={(e) => setColors((c) => ({ ...c, brandPrimary: e.target.value }))}
              />
              <span>
                <strong>Kolor główny domu</strong>
                <small>{colors.brandPrimary}</small>
              </span>
            </label>

            <label className="color-picker-card">
              <input
                type="color"
                value={colors.secondaryAccent}
                onChange={(e) => setColors((c) => ({ ...c, secondaryAccent: e.target.value }))}
              />
              <span>
                <strong>Akcent dodatkowy 1</strong>
                <small>{colors.secondaryAccent}</small>
              </span>
            </label>

            <label className="color-picker-card">
              <input
                type="color"
                value={colors.tertiaryAccent}
                onChange={(e) => setColors((c) => ({ ...c, tertiaryAccent: e.target.value }))}
              />
              <span>
                <strong>Akcent dodatkowy 2</strong>
                <small>{colors.tertiaryAccent}</small>
              </span>
            </label>
          </div>

          {themeErr && (
            <div className="alert-error" role="alert">
              {themeErr}
            </div>
          )}
          {themeMsg && (
            <div className="signature-banner" role="status">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontWeight: 700 }}>
                <Check size={18} aria-hidden="true" /> {themeMsg}
              </span>
            </div>
          )}

          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={themeSaving}
              onClick={() => void handleSaveTheme(colors)}
            >
              <Save size={16} aria-hidden="true" />
              {themeSaving ? 'Zapisywanie...' : 'Zapisz wybrane kolory'}
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={themeSaving}
              onClick={() => void handleSaveTheme(DEFAULT_THEME_COLORS)}
            >
              <RotateCcw size={15} aria-hidden="true" />
              Przywróć domyślne
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
