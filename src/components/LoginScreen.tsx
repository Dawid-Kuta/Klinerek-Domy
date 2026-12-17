import React, { useRef, useState } from 'react';
import { Eye, EyeOff, Home, KeyRound, LogIn, PlusCircle, UserPlus } from 'lucide-react';
import type { CreateHomePayload, JoinHomePayload } from '../lib/backend';
import { AVATAR_OPTIONS, type AvatarKey } from '../shared/seedData';
import { HomeBrandMascot, MemberAvatar } from './MascotArt';

type AuthTab = 'login' | 'create' | 'join';

interface LoginScreenProps {
  onLogin: (username: string, password: string) => Promise<void>;
  onCreateHome: (payload: CreateHomePayload) => Promise<void>;
  onJoinHome: (payload: JoinHomePayload) => Promise<void>;
  backendMode: 'supabase' | 'sqlite';
}

const TAB_ORDER: readonly AuthTab[] = ['login', 'create', 'join'];

export const LoginScreen: React.FC<LoginScreenProps> = ({
  onLogin,
  onCreateHome,
  onJoinHome,
  backendMode,
}) => {
  const [activeTab, setActiveTab] = useState<AuthTab>('login');
  const tabRefs = useRef<Record<AuthTab, HTMLButtonElement | null>>({
    login: null,
    create: null,
    join: null,
  });

  // 1. Logowanie
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginShowPass, setLoginShowPass] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginBusy, setLoginBusy] = useState(false);

  // 2. Tworzenie domu
  const [homeName, setHomeName] = useState('');
  const [customInviteCode, setCustomInviteCode] = useState('');
  const [founderName, setFounderName] = useState('');
  const [founderUsername, setFounderUsername] = useState('');
  const [founderPassword, setFounderPassword] = useState('');
  const [founderShowPass, setFounderShowPass] = useState(false);
  const [founderAvatar, setFounderAvatar] = useState<AvatarKey>('cat');
  const [founderInRotation, setFounderInRotation] = useState(true);
  const [starterEmptyZones, setStarterEmptyZones] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createBusy, setCreateBusy] = useState(false);

  // 3. Dołączanie do domu kodem/hasłem
  const [joinCode, setJoinCode] = useState('');
  const [joinName, setJoinName] = useState('');
  const [joinUsername, setJoinUsername] = useState('');
  const [joinPassword, setJoinPassword] = useState('');
  const [joinShowPass, setJoinShowPass] = useState(false);
  const [joinAvatar, setJoinAvatar] = useState<AvatarKey>('dog');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joinBusy, setJoinBusy] = useState(false);

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const idx = TAB_ORDER.indexOf(activeTab);
    let nextIdx = -1;
    if (e.key === 'ArrowRight') {
      nextIdx = (idx + 1) % TAB_ORDER.length;
    } else if (e.key === 'ArrowLeft') {
      nextIdx = (idx - 1 + TAB_ORDER.length) % TAB_ORDER.length;
    } else if (e.key === 'Home') {
      nextIdx = 0;
    } else if (e.key === 'End') {
      nextIdx = TAB_ORDER.length - 1;
    }
    if (nextIdx !== -1) {
      e.preventDefault();
      const nextTab = TAB_ORDER[nextIdx];
      setActiveTab(nextTab);
      tabRefs.current[nextTab]?.focus();
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoginBusy(true);
    try {
      await onLogin(loginUsername, loginPassword);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Nie udało się zalogować.');
    } finally {
      setLoginBusy(false);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    setCreateBusy(true);
    try {
      await onCreateHome({
        homeName,
        inviteCode: customInviteCode.trim() || undefined,
        username: founderUsername,
        displayName: founderName,
        password: founderPassword,
        avatarKey: founderAvatar,
        participatesInRotation: founderInRotation,
        createStarterEmptyZones: starterEmptyZones,
      });
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : 'Nie udało się utworzyć domu.');
    } finally {
      setCreateBusy(false);
    }
  };

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setJoinError(null);
    setJoinBusy(true);
    try {
      await onJoinHome({
        inviteCode: joinCode,
        username: joinUsername,
        displayName: joinName,
        password: joinPassword,
        avatarKey: joinAvatar,
      });
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : 'Nie udało się dołączyć do domu.');
    } finally {
      setJoinBusy(false);
    }
  };

  const renderAvatarPicker = (
    selected: AvatarKey,
    onSelect: (k: AvatarKey) => void,
    groupName: string,
  ) => (
    <fieldset className="avatar-fieldset">
      <legend className="field-label">Wybierz swój awatar</legend>
      <div className="avatar-picker-grid">
        {AVATAR_OPTIONS.map((opt) => {
          const isSelected = selected === opt.key;
          const radioId = `${groupName}-avatar-${opt.key}`;
          return (
            <label
              key={opt.key}
              htmlFor={radioId}
              className={`avatar-option-card ${isSelected ? 'is-selected' : ''}`}
            >
              <input
                type="radio"
                id={radioId}
                name={`${groupName}-avatar`}
                value={opt.key}
                checked={isSelected}
                onChange={() => onSelect(opt.key)}
                className="sr-only"
              />
              <MemberAvatar avatarKey={opt.key} size={34} />
              <span>{opt.label}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );

  return (
    <main className="login-page">
      <div className="login-brand">
        <HomeBrandMascot size={66} />
        <h1>Klinerek – Grafik Twojego Domu</h1>
        <p className="small-note">
          Załóż własny dom od zera, zaproś domowników kodem lub hasłem domu i ustalcie własne zadania.
        </p>
      </div>

      <section className="card">
        <div
          className="auth-tablist"
          role="tablist"
          aria-label="Logowanie lub konfiguracja domu"
          onKeyDown={handleTabKeyDown}
        >
          <button
            ref={(el) => {
              tabRefs.current.login = el;
            }}
            type="button"
            role="tab"
            id="auth-tab-login"
            aria-selected={activeTab === 'login'}
            tabIndex={activeTab === 'login' ? 0 : -1}
            className="auth-tab-btn"
            onClick={() => setActiveTab('login')}
          >
            <LogIn size={16} aria-hidden="true" />
            <span>Zaloguj się</span>
          </button>

          <button
            ref={(el) => {
              tabRefs.current.create = el;
            }}
            type="button"
            role="tab"
            id="auth-tab-create"
            aria-selected={activeTab === 'create'}
            tabIndex={activeTab === 'create' ? 0 : -1}
            className="auth-tab-btn"
            onClick={() => setActiveTab('create')}
          >
            <PlusCircle size={16} aria-hidden="true" />
            <span>Utwórz dom</span>
          </button>

          <button
            ref={(el) => {
              tabRefs.current.join = el;
            }}
            type="button"
            role="tab"
            id="auth-tab-join"
            aria-selected={activeTab === 'join'}
            tabIndex={activeTab === 'join' ? 0 : -1}
            className="auth-tab-btn"
            onClick={() => setActiveTab('join')}
          >
            <UserPlus size={16} aria-hidden="true" />
            <span>Dołącz kodem</span>
          </button>
        </div>

        {/* Panel 1: Logowanie */}
        <div
          role="tabpanel"
          aria-labelledby="auth-tab-login"
          hidden={activeTab !== 'login'}
        >
          <div className="tabpanel-inner">
            <h2 id="login-heading" className="panel-heading">
              Wejdź do swojego domu
            </h2>
            <form
              className="form-stack"
              method="post"
              aria-labelledby="login-heading"
              onSubmit={handleLoginSubmit}
            >
              <div className="field-group">
                <label className="field-label" htmlFor="signin-username">
                  Login
                </label>
                <input
                  className="input-control"
                  type="text"
                  id="signin-username"
                  name="username"
                  autoComplete="username"
                  spellCheck={false}
                  autoCapitalize="none"
                  autoCorrect="off"
                  enterKeyHint="next"
                  required
                  value={loginUsername}
                  onChange={(e) => {
                    setLoginUsername(e.target.value);
                    if (loginError) setLoginError(null);
                  }}
                  placeholder="Twój login"
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="signin-password">
                  Hasło
                </label>
                <div className="password-wrap">
                  <input
                    className="input-control"
                    type={loginShowPass ? 'text' : 'password'}
                    id="signin-password"
                    name="password"
                    autoComplete="current-password"
                    enterKeyHint="done"
                    required
                    value={loginPassword}
                    onChange={(e) => {
                      setLoginPassword(e.target.value);
                      if (loginError) setLoginError(null);
                    }}
                    placeholder="Wpisz hasło"
                  />
                  <button
                    type="button"
                    className="password-toggle"
                    aria-pressed={loginShowPass}
                    aria-label={loginShowPass ? 'Ukryj hasło' : 'Pokaż hasło'}
                    onClick={() => setLoginShowPass((prev) => !prev)}
                  >
                    {loginShowPass ? (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                        <EyeOff size={15} aria-hidden="true" /> Ukryj
                      </span>
                    ) : (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                        <Eye size={15} aria-hidden="true" /> Pokaż
                      </span>
                    )}
                  </button>
                </div>
              </div>

              {loginError && (
                <div className="alert-error" role="alert">
                  {loginError}
                </div>
              )}

              <button type="submit" className="btn btn-primary" disabled={loginBusy}>
                <LogIn size={18} aria-hidden="true" />
                {loginBusy ? 'Logowanie...' : 'Zaloguj się'}
              </button>
            </form>
          </div>
        </div>

        {/* Panel 2: Tworzenie nowego domu */}
        <div
          role="tabpanel"
          aria-labelledby="auth-tab-create"
          hidden={activeTab !== 'create'}
        >
          <div className="tabpanel-inner">
            <h2 id="create-home-heading" className="panel-heading">
              Załóż nowy dom (zostaniesz jego administratorem)
            </h2>
            <form
              className="form-stack"
              method="post"
              aria-labelledby="create-home-heading"
              onSubmit={handleCreateSubmit}
            >
              <div className="field-group">
                <label className="field-label" htmlFor="create-home-name">
                  Nazwa domu / mieszkania
                </label>
                <input
                  className="input-control"
                  type="text"
                  id="create-home-name"
                  name="home_name"
                  enterKeyHint="next"
                  minLength={2}
                  maxLength={60}
                  required
                  value={homeName}
                  onChange={(e) => {
                    setHomeName(e.target.value);
                    if (createError) setCreateError(null);
                  }}
                  placeholder="np. Mieszkanie na Mokotowie"
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="create-invite-code">
                  Kod lub hasło domu dla współlokatorów (opcjonalnie)
                </label>
                <input
                  className="input-control"
                  type="text"
                  id="create-invite-code"
                  name="invite_code"
                  spellCheck={false}
                  autoCapitalize="none"
                  autoCorrect="off"
                  enterKeyHint="next"
                  minLength={4}
                  maxLength={32}
                  aria-describedby="invite-code-hint"
                  value={customInviteCode}
                  onChange={(e) => {
                    setCustomInviteCode(e.target.value);
                    if (createError) setCreateError(null);
                  }}
                  placeholder="Zostaw puste, aby wygenerować kod (np. DOM-7K4P)"
                />
                <span id="invite-code-hint" className="small-note">
                  Tym kodem/hasłem pozostali domownicy dołączą do Twojego domu (4–32 znaki, bez spacji).
                </span>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="create-display-name">
                  Twoje imię lub ksywka
                </label>
                <input
                  className="input-control"
                  type="text"
                  id="create-display-name"
                  name="display_name"
                  autoComplete="name"
                  enterKeyHint="next"
                  minLength={2}
                  maxLength={40}
                  required
                  value={founderName}
                  onChange={(e) => {
                    setFounderName(e.target.value);
                    if (createError) setCreateError(null);
                  }}
                  placeholder="np. Kacper"
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="create-username">
                  Twój login (2–32 znaki)
                </label>
                <input
                  className="input-control"
                  type="text"
                  id="create-username"
                  name="username"
                  autoComplete="username"
                  spellCheck={false}
                  autoCapitalize="none"
                  autoCorrect="off"
                  enterKeyHint="next"
                  minLength={2}
                  maxLength={32}
                  required
                  value={founderUsername}
                  onChange={(e) => {
                    setFounderUsername(e.target.value);
                    if (createError) setCreateError(null);
                  }}
                  placeholder="np. kacper"
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="create-password">
                  Twoje hasło (min. 6 znaków)
                </label>
                <div className="password-wrap">
                  <input
                    className="input-control"
                    type={founderShowPass ? 'text' : 'password'}
                    id="create-password"
                    name="password"
                    autoComplete="new-password"
                    enterKeyHint="done"
                    minLength={6}
                    required
                    value={founderPassword}
                    onChange={(e) => {
                      setFounderPassword(e.target.value);
                      if (createError) setCreateError(null);
                    }}
                    placeholder="Ustaw hasło do swojego konta"
                  />
                  <button
                    type="button"
                    className="password-toggle"
                    aria-pressed={founderShowPass}
                    aria-label={founderShowPass ? 'Ukryj hasło' : 'Pokaż hasło'}
                    onClick={() => setFounderShowPass((prev) => !prev)}
                  >
                    {founderShowPass ? (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                        <EyeOff size={15} aria-hidden="true" /> Ukryj
                      </span>
                    ) : (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                        <Eye size={15} aria-hidden="true" /> Pokaż
                      </span>
                    )}
                  </button>
                </div>
              </div>

              {renderAvatarPicker(founderAvatar, setFounderAvatar, 'create')}

              <label className="inline-check-row" htmlFor="founder-in-rotation">
                <input
                  type="checkbox"
                  id="founder-in-rotation"
                  name="participates_in_rotation"
                  className="checkbox-custom"
                  checked={founderInRotation}
                  onChange={(e) => setFounderInRotation(e.target.checked)}
                />
                <span>Biorę udział w rotacji sprzątania (możesz zmienić później w Ustawieniach)</span>
              </label>

              <label className="inline-check-row" htmlFor="starter-empty-zones">
                <input
                  type="checkbox"
                  id="starter-empty-zones"
                  name="starter_empty_zones"
                  className="checkbox-custom"
                  checked={starterEmptyZones}
                  onChange={(e) => setStarterEmptyZones(e.target.checked)}
                />
                <span>Dodaj od razu 3 puste strefy (Kuchnia, Łazienka, Części wspólne) — bez zadań</span>
              </label>

              {createError && (
                <div className="alert-error" role="alert">
                  {createError}
                </div>
              )}

              <button type="submit" className="btn btn-primary" disabled={createBusy}>
                <Home size={18} aria-hidden="true" />
                {createBusy ? 'Tworzenie domu...' : 'Utwórz dom i wejdź'}
              </button>
            </form>
          </div>
        </div>

        {/* Panel 3: Dołączanie do domu kodem/hasłem */}
        <div
          role="tabpanel"
          aria-labelledby="auth-tab-join"
          hidden={activeTab !== 'join'}
        >
          <div className="tabpanel-inner">
            <h2 id="join-home-heading" className="panel-heading">
              Dołącz do istniejącego domu
            </h2>
            <form
              className="form-stack"
              method="post"
              aria-labelledby="join-home-heading"
              onSubmit={handleJoinSubmit}
            >
              <div className="field-group">
                <label className="field-label" htmlFor="join-invite-code">
                  Kod zaproszenia lub hasło domu
                </label>
                <input
                  className="input-control"
                  type="text"
                  id="join-invite-code"
                  name="invite_code"
                  spellCheck={false}
                  autoCapitalize="none"
                  autoCorrect="off"
                  enterKeyHint="next"
                  required
                  value={joinCode}
                  onChange={(e) => {
                    setJoinCode(e.target.value);
                    if (joinError) setJoinError(null);
                  }}
                  placeholder="np. DOM-7K4P"
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="join-display-name">
                  Twoje imię lub ksywka
                </label>
                <input
                  className="input-control"
                  type="text"
                  id="join-display-name"
                  name="display_name"
                  autoComplete="name"
                  enterKeyHint="next"
                  minLength={2}
                  maxLength={40}
                  required
                  value={joinName}
                  onChange={(e) => {
                    setJoinName(e.target.value);
                    if (joinError) setJoinError(null);
                  }}
                  placeholder="np. Ania"
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="join-username">
                  Twój login (2–32 znaki)
                </label>
                <input
                  className="input-control"
                  type="text"
                  id="join-username"
                  name="username"
                  autoComplete="username"
                  spellCheck={false}
                  autoCapitalize="none"
                  autoCorrect="off"
                  enterKeyHint="next"
                  minLength={2}
                  maxLength={32}
                  required
                  value={joinUsername}
                  onChange={(e) => {
                    setJoinUsername(e.target.value);
                    if (joinError) setJoinError(null);
                  }}
                  placeholder="np. ania"
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="join-password">
                  Twoje hasło (min. 6 znaków)
                </label>
                <div className="password-wrap">
                  <input
                    className="input-control"
                    type={joinShowPass ? 'text' : 'password'}
                    id="join-password"
                    name="password"
                    autoComplete="new-password"
                    enterKeyHint="done"
                    minLength={6}
                    required
                    value={joinPassword}
                    onChange={(e) => {
                      setJoinPassword(e.target.value);
                      if (joinError) setJoinError(null);
                    }}
                    placeholder="Ustaw hasło do logowania"
                  />
                  <button
                    type="button"
                    className="password-toggle"
                    aria-pressed={joinShowPass}
                    aria-label={joinShowPass ? 'Ukryj hasło' : 'Pokaż hasło'}
                    onClick={() => setJoinShowPass((prev) => !prev)}
                  >
                    {joinShowPass ? (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                        <EyeOff size={15} aria-hidden="true" /> Ukryj
                      </span>
                    ) : (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                        <Eye size={15} aria-hidden="true" /> Pokaż
                      </span>
                    )}
                  </button>
                </div>
              </div>

              {renderAvatarPicker(joinAvatar, setJoinAvatar, 'join')}

              {joinError && (
                <div className="alert-error" role="alert">
                  {joinError}
                </div>
              )}

              <button type="submit" className="btn btn-primary" disabled={joinBusy}>
                <KeyRound size={18} aria-hidden="true" />
                {joinBusy ? 'Dołączanie...' : 'Dołącz do domu'}
              </button>
            </form>
          </div>
        </div>
      </section>

      <p className="small-note" style={{ textAlign: 'center' }}>
        Tryb bazy:{' '}
        <strong>
          {backendMode === 'supabase' ? 'Supabase (PostgreSQL + RLS)' : 'SQLite + sesja serwerowa'}
        </strong>
      </p>
    </main>
  );
};
