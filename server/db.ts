import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AdminCreateMemberPayload,
  AdminUpdateMemberPayload,
  AppStatePayload,
  CreateHomePayload,
  HistoryWeekItem,
  HomeRuleItem,
  HomeSummary,
  JoinHomePayload,
  MemberProfile,
  PersonalTaskItem,
  RotationSettings,
  WeekScheduleSnapshot,
  WeekSignatureItem,
  WeekTaskCheckItem,
  ZoneItem,
  ZoneTaskItem,
} from '../src/lib/backend/types.ts';
import {
  addWeeks,
  getAssignedZonesForUser,
  getCycleLength,
  getCycleWeekNumber,
  getWarsawMonday,
  getWeekAssignments,
  normalizeToMonday,
  type ZoneId,
} from '../src/shared/rotation.ts';
import {
  AVATAR_OPTIONS,
  DEFAULT_THEME_COLORS,
  EMPTY_ZONE_TEMPLATES,
  ZONE_ICON_OPTIONS,
  getDefaultAnchorWeekStart,
  type AvatarKey,
  type ThemeColors,
  type UserRole,
  type ZoneIconKey,
} from '../src/shared/seedData.ts';

type SqliteModule = {
  DatabaseSync: new (path: string) => SqliteDatabase;
};

interface SqliteStatement {
  get: (...params: unknown[]) => Record<string, unknown> | undefined;
  all: (...params: unknown[]) => Array<Record<string, unknown>>;
  run: (...params: unknown[]) => { changes: number | bigint; lastInsertRowid: number | bigint };
}

interface SqliteDatabase {
  exec: (sql: string) => void;
  prepare: (sql: string) => SqliteStatement;
  close: () => void;
}

export class HttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export class UnauthorizedError extends HttpError {
  constructor(message = 'Wymagane jest zalogowanie.') {
    super(401, message);
  }
}

export class ForbiddenError extends HttpError {
  constructor(message = 'Brak uprawnień do wykonania tej operacji.') {
    super(403, message);
  }
}

export class BadRequestError extends HttpError {
  constructor(message: string) {
    super(400, message);
  }
}

export class NotFoundError extends HttpError {
  constructor(message: string) {
    super(404, message);
  }
}

function loadSqliteModule(): SqliteModule {
  const mod = process.getBuiltinModule?.('node:sqlite') as SqliteModule | undefined;
  if (!mod || typeof mod.DatabaseSync !== 'function') {
    throw new Error('Brak wbudowanego modułu node:sqlite (wymagany Node.js 22.5+ / 24).');
  }
  return mod;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const [salt, hashHex] = storedHash.split(':');
  if (!salt || !hashHex) {
    return false;
  }
  const derived = crypto.scryptSync(password, salt, 64);
  const target = Buffer.from(hashHex, 'hex');
  if (derived.length !== target.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, target);
}

const VALID_AVATARS = new Set<string>(AVATAR_OPTIONS.map((a) => a.key));
const VALID_ZONE_ICONS = new Set<string>(ZONE_ICON_OPTIONS.map((z) => z.key));
const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function pickAvatarMeta(avatarKey?: string): { avatarKey: AvatarKey; accentColor: string } {
  const found = AVATAR_OPTIONS.find((a) => a.key === avatarKey) ?? AVATAR_OPTIONS[0];
  return { avatarKey: found.key, accentColor: found.accentColor };
}

function validateUsername(raw: string): string {
  const clean = raw.trim().toLowerCase();
  if (!/^[\p{L}\p{N}._-]{2,32}$/u.test(clean)) {
    throw new BadRequestError(
      'Login musi mieć 2–32 znaki i zawierać wyłącznie litery, cyfry, kropkę, myślnik lub podkreślnik.',
    );
  }
  return clean;
}

function validateDisplayName(raw: string): string {
  const clean = raw.trim();
  if (clean.length < 2 || clean.length > 40) {
    throw new BadRequestError('Imię / nazwa wyświetlana musi mieć od 2 do 40 znaków.');
  }
  return clean;
}

function validatePassword(raw: string): string {
  const clean = raw.trim();
  if (clean.length < 6) {
    throw new BadRequestError('Hasło musi mieć co najmniej 6 znaków.');
  }
  return clean;
}

function validateHomeName(raw: string): string {
  const clean = raw.trim();
  if (clean.length < 2 || clean.length > 60) {
    throw new BadRequestError('Nazwa domu musi mieć od 2 do 60 znaków.');
  }
  return clean;
}

function validateInviteCode(raw: string): string {
  const clean = raw.trim();
  if (clean.length < 4 || clean.length > 32 || /\s/.test(clean)) {
    throw new BadRequestError('Kod / hasło domu musi mieć od 4 do 32 znaków (bez spacji).');
  }
  return clean;
}

export class KlinerekDatabase {
  private readonly db: SqliteDatabase;

  constructor(dbPath: string = path.resolve(process.cwd(), 'data', 'klinerek-domy.sqlite')) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    const { DatabaseSync } = loadSqliteModule();
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA foreign_keys = ON;');
    if (dbPath !== ':memory:') {
      this.db.exec('PRAGMA journal_mode = WAL;');
    }
    this.initSchema();
  }

  close(): void {
    this.db.close();
  }

  private initSchema(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS homes (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        invite_code TEXT NOT NULL UNIQUE COLLATE NOCASE,
        anchor_week_start TEXT NOT NULL,
        rotation_order TEXT NOT NULL DEFAULT '[]',
        theme_colors TEXT NOT NULL DEFAULT '${JSON.stringify(DEFAULT_THEME_COLORS)}',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
        username TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password_hash TEXT NOT NULL,
        display_name TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'admin')),
        participates_in_rotation INTEGER NOT NULL DEFAULT 1,
        avatar_key TEXT NOT NULL DEFAULT 'cat',
        accent_color TEXT NOT NULL DEFAULT '#c2593f',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS zones (
        id TEXT PRIMARY KEY,
        home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        subtitle TEXT NOT NULL DEFAULT '',
        icon_key TEXT NOT NULL DEFAULT 'sparkles',
        accent_color TEXT NOT NULL DEFAULT '#b84a39',
        sort_order INTEGER NOT NULL DEFAULT 1,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS zone_tasks (
        id TEXT PRIMARY KEY,
        home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
        zone_id TEXT NOT NULL REFERENCES zones(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 1,
        created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS personal_tasks (
        id TEXT PRIMARY KEY,
        home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
        assigned_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_by_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
        title TEXT NOT NULL,
        is_checked INTEGER NOT NULL DEFAULT 0,
        checked_at TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS home_rules (
        id TEXT PRIMARY KEY,
        home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        who TEXT NOT NULL DEFAULT 'Wszyscy domownicy',
        note TEXT NOT NULL DEFAULT '',
        sort_order INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS week_assignments (
        home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
        week_start TEXT NOT NULL,
        zone_id TEXT NOT NULL REFERENCES zones(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        PRIMARY KEY (home_id, week_start, zone_id)
      );

      CREATE TABLE IF NOT EXISTS week_task_checks (
        home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
        week_start TEXT NOT NULL,
        task_id TEXT NOT NULL REFERENCES zone_tasks(id) ON DELETE CASCADE,
        zone_id TEXT NOT NULL REFERENCES zones(id) ON DELETE CASCADE,
        checked_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        checked_at TEXT NOT NULL,
        PRIMARY KEY (home_id, week_start, task_id)
      );

      CREATE TABLE IF NOT EXISTS week_signatures (
        home_id TEXT NOT NULL REFERENCES homes(id) ON DELETE CASCADE,
        week_start TEXT NOT NULL,
        zone_id TEXT NOT NULL REFERENCES zones(id) ON DELETE CASCADE,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        signed_at TEXT NOT NULL,
        completed_count INTEGER NOT NULL,
        total_count INTEGER NOT NULL,
        PRIMARY KEY (home_id, week_start, zone_id)
      );
    `);
  }

  private generateUniqueInviteCode(): string {
    for (let attempt = 0; attempt < 30; attempt += 1) {
      let suffix = '';
      for (let i = 0; i < 6; i += 1) {
        const idx = crypto.randomInt(0, INVITE_ALPHABET.length);
        suffix += INVITE_ALPHABET[idx];
      }
      const candidate = `DOM-${suffix}`;
      const exists = this.db
        .prepare('SELECT id FROM homes WHERE LOWER(invite_code) = LOWER(?)')
        .get(candidate);
      if (!exists) {
        return candidate;
      }
    }
    return `DOM-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  }

  private mapMember(row: Record<string, unknown>): MemberProfile {
    const rawAvatar = String(row.avatar_key ?? 'cat');
    const avatarKey = (VALID_AVATARS.has(rawAvatar) ? rawAvatar : 'cat') as AvatarKey;
    return {
      id: String(row.id),
      homeId: String(row.home_id),
      username: String(row.username),
      displayName: String(row.display_name),
      role: (String(row.role ?? 'member') === 'admin' ? 'admin' : 'member') as UserRole,
      participatesInRotation: Number(row.participates_in_rotation ?? 1) === 1,
      avatarKey,
      accentColor: String(row.accent_color ?? '#c2593f'),
    };
  }

  private mapZone(row: Record<string, unknown>): ZoneItem {
    const rawIcon = String(row.icon_key ?? 'sparkles');
    const iconKey = (VALID_ZONE_ICONS.has(rawIcon) ? rawIcon : 'sparkles') as ZoneIconKey;
    return {
      id: String(row.id),
      homeId: String(row.home_id),
      name: String(row.name),
      subtitle: String(row.subtitle ?? ''),
      iconKey,
      accentColor: String(row.accent_color ?? '#b84a39'),
      sortOrder: Number(row.sort_order ?? 1),
    };
  }

  private getMemberOrThrow(userId: string): MemberProfile {
    const row = this.db
      .prepare(
        'SELECT id, home_id, username, display_name, role, participates_in_rotation, avatar_key, accent_color FROM users WHERE id = ?',
      )
      .get(userId);
    if (!row) {
      throw new UnauthorizedError('Konto użytkownika nie istnieje.');
    }
    return this.mapMember(row);
  }

  private requireHomeAdmin(userId: string): MemberProfile {
    const user = this.getMemberOrThrow(userId);
    if (user.role !== 'admin') {
      throw new ForbiddenError('Ta operacja jest dostępna wyłącznie dla administratora tego domu.');
    }
    return user;
  }

  private getHomeRowOrThrow(homeId: string): {
    id: string;
    name: string;
    inviteCode: string;
    settings: RotationSettings;
  } {
    const row = this.db
      .prepare(
        'SELECT id, name, invite_code, anchor_week_start, rotation_order, theme_colors, updated_at FROM homes WHERE id = ?',
      )
      .get(homeId);
    if (!row) {
      throw new NotFoundError('Nie znaleziono domu.');
    }
    let parsedOrder: string[] = [];
    try {
      const raw = JSON.parse(String(row.rotation_order ?? '[]'));
      if (Array.isArray(raw)) {
        parsedOrder = raw.map((x) => String(x));
      }
    } catch {
      parsedOrder = [];
    }

    let themeColors: ThemeColors = { ...DEFAULT_THEME_COLORS };
    if (row.theme_colors) {
      try {
        themeColors = {
          ...DEFAULT_THEME_COLORS,
          ...(JSON.parse(String(row.theme_colors)) as Partial<ThemeColors>),
        };
      } catch {
        themeColors = { ...DEFAULT_THEME_COLORS };
      }
    }

    return {
      id: String(row.id),
      name: String(row.name),
      inviteCode: String(row.invite_code),
      settings: {
        anchorWeekStart: String(row.anchor_week_start),
        rotationOrder: parsedOrder,
        themeColors,
        updatedAt: String(row.updated_at),
      },
    };
  }

  private getHomeMembers(homeId: string): MemberProfile[] {
    const rows = this.db
      .prepare(
        'SELECT id, home_id, username, display_name, role, participates_in_rotation, avatar_key, accent_color FROM users WHERE home_id = ? ORDER BY created_at ASC, id ASC',
      )
      .all(homeId);
    return rows.map((r) => this.mapMember(r));
  }

  private getHomeActiveZones(homeId: string): ZoneItem[] {
    const rows = this.db
      .prepare(
        'SELECT id, home_id, name, subtitle, icon_key, accent_color, sort_order FROM zones WHERE home_id = ? AND is_active = 1 ORDER BY sort_order ASC, created_at ASC',
      )
      .all(homeId);
    return rows.map((r) => this.mapZone(r));
  }

  /**
   * Utrzymuje spójność listy rotation_order z listą domowników mających participatesInRotation = true.
   */
  private reconcileHomeRotationOrder(homeId: string, now: Date = new Date()): string[] {
    const home = this.getHomeRowOrThrow(homeId);
    const members = this.getHomeMembers(homeId);
    const activeIds = members.filter((m) => m.participatesInRotation).map((m) => m.id);
    const activeSet = new Set(activeIds);

    const nextOrder: string[] = [];
    for (const id of home.settings.rotationOrder) {
      if (activeSet.has(id) && !nextOrder.includes(id)) {
        nextOrder.push(id);
      }
    }
    for (const id of activeIds) {
      if (!nextOrder.includes(id)) {
        nextOrder.push(id);
      }
    }

    if (JSON.stringify(nextOrder) !== JSON.stringify(home.settings.rotationOrder)) {
      this.db
        .prepare('UPDATE homes SET rotation_order = ?, updated_at = ? WHERE id = ?')
        .run(JSON.stringify(nextOrder), now.toISOString(), homeId);
    }

    return nextOrder;
  }

  private syncUpcomingAssignments(
    homeId: string,
    currentMonday: string,
    anchorWeekStart: string,
    rotationOrder: readonly string[],
    zoneIds: readonly ZoneId[],
  ): void {
    this.db
      .prepare('DELETE FROM week_assignments WHERE home_id = ? AND week_start >= ?')
      .run(homeId, currentMonday);

    if (rotationOrder.length === 0 || zoneIds.length === 0) {
      return;
    }

    const upsert = this.db.prepare(
      'INSERT OR REPLACE INTO week_assignments (home_id, week_start, zone_id, user_id) VALUES (?, ?, ?, ?)',
    );
    for (let offset = 0; offset <= 3; offset += 1) {
      const weekStart = addWeeks(currentMonday, offset);
      const assignments = getWeekAssignments(weekStart, anchorWeekStart, rotationOrder, zoneIds);
      for (const zoneId of zoneIds) {
        const assignedUser = assignments[zoneId];
        if (assignedUser) {
          upsert.run(homeId, weekStart, zoneId, assignedUser);
        }
      }
    }
  }

  private createSession(userId: string, now: Date = new Date()): string {
    const sessionId = crypto.randomBytes(32).toString('hex');
    const createdAt = now.toISOString();
    const expiresAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString();

    this.db
      .prepare('INSERT INTO sessions (id, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
      .run(sessionId, userId, createdAt, expiresAt);

    return sessionId;
  }

  createHome(
    payload: CreateHomePayload,
    now: Date = new Date(),
  ): { sessionId: string; user: MemberProfile; homeId: string } {
    const homeName = validateHomeName(payload.homeName);
    const username = validateUsername(payload.username);
    const displayName = validateDisplayName(payload.displayName);
    const password = validatePassword(payload.password);
    const inviteCode =
      payload.inviteCode && payload.inviteCode.trim().length > 0
        ? validateInviteCode(payload.inviteCode)
        : this.generateUniqueInviteCode();

    const duplicateUser = this.db
      .prepare('SELECT id FROM users WHERE LOWER(trim(username)) = ?')
      .get(username);
    if (duplicateUser) {
      throw new BadRequestError(`Login "${username}" jest już zajęty. Wybierz inny login.`);
    }

    const duplicateCode = this.db
      .prepare('SELECT id FROM homes WHERE LOWER(trim(invite_code)) = LOWER(?)')
      .get(inviteCode);
    if (duplicateCode) {
      throw new BadRequestError(
        `Kod domu "${inviteCode}" jest już używany przez inny dom. Wpisz inny kod lub wygeneruj losowy.`,
      );
    }

    const nowIso = now.toISOString();
    const homeId = crypto.randomUUID();
    const userId = crypto.randomUUID();
    const participates = payload.participatesInRotation !== false;
    const rotationOrder = participates ? [userId] : [];
    const anchorWeekStart = getDefaultAnchorWeekStart(now);
    const { avatarKey, accentColor } = pickAvatarMeta(payload.avatarKey);

    this.db
      .prepare(
        'INSERT INTO homes (id, name, invite_code, anchor_week_start, rotation_order, theme_colors, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run(
        homeId,
        homeName,
        inviteCode,
        anchorWeekStart,
        JSON.stringify(rotationOrder),
        JSON.stringify(DEFAULT_THEME_COLORS),
        nowIso,
        nowIso,
      );

    this.db
      .prepare(
        'INSERT INTO users (id, home_id, username, password_hash, display_name, role, participates_in_rotation, avatar_key, accent_color, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run(
        userId,
        homeId,
        username,
        hashPassword(password),
        displayName,
        'admin',
        participates ? 1 : 0,
        avatarKey,
        accentColor,
        nowIso,
      );

    if (payload.createStarterEmptyZones) {
      const insertZone = this.db.prepare(
        'INSERT INTO zones (id, home_id, name, subtitle, icon_key, accent_color, sort_order, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)',
      );
      EMPTY_ZONE_TEMPLATES.slice(0, 3).forEach((tpl, idx) => {
        insertZone.run(
          crypto.randomUUID(),
          homeId,
          tpl.name,
          tpl.subtitle,
          tpl.iconKey,
          tpl.accentColor,
          idx + 1,
          nowIso,
        );
      });
    }

    const sessionId = this.createSession(userId, now);
    return {
      sessionId,
      user: this.getMemberOrThrow(userId),
      homeId,
    };
  }

  joinHome(
    payload: JoinHomePayload,
    now: Date = new Date(),
  ): { sessionId: string; user: MemberProfile; homeId: string } {
    const rawCode = payload.inviteCode?.trim() ?? '';
    if (!rawCode) {
      throw new BadRequestError('Podaj kod lub hasło domu, do którego chcesz dołączyć.');
    }
    const homeRow = this.db
      .prepare('SELECT id FROM homes WHERE LOWER(trim(invite_code)) = LOWER(?)')
      .get(rawCode);
    if (!homeRow) {
      throw new NotFoundError('Nie znaleziono domu o podanym kodzie / haśle dostępu.');
    }

    const homeId = String(homeRow.id);
    const username = validateUsername(payload.username);
    const displayName = validateDisplayName(payload.displayName);
    const password = validatePassword(payload.password);

    const duplicateUser = this.db
      .prepare('SELECT id FROM users WHERE LOWER(trim(username)) = ?')
      .get(username);
    if (duplicateUser) {
      throw new BadRequestError(`Login "${username}" jest już zajęty. Wybierz inny login.`);
    }

    const existingCount = this.getHomeMembers(homeId).length;
    const defaultAvatar = AVATAR_OPTIONS[existingCount % AVATAR_OPTIONS.length].key;
    const { avatarKey, accentColor } = pickAvatarMeta(payload.avatarKey ?? defaultAvatar);

    const userId = crypto.randomUUID();
    const nowIso = now.toISOString();

    this.db
      .prepare(
        'INSERT INTO users (id, home_id, username, password_hash, display_name, role, participates_in_rotation, avatar_key, accent_color, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?)',
      )
      .run(
        userId,
        homeId,
        username,
        hashPassword(password),
        displayName,
        'member',
        avatarKey,
        accentColor,
        nowIso,
      );

    this.reconcileHomeRotationOrder(homeId, now);
    const sessionId = this.createSession(userId, now);

    return {
      sessionId,
      user: this.getMemberOrThrow(userId),
      homeId,
    };
  }

  login(username: string, password: string, now: Date = new Date()): { sessionId: string; user: MemberProfile } {
    const normalizedUsername = username.trim().toLowerCase();
    const row = this.db
      .prepare(
        'SELECT id, home_id, username, password_hash, display_name, role, participates_in_rotation, avatar_key, accent_color FROM users WHERE LOWER(trim(username)) = ?',
      )
      .get(normalizedUsername);

    if (!row || !verifyPassword(password, String(row.password_hash))) {
      throw new UnauthorizedError('Nieprawidłowy login lub hasło.');
    }

    const sessionId = this.createSession(String(row.id), now);
    return {
      sessionId,
      user: this.mapMember(row),
    };
  }

  logout(sessionId: string): void {
    if (!sessionId) return;
    this.db.prepare('DELETE FROM sessions WHERE id = ?').run(sessionId);
  }

  getUserBySession(sessionId: string | null | undefined, now: Date = new Date()): MemberProfile | null {
    if (!sessionId) return null;
    const row = this.db
      .prepare(
        `SELECT u.id, u.home_id, u.username, u.display_name, u.role, u.participates_in_rotation, u.avatar_key, u.accent_color, s.expires_at
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.id = ?`,
      )
      .get(sessionId);

    if (!row) return null;
    if (String(row.expires_at) <= now.toISOString()) {
      this.db.prepare('DELETE FROM sessions WHERE id = ?').run(sessionId);
      return null;
    }

    return this.mapMember(row);
  }

  getAppState(userId: string, now: Date = new Date()): AppStatePayload {
    const currentUser = this.getMemberOrThrow(userId);
    const homeId = currentUser.homeId;
    const currentMonday = getWarsawMonday(now);

    const rotationOrder = this.reconcileHomeRotationOrder(homeId, now);
    const homeRow = this.getHomeRowOrThrow(homeId);
    const settings: RotationSettings = {
      ...homeRow.settings,
      rotationOrder,
    };

    const members = this.getHomeMembers(homeId);
    const zones = this.getHomeActiveZones(homeId);
    const zoneIds = zones.map((z) => z.id);

    this.syncUpcomingAssignments(homeId, currentMonday, settings.anchorWeekStart, rotationOrder, zoneIds);

    const taskRows = this.db
      .prepare(
        'SELECT id, zone_id, title, sort_order, created_by FROM zone_tasks WHERE home_id = ? AND is_active = 1 ORDER BY sort_order ASC, created_at ASC',
      )
      .all(homeId);
    const activeZoneSet = new Set(zoneIds);
    const tasks: ZoneTaskItem[] = taskRows
      .filter((row) => activeZoneSet.has(String(row.zone_id)))
      .map((row) => ({
        id: String(row.id),
        zoneId: String(row.zone_id),
        title: String(row.title),
        sortOrder: Number(row.sort_order),
        createdBy: row.created_by ? String(row.created_by) : null,
      }));

    const personalRows = this.db
      .prepare(
        'SELECT id, assigned_user_id, created_by_user_id, title, is_checked, checked_at, created_at FROM personal_tasks WHERE home_id = ? ORDER BY is_checked ASC, created_at ASC',
      )
      .all(homeId);
    const personalTasks: PersonalTaskItem[] = personalRows.map((row) => ({
      id: String(row.id),
      assignedUserId: String(row.assigned_user_id),
      createdByUserId: row.created_by_user_id ? String(row.created_by_user_id) : null,
      title: String(row.title),
      isChecked: Number(row.is_checked ?? 0) === 1,
      checkedAt: row.checked_at ? String(row.checked_at) : null,
      createdAt: String(row.created_at),
    }));

    const ruleRows = this.db
      .prepare(
        'SELECT id, title, who, note, sort_order FROM home_rules WHERE home_id = ? ORDER BY sort_order ASC, created_at ASC',
      )
      .all(homeId);
    const rules: HomeRuleItem[] = ruleRows.map((row) => ({
      id: String(row.id),
      title: String(row.title),
      who: String(row.who ?? 'Wszyscy domownicy'),
      note: String(row.note ?? ''),
      sortOrder: Number(row.sort_order ?? 1),
    }));

    const checkRows = this.db
      .prepare(
        'SELECT week_start, task_id, zone_id, checked_by, checked_at FROM week_task_checks WHERE home_id = ? AND week_start = ?',
      )
      .all(homeId, currentMonday);
    const currentChecks: WeekTaskCheckItem[] = checkRows.map((row) => ({
      weekStart: String(row.week_start),
      taskId: String(row.task_id),
      zoneId: String(row.zone_id),
      checkedBy: String(row.checked_by),
      checkedAt: String(row.checked_at),
    }));

    const sigRows = this.db
      .prepare(
        'SELECT week_start, zone_id, user_id, signed_at, completed_count, total_count FROM week_signatures WHERE home_id = ? AND week_start = ?',
      )
      .all(homeId, currentMonday);
    const currentSignatures: WeekSignatureItem[] = sigRows.map((row) => ({
      weekStart: String(row.week_start),
      zoneId: String(row.zone_id),
      userId: String(row.user_id),
      signedAt: String(row.signed_at),
      completedCount: Number(row.completed_count),
      totalCount: Number(row.total_count),
    }));

    const cycleLength = getCycleLength(rotationOrder.length);
    const scheduleWeeks: WeekScheduleSnapshot[] = [];
    for (let offset = 0; offset <= 3; offset += 1) {
      const weekStart = addWeeks(currentMonday, offset);
      scheduleWeeks.push({
        weekStart,
        cycleWeek: getCycleWeekNumber(weekStart, settings.anchorWeekStart, rotationOrder.length),
        cycleLength,
        assignments: getWeekAssignments(weekStart, settings.anchorWeekStart, rotationOrder, zoneIds),
      });
    }

    const pastAssignmentRows = this.db
      .prepare(
        'SELECT week_start, zone_id, user_id FROM week_assignments WHERE home_id = ? AND week_start < ? ORDER BY week_start DESC',
      )
      .all(homeId, currentMonday);

    const pastWeeksMap = new Map<string, Record<ZoneId, string>>();
    for (const row of pastAssignmentRows) {
      const ws = String(row.week_start);
      const existing = pastWeeksMap.get(ws) ?? {};
      existing[String(row.zone_id)] = String(row.user_id);
      pastWeeksMap.set(ws, existing);
    }

    const pastSigRows = this.db
      .prepare(
        'SELECT week_start, zone_id, user_id, signed_at, completed_count, total_count FROM week_signatures WHERE home_id = ? AND week_start < ? ORDER BY week_start DESC',
      )
      .all(homeId, currentMonday);

    const pastChecksRows = this.db
      .prepare(
        'SELECT week_start, zone_id, COUNT(*) AS cnt FROM week_task_checks WHERE home_id = ? AND week_start < ? GROUP BY week_start, zone_id',
      )
      .all(homeId, currentMonday);

    const activeTaskCounts: Record<ZoneId, number> = {};
    for (const z of zoneIds) {
      activeTaskCounts[z] = tasks.filter((t) => t.zoneId === z).length;
    }

    const historyWeeks: HistoryWeekItem[] = Array.from(pastWeeksMap.entries()).map(
      ([weekStart, assignments]) => {
        const signatures: WeekSignatureItem[] = pastSigRows
          .filter((s) => String(s.week_start) === weekStart)
          .map((s) => ({
            weekStart: String(s.week_start),
            zoneId: String(s.zone_id),
            userId: String(s.user_id),
            signedAt: String(s.signed_at),
            completedCount: Number(s.completed_count),
            totalCount: Number(s.total_count),
          }));

        const checksCountByZone: Record<ZoneId, number> = {};
        const totalCountByZone: Record<ZoneId, number> = { ...activeTaskCounts };
        for (const z of Object.keys(assignments)) {
          checksCountByZone[z] = 0;
          if (!(z in totalCountByZone)) {
            totalCountByZone[z] = 0;
          }
        }

        for (const row of pastChecksRows) {
          if (String(row.week_start) === weekStart) {
            const z = String(row.zone_id);
            checksCountByZone[z] = Number(row.cnt);
          }
        }
        for (const sig of signatures) {
          checksCountByZone[sig.zoneId] = Math.max(checksCountByZone[sig.zoneId] ?? 0, sig.completedCount);
          totalCountByZone[sig.zoneId] = sig.totalCount;
        }

        return {
          weekStart,
          cycleWeek: getCycleWeekNumber(weekStart, settings.anchorWeekStart, rotationOrder.length),
          cycleLength,
          assignments,
          signatures,
          checksCountByZone,
          totalCountByZone,
        };
      },
    );

    const homeSummary: HomeSummary = {
      id: homeRow.id,
      name: homeRow.name,
      ...(currentUser.role === 'admin' ? { inviteCode: homeRow.inviteCode } : {}),
    };

    return {
      home: homeSummary,
      currentUser,
      currentWeekStart: currentMonday,
      settings,
      members,
      zones,
      tasks,
      personalTasks,
      rules,
      currentChecks,
      currentSignatures,
      scheduleWeeks,
      historyWeeks,
    };
  }

  updateHomeInfo(
    userId: string,
    payload: { name: string; inviteCode: string },
    now: Date = new Date(),
  ): void {
    const admin = this.requireHomeAdmin(userId);
    const cleanName = validateHomeName(payload.name);
    const cleanCode = validateInviteCode(payload.inviteCode);

    const duplicate = this.db
      .prepare('SELECT id FROM homes WHERE LOWER(trim(invite_code)) = LOWER(?) AND id != ?')
      .get(cleanCode, admin.homeId);
    if (duplicate) {
      throw new BadRequestError(`Kod "${cleanCode}" jest już zajęty przez inny dom.`);
    }

    this.db
      .prepare('UPDATE homes SET name = ?, invite_code = ?, updated_at = ? WHERE id = ?')
      .run(cleanName, cleanCode, now.toISOString(), admin.homeId);
  }

  createZone(
    userId: string,
    payload: { name: string; subtitle?: string; iconKey?: ZoneIconKey; accentColor?: string },
    now: Date = new Date(),
  ): ZoneItem {
    const admin = this.requireHomeAdmin(userId);
    const name = payload.name.trim();
    if (name.length < 2 || name.length > 50) {
      throw new BadRequestError('Nazwa strefy musi mieć od 2 do 50 znaków.');
    }
    const subtitle = (payload.subtitle ?? '').trim().slice(0, 120);
    const iconKey: ZoneIconKey =
      payload.iconKey && VALID_ZONE_ICONS.has(payload.iconKey) ? payload.iconKey : 'sparkles';
    const defaultColor =
      ZONE_ICON_OPTIONS.find((i) => i.key === iconKey)?.defaultColor ?? DEFAULT_THEME_COLORS.brandPrimary;
    const accentColor =
      payload.accentColor && /^#[0-9a-fA-F]{6}$/.test(payload.accentColor)
        ? payload.accentColor
        : defaultColor;

    const maxRow = this.db
      .prepare('SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM zones WHERE home_id = ?')
      .get(admin.homeId);
    const nextOrder = Number(maxRow?.max_order ?? 0) + 1;
    const id = crypto.randomUUID();

    this.db
      .prepare(
        'INSERT INTO zones (id, home_id, name, subtitle, icon_key, accent_color, sort_order, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)',
      )
      .run(id, admin.homeId, name, subtitle, iconKey, accentColor, nextOrder, now.toISOString());

    return {
      id,
      homeId: admin.homeId,
      name,
      subtitle,
      iconKey,
      accentColor,
      sortOrder: nextOrder,
    };
  }

  updateZone(
    userId: string,
    zoneId: ZoneId,
    payload: { name: string; subtitle?: string; iconKey?: ZoneIconKey; accentColor?: string },
  ): ZoneItem {
    const admin = this.requireHomeAdmin(userId);
    const row = this.db
      .prepare('SELECT id, home_id, sort_order, icon_key, accent_color FROM zones WHERE id = ? AND is_active = 1')
      .get(zoneId);
    if (!row || String(row.home_id) !== admin.homeId) {
      throw new NotFoundError('Nie znaleziono strefy w tym domu.');
    }

    const name = payload.name.trim();
    if (name.length < 2 || name.length > 50) {
      throw new BadRequestError('Nazwa strefy musi mieć od 2 do 50 znaków.');
    }
    const subtitle = (payload.subtitle ?? '').trim().slice(0, 120);
    const iconKey: ZoneIconKey =
      payload.iconKey && VALID_ZONE_ICONS.has(payload.iconKey)
        ? payload.iconKey
        : (String(row.icon_key) as ZoneIconKey);
    const accentColor =
      payload.accentColor && /^#[0-9a-fA-F]{6}$/.test(payload.accentColor)
        ? payload.accentColor
        : String(row.accent_color);

    this.db
      .prepare('UPDATE zones SET name = ?, subtitle = ?, icon_key = ?, accent_color = ? WHERE id = ?')
      .run(name, subtitle, iconKey, accentColor, zoneId);

    return {
      id: zoneId,
      homeId: admin.homeId,
      name,
      subtitle,
      iconKey,
      accentColor,
      sortOrder: Number(row.sort_order),
    };
  }

  deleteZone(userId: string, zoneId: ZoneId, now: Date = new Date()): void {
    const admin = this.requireHomeAdmin(userId);
    const row = this.db
      .prepare('SELECT id, home_id FROM zones WHERE id = ? AND is_active = 1')
      .get(zoneId);
    if (!row || String(row.home_id) !== admin.homeId) {
      throw new NotFoundError('Nie znaleziono strefy do usunięcia.');
    }

    const currentMonday = getWarsawMonday(now);
    this.db.prepare('UPDATE zones SET is_active = 0 WHERE id = ?').run(zoneId);
    this.db.prepare('UPDATE zone_tasks SET is_active = 0 WHERE zone_id = ?').run(zoneId);
    this.db
      .prepare('DELETE FROM week_assignments WHERE home_id = ? AND zone_id = ? AND week_start >= ?')
      .run(admin.homeId, zoneId, currentMonday);
    this.db
      .prepare('DELETE FROM week_task_checks WHERE home_id = ? AND zone_id = ? AND week_start = ?')
      .run(admin.homeId, zoneId, currentMonday);
    this.db
      .prepare('DELETE FROM week_signatures WHERE home_id = ? AND zone_id = ? AND week_start = ?')
      .run(admin.homeId, zoneId, currentMonday);
  }

  private getHomeRotationContext(userId: string, now: Date = new Date()): {
    user: MemberProfile;
    currentMonday: string;
    assignedZones: ZoneId[];
    activeZoneIds: ZoneId[];
  } {
    const user = this.getMemberOrThrow(userId);
    const currentMonday = getWarsawMonday(now);
    const rotationOrder = this.reconcileHomeRotationOrder(user.homeId, now);
    const homeRow = this.getHomeRowOrThrow(user.homeId);
    const zones = this.getHomeActiveZones(user.homeId);
    const activeZoneIds = zones.map((z) => z.id);

    this.syncUpcomingAssignments(
      user.homeId,
      currentMonday,
      homeRow.settings.anchorWeekStart,
      rotationOrder,
      activeZoneIds,
    );

    const assignedZones = getAssignedZonesForUser(
      user.id,
      currentMonday,
      homeRow.settings.anchorWeekStart,
      rotationOrder,
      activeZoneIds,
    );

    return { user, currentMonday, assignedZones, activeZoneIds };
  }

  toggleTaskCheck(userId: string, taskId: string, checked: boolean, now: Date = new Date()): void {
    const { user, currentMonday, assignedZones } = this.getHomeRotationContext(userId, now);
    const taskRow = this.db
      .prepare('SELECT id, home_id, zone_id, is_active FROM zone_tasks WHERE id = ?')
      .get(taskId);
    if (!taskRow || Number(taskRow.is_active) !== 1 || String(taskRow.home_id) !== user.homeId) {
      throw new NotFoundError('Nie znaleziono wskazanego zadania.');
    }

    const taskZone = String(taskRow.zone_id);
    if (!assignedZones.includes(taskZone)) {
      throw new ForbiddenError(
        'Możesz odhaczać zadania wyłącznie w strefie przypisanej Tobie na bieżący tydzień.',
      );
    }

    if (checked) {
      this.db
        .prepare(
          'INSERT OR REPLACE INTO week_task_checks (home_id, week_start, task_id, zone_id, checked_by, checked_at) VALUES (?, ?, ?, ?, ?, ?)',
        )
        .run(user.homeId, currentMonday, taskId, taskZone, user.id, now.toISOString());
    } else {
      this.db
        .prepare('DELETE FROM week_task_checks WHERE home_id = ? AND week_start = ? AND task_id = ?')
        .run(user.homeId, currentMonday, taskId);
      this.db
        .prepare('DELETE FROM week_signatures WHERE home_id = ? AND week_start = ? AND zone_id = ?')
        .run(user.homeId, currentMonday, taskZone);
    }
  }

  setAllZoneTasksChecked(userId: string, zoneId: ZoneId, checked: boolean, now: Date = new Date()): void {
    const { user, currentMonday, assignedZones, activeZoneIds } = this.getHomeRotationContext(userId, now);
    if (!activeZoneIds.includes(zoneId)) {
      throw new NotFoundError('Nie znaleziono wskazanej strefy w tym domu.');
    }
    if (!assignedZones.includes(zoneId)) {
      throw new ForbiddenError(
        'Możesz zaznaczać lub odznaczać zadania wyłącznie w strefie przypisanej Tobie na bieżący tydzień.',
      );
    }

    if (checked) {
      const taskRows = this.db
        .prepare('SELECT id FROM zone_tasks WHERE home_id = ? AND zone_id = ? AND is_active = 1')
        .all(user.homeId, zoneId);
      const insertCheck = this.db.prepare(
        'INSERT OR REPLACE INTO week_task_checks (home_id, week_start, task_id, zone_id, checked_by, checked_at) VALUES (?, ?, ?, ?, ?, ?)',
      );
      const checkedAt = now.toISOString();
      for (const row of taskRows) {
        insertCheck.run(user.homeId, currentMonday, String(row.id), zoneId, user.id, checkedAt);
      }
    } else {
      this.db
        .prepare('DELETE FROM week_task_checks WHERE home_id = ? AND week_start = ? AND zone_id = ?')
        .run(user.homeId, currentMonday, zoneId);
      this.db
        .prepare('DELETE FROM week_signatures WHERE home_id = ? AND week_start = ? AND zone_id = ?')
        .run(user.homeId, currentMonday, zoneId);
    }
  }

  signZoneWeek(userId: string, zoneId: ZoneId, signed: boolean, now: Date = new Date()): void {
    const { user, currentMonday, assignedZones, activeZoneIds } = this.getHomeRotationContext(userId, now);
    if (!activeZoneIds.includes(zoneId)) {
      throw new NotFoundError('Nie znaleziono wskazanej strefy w tym domu.');
    }
    if (!assignedZones.includes(zoneId)) {
      throw new ForbiddenError(
        'Możesz oznaczyć jako posprzątaną i podpisać wyłącznie własną strefę w bieżącym tygodniu.',
      );
    }

    if (!signed) {
      this.db
        .prepare('DELETE FROM week_signatures WHERE home_id = ? AND week_start = ? AND zone_id = ?')
        .run(user.homeId, currentMonday, zoneId);
      return;
    }

    const totalRow = this.db
      .prepare('SELECT COUNT(*) AS cnt FROM zone_tasks WHERE home_id = ? AND zone_id = ? AND is_active = 1')
      .get(user.homeId, zoneId);
    const totalCount = Number(totalRow?.cnt ?? 0);

    const checkedRow = this.db
      .prepare(
        `SELECT COUNT(*) AS cnt
         FROM week_task_checks c
         JOIN zone_tasks t ON t.id = c.task_id
         WHERE c.home_id = ? AND c.week_start = ? AND c.zone_id = ? AND t.is_active = 1`,
      )
      .get(user.homeId, currentMonday, zoneId);
    const completedCount = Number(checkedRow?.cnt ?? 0);

    if (totalCount === 0) {
      throw new BadRequestError('Dodaj najpierw przynajmniej jedno zadanie do tej strefy, zanim podpiszesz tydzień.');
    }
    if (completedCount < totalCount) {
      throw new BadRequestError(
        `Najpierw odhacz wszystkie zadania w swojej strefie (${completedCount}/${totalCount}), zanim podpiszesz tydzień.`,
      );
    }

    this.db
      .prepare(
        'INSERT OR REPLACE INTO week_signatures (home_id, week_start, zone_id, user_id, signed_at, completed_count, total_count) VALUES (?, ?, ?, ?, ?, ?, ?)',
      )
      .run(user.homeId, currentMonday, zoneId, user.id, now.toISOString(), completedCount, totalCount);
  }

  /**
   * Zadania w strefie może dodawać zarówno osoba mająca tę strefę w bieżącym tygodniu, jak i admin tego domu.
   */
  createZoneTask(userId: string, zoneId: ZoneId, rawTitle: string, now: Date = new Date()): ZoneTaskItem {
    const title = rawTitle.trim();
    if (title.length < 2 || title.length > 220) {
      throw new BadRequestError('Treść zadania musi mieć od 2 do 220 znaków.');
    }

    const { user, currentMonday, assignedZones, activeZoneIds } = this.getHomeRotationContext(userId, now);
    if (!activeZoneIds.includes(zoneId)) {
      throw new NotFoundError('Wybrana strefa nie istnieje w tym domu.');
    }

    const canManage = user.role === 'admin' || assignedZones.includes(zoneId);
    if (!canManage) {
      throw new ForbiddenError(
        'Zadania w tej strefie może dodawać wyłącznie przypisany do niej domownik lub administrator domu.',
      );
    }

    const maxRow = this.db
      .prepare('SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM zone_tasks WHERE home_id = ? AND zone_id = ?')
      .get(user.homeId, zoneId);
    const nextOrder = Number(maxRow?.max_order ?? 0) + 1;
    const id = crypto.randomUUID();
    const createdAt = now.toISOString();

    this.db
      .prepare(
        'INSERT INTO zone_tasks (id, home_id, zone_id, title, sort_order, created_by, is_active, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)',
      )
      .run(id, user.homeId, zoneId, title, nextOrder, user.id, createdAt);

    this.db
      .prepare('DELETE FROM week_signatures WHERE home_id = ? AND week_start = ? AND zone_id = ?')
      .run(user.homeId, currentMonday, zoneId);

    return {
      id,
      zoneId,
      title,
      sortOrder: nextOrder,
      createdBy: user.id,
    };
  }

  updateZoneTask(userId: string, taskId: string, rawTitle: string, now: Date = new Date()): ZoneTaskItem {
    const title = rawTitle.trim();
    if (title.length < 2 || title.length > 220) {
      throw new BadRequestError('Treść zadania musi mieć od 2 do 220 znaków.');
    }

    const { user, assignedZones } = this.getHomeRotationContext(userId, now);
    const row = this.db
      .prepare('SELECT id, home_id, zone_id, sort_order, created_by, is_active FROM zone_tasks WHERE id = ?')
      .get(taskId);
    if (!row || Number(row.is_active) !== 1 || String(row.home_id) !== user.homeId) {
      throw new NotFoundError('Nie znaleziono zadania do edycji.');
    }

    const zoneId = String(row.zone_id);
    const canManage = user.role === 'admin' || assignedZones.includes(zoneId);
    if (!canManage) {
      throw new ForbiddenError(
        'Zadania w tej strefie może edytować wyłącznie przypisany do niej domownik lub administrator domu.',
      );
    }

    this.db.prepare('UPDATE zone_tasks SET title = ? WHERE id = ?').run(title, taskId);
    return {
      id: taskId,
      zoneId,
      title,
      sortOrder: Number(row.sort_order),
      createdBy: row.created_by ? String(row.created_by) : null,
    };
  }

  deleteZoneTask(userId: string, taskId: string, now: Date = new Date()): void {
    const { user, currentMonday, assignedZones } = this.getHomeRotationContext(userId, now);
    const row = this.db
      .prepare('SELECT id, home_id, zone_id, is_active FROM zone_tasks WHERE id = ?')
      .get(taskId);
    if (!row || Number(row.is_active) !== 1 || String(row.home_id) !== user.homeId) {
      throw new NotFoundError('Nie znaleziono zadania do usunięcia.');
    }

    const zoneId = String(row.zone_id);
    const canManage = user.role === 'admin' || assignedZones.includes(zoneId);
    if (!canManage) {
      throw new ForbiddenError(
        'Zadania w tej strefie może usuwać wyłącznie przypisany do niej domownik lub administrator domu.',
      );
    }

    this.db.prepare('UPDATE zone_tasks SET is_active = 0 WHERE id = ?').run(taskId);
    this.db
      .prepare('DELETE FROM week_task_checks WHERE home_id = ? AND week_start = ? AND task_id = ?')
      .run(user.homeId, currentMonday, taskId);

    const remainingRow = this.db
      .prepare('SELECT COUNT(*) AS cnt FROM zone_tasks WHERE home_id = ? AND zone_id = ? AND is_active = 1')
      .get(user.homeId, zoneId);
    if (Number(remainingRow?.cnt ?? 0) === 0) {
      this.db
        .prepare('DELETE FROM week_signatures WHERE home_id = ? AND week_start = ? AND zone_id = ?')
        .run(user.homeId, currentMonday, zoneId);
    }
  }

  /**
   * Zadania indywidualne: domownik dodaje dla siebie, a admin domu może dodać sobie lub dowolnemu domownikowi.
   */
  createPersonalTask(
    userId: string,
    payload: { title: string; assignedUserId?: string },
    now: Date = new Date(),
  ): PersonalTaskItem {
    const actingUser = this.getMemberOrThrow(userId);
    const title = payload.title.trim();
    if (title.length < 2 || title.length > 220) {
      throw new BadRequestError('Treść zadania musi mieć od 2 do 220 znaków.');
    }

    const targetUserId = payload.assignedUserId?.trim() ? payload.assignedUserId.trim() : actingUser.id;
    if (targetUserId !== actingUser.id && actingUser.role !== 'admin') {
      throw new ForbiddenError('Tylko administrator domu może dodawać zadania innym domownikom.');
    }

    const targetRow = this.db
      .prepare('SELECT id, home_id FROM users WHERE id = ?')
      .get(targetUserId);
    if (!targetRow || String(targetRow.home_id) !== actingUser.homeId) {
      throw new NotFoundError('Wybrany domownik nie należy do tego domu.');
    }

    const id = crypto.randomUUID();
    const createdAt = now.toISOString();
    this.db
      .prepare(
        'INSERT INTO personal_tasks (id, home_id, assigned_user_id, created_by_user_id, title, is_checked, checked_at, created_at) VALUES (?, ?, ?, ?, ?, 0, NULL, ?)',
      )
      .run(id, actingUser.homeId, targetUserId, actingUser.id, title, createdAt);

    return {
      id,
      assignedUserId: targetUserId,
      createdByUserId: actingUser.id,
      title,
      isChecked: false,
      checkedAt: null,
      createdAt,
    };
  }

  togglePersonalTask(userId: string, taskId: string, checked: boolean, now: Date = new Date()): void {
    const actingUser = this.getMemberOrThrow(userId);
    const row = this.db
      .prepare('SELECT id, home_id, assigned_user_id FROM personal_tasks WHERE id = ?')
      .get(taskId);
    if (!row || String(row.home_id) !== actingUser.homeId) {
      throw new NotFoundError('Nie znaleziono zadania.');
    }

    if (String(row.assigned_user_id) !== actingUser.id && actingUser.role !== 'admin') {
      throw new ForbiddenError('Możesz odhaczać wyłącznie własne zadania.');
    }

    this.db
      .prepare('UPDATE personal_tasks SET is_checked = ?, checked_at = ? WHERE id = ?')
      .run(checked ? 1 : 0, checked ? now.toISOString() : null, taskId);
  }

  updatePersonalTask(userId: string, taskId: string, rawTitle: string): void {
    const actingUser = this.getMemberOrThrow(userId);
    const title = rawTitle.trim();
    if (title.length < 2 || title.length > 220) {
      throw new BadRequestError('Treść zadania musi mieć od 2 do 220 znaków.');
    }

    const row = this.db
      .prepare('SELECT id, home_id, assigned_user_id FROM personal_tasks WHERE id = ?')
      .get(taskId);
    if (!row || String(row.home_id) !== actingUser.homeId) {
      throw new NotFoundError('Nie znaleziono zadania do edycji.');
    }

    if (String(row.assigned_user_id) !== actingUser.id && actingUser.role !== 'admin') {
      throw new ForbiddenError('Nie masz uprawnień do edycji tego zadania.');
    }

    this.db.prepare('UPDATE personal_tasks SET title = ? WHERE id = ?').run(title, taskId);
  }

  deletePersonalTask(userId: string, taskId: string): void {
    const actingUser = this.getMemberOrThrow(userId);
    const row = this.db
      .prepare('SELECT id, home_id, assigned_user_id FROM personal_tasks WHERE id = ?')
      .get(taskId);
    if (!row || String(row.home_id) !== actingUser.homeId) {
      throw new NotFoundError('Nie znaleziono zadania do usunięcia.');
    }

    if (String(row.assigned_user_id) !== actingUser.id && actingUser.role !== 'admin') {
      throw new ForbiddenError('Nie masz uprawnień do usunięcia tego zadania.');
    }

    this.db.prepare('DELETE FROM personal_tasks WHERE id = ?').run(taskId);
  }

  createHomeRule(
    userId: string,
    payload: { title: string; who?: string; note?: string },
    now: Date = new Date(),
  ): HomeRuleItem {
    const admin = this.requireHomeAdmin(userId);
    const title = payload.title.trim();
    if (title.length < 2 || title.length > 160) {
      throw new BadRequestError('Treść zasady musi mieć od 2 do 160 znaków.');
    }
    const who = (payload.who ?? '').trim() || 'Wszyscy domownicy';
    const note = (payload.note ?? '').trim().slice(0, 200);

    const maxRow = this.db
      .prepare('SELECT COALESCE(MAX(sort_order), 0) AS max_order FROM home_rules WHERE home_id = ?')
      .get(admin.homeId);
    const nextOrder = Number(maxRow?.max_order ?? 0) + 1;
    const id = crypto.randomUUID();

    this.db
      .prepare(
        'INSERT INTO home_rules (id, home_id, title, who, note, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      )
      .run(id, admin.homeId, title, who, note, nextOrder, now.toISOString());

    return { id, title, who, note, sortOrder: nextOrder };
  }

  deleteHomeRule(userId: string, ruleId: string): void {
    const admin = this.requireHomeAdmin(userId);
    const row = this.db
      .prepare('SELECT id, home_id FROM home_rules WHERE id = ?')
      .get(ruleId);
    if (!row || String(row.home_id) !== admin.homeId) {
      throw new NotFoundError('Nie znaleziono zasady do usunięcia.');
    }
    this.db.prepare('DELETE FROM home_rules WHERE id = ?').run(ruleId);
  }

  updateRotationSettings(
    userId: string,
    anchorDateInput: string,
    rotationOrder: string[],
    now: Date = new Date(),
  ): RotationSettings {
    const admin = this.requireHomeAdmin(userId);
    const normalizedAnchor = normalizeToMonday(anchorDateInput);
    const participatingMembers = this.getHomeMembers(admin.homeId).filter((m) => m.participatesInRotation);
    const validIds = new Set(participatingMembers.map((p) => p.id));

    if (
      rotationOrder.length !== validIds.size ||
      new Set(rotationOrder).size !== validIds.size ||
      rotationOrder.some((id) => !validIds.has(id))
    ) {
      throw new BadRequestError(
        'Kolejność rotacji musi zawierać wszystkich domowników biorących udział w sprzątaniu, bez powtórzeń.',
      );
    }

    const updatedAt = now.toISOString();
    this.db
      .prepare('UPDATE homes SET anchor_week_start = ?, rotation_order = ?, updated_at = ? WHERE id = ?')
      .run(normalizedAnchor, JSON.stringify(rotationOrder), updatedAt, admin.homeId);

    const currentMonday = getWarsawMonday(now);
    const homeRow = this.getHomeRowOrThrow(admin.homeId);
    const zones = this.getHomeActiveZones(admin.homeId);
    this.syncUpcomingAssignments(
      admin.homeId,
      currentMonday,
      normalizedAnchor,
      rotationOrder,
      zones.map((z) => z.id),
    );

    return {
      anchorWeekStart: normalizedAnchor,
      rotationOrder: [...rotationOrder],
      themeColors: homeRow.settings.themeColors,
      updatedAt,
    };
  }

  updateThemeColors(userId: string, colors: Partial<ThemeColors>, now: Date = new Date()): RotationSettings {
    const admin = this.requireHomeAdmin(userId);
    const hexRegex = /^#[0-9a-fA-F]{6}$/;
    const current = this.getHomeRowOrThrow(admin.homeId).settings.themeColors;
    const next: ThemeColors = {
      brandPrimary: colors.brandPrimary ?? current.brandPrimary,
      secondaryAccent: colors.secondaryAccent ?? current.secondaryAccent,
      tertiaryAccent: colors.tertiaryAccent ?? current.tertiaryAccent,
    };

    for (const val of Object.values(next)) {
      if (!hexRegex.test(val)) {
        throw new BadRequestError('Nieprawidłowy format koloru (wymagany zapis HEX, np. #b84a39).');
      }
    }

    this.db
      .prepare('UPDATE homes SET theme_colors = ?, updated_at = ? WHERE id = ?')
      .run(JSON.stringify(next), now.toISOString(), admin.homeId);

    return this.getHomeRowOrThrow(admin.homeId).settings;
  }

  adminCreateMember(
    adminUserId: string,
    payload: AdminCreateMemberPayload,
    now: Date = new Date(),
  ): MemberProfile {
    const admin = this.requireHomeAdmin(adminUserId);
    const cleanUsername = validateUsername(payload.username);
    const cleanName = validateDisplayName(payload.displayName);
    const cleanPassword = validatePassword(payload.password);

    const duplicate = this.db
      .prepare('SELECT id FROM users WHERE LOWER(trim(username)) = ?')
      .get(cleanUsername);
    if (duplicate) {
      throw new BadRequestError(`Login "${cleanUsername}" jest już zajęty.`);
    }

    const existingCount = this.getHomeMembers(admin.homeId).length;
    const fallbackAvatar = AVATAR_OPTIONS[existingCount % AVATAR_OPTIONS.length].key;
    const { avatarKey, accentColor } = pickAvatarMeta(payload.avatarKey ?? fallbackAvatar);
    const role: UserRole = payload.role === 'admin' ? 'admin' : 'member';
    const participates = payload.participatesInRotation !== false;
    const userId = crypto.randomUUID();

    this.db
      .prepare(
        'INSERT INTO users (id, home_id, username, password_hash, display_name, role, participates_in_rotation, avatar_key, accent_color, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      )
      .run(
        userId,
        admin.homeId,
        cleanUsername,
        hashPassword(cleanPassword),
        cleanName,
        role,
        participates ? 1 : 0,
        avatarKey,
        accentColor,
        now.toISOString(),
      );

    this.reconcileHomeRotationOrder(admin.homeId, now);
    return this.getMemberOrThrow(userId);
  }

  adminUpdateMember(
    adminUserId: string,
    targetUserId: string,
    payload: AdminUpdateMemberPayload,
    now: Date = new Date(),
  ): MemberProfile {
    const admin = this.requireHomeAdmin(adminUserId);
    const existingRow = this.db
      .prepare(
        'SELECT id, home_id, role, participates_in_rotation, avatar_key, accent_color FROM users WHERE id = ?',
      )
      .get(targetUserId);
    if (!existingRow || String(existingRow.home_id) !== admin.homeId) {
      throw new NotFoundError('Wybrane konto nie należy do tego domu.');
    }

    const cleanUsername = validateUsername(payload.username);
    const cleanName = validateDisplayName(payload.displayName);

    const duplicate = this.db
      .prepare('SELECT id FROM users WHERE LOWER(trim(username)) = ? AND id != ?')
      .get(cleanUsername, targetUserId);
    if (duplicate) {
      throw new BadRequestError(`Login "${cleanUsername}" jest już zajęty przez inne konto.`);
    }

    const nextRole: UserRole =
      payload.role === 'admin' || payload.role === 'member'
        ? payload.role
        : (String(existingRow.role) as UserRole);

    if (String(existingRow.role) === 'admin' && nextRole !== 'admin') {
      const adminsCount = this.getHomeMembers(admin.homeId).filter((m) => m.role === 'admin').length;
      if (adminsCount <= 1) {
        throw new BadRequestError('W domu musi pozostać co najmniej jeden administrator.');
      }
    }

    const nextParticipates =
      typeof payload.participatesInRotation === 'boolean'
        ? payload.participatesInRotation
        : Number(existingRow.participates_in_rotation ?? 1) === 1;

    const { avatarKey, accentColor } = payload.avatarKey
      ? pickAvatarMeta(payload.avatarKey)
      : {
          avatarKey: String(existingRow.avatar_key) as AvatarKey,
          accentColor: String(existingRow.accent_color),
        };

    if (payload.newPassword && payload.newPassword.trim().length > 0) {
      const cleanPass = validatePassword(payload.newPassword);
      this.db
        .prepare(
          'UPDATE users SET username = ?, display_name = ?, password_hash = ?, role = ?, participates_in_rotation = ?, avatar_key = ?, accent_color = ? WHERE id = ?',
        )
        .run(
          cleanUsername,
          cleanName,
          hashPassword(cleanPass),
          nextRole,
          nextParticipates ? 1 : 0,
          avatarKey,
          accentColor,
          targetUserId,
        );
    } else {
      this.db
        .prepare(
          'UPDATE users SET username = ?, display_name = ?, role = ?, participates_in_rotation = ?, avatar_key = ?, accent_color = ? WHERE id = ?',
        )
        .run(
          cleanUsername,
          cleanName,
          nextRole,
          nextParticipates ? 1 : 0,
          avatarKey,
          accentColor,
          targetUserId,
        );
    }

    this.reconcileHomeRotationOrder(admin.homeId, now);
    return this.getMemberOrThrow(targetUserId);
  }

  adminDeleteMember(adminUserId: string, targetUserId: string, now: Date = new Date()): void {
    const admin = this.requireHomeAdmin(adminUserId);
    if (admin.id === targetUserId) {
      throw new BadRequestError('Nie możesz usunąć własnego konta, będąc zalogowanym jako administrator.');
    }

    const existingRow = this.db
      .prepare('SELECT id, home_id, role FROM users WHERE id = ?')
      .get(targetUserId);
    if (!existingRow || String(existingRow.home_id) !== admin.homeId) {
      throw new NotFoundError('Wybrane konto nie należy do tego domu.');
    }

    this.db.prepare('DELETE FROM users WHERE id = ?').run(targetUserId);
    this.reconcileHomeRotationOrder(admin.homeId, now);
  }
}
