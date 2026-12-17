import type { IncomingMessage, ServerResponse } from 'node:http';
import type {
  AdminCreateMemberPayload,
  AdminUpdateMemberPayload,
  CreateHomePayload,
  JoinHomePayload,
} from '../src/lib/backend/types.ts';
import type { ZoneId } from '../src/shared/rotation.ts';
import type { ThemeColors, ZoneIconKey } from '../src/shared/seedData.ts';
import {
  BadRequestError,
  HttpError,
  KlinerekDatabase,
  UnauthorizedError,
} from './db.ts';

const SESSION_COOKIE_NAME = 'klinerek_domy_session';
const MAX_BODY_BYTES = 64 * 1024;

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      cookies[key] = decodeURIComponent(val);
    }
  }
  return cookies;
}

function sendJson(
  res: ServerResponse,
  status: number,
  payload: unknown,
  extraHeaders?: Record<string, string | string[]>,
): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  res.end(body);
}

async function readJsonBody<T = Record<string, unknown>>(req: IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > MAX_BODY_BYTES) {
      throw new BadRequestError('Przekroczono maksymalny rozmiar żądania.');
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) {
    return {} as T;
  }
  try {
    return JSON.parse(raw) as T;
  } catch {
    throw new BadRequestError('Nieprawidłowy format danych JSON.');
  }
}

interface SseClientEntry {
  res: ServerResponse;
  homeId: string;
}

export class KlinerekApiRouter {
  private readonly db: KlinerekDatabase;
  private readonly sseClients = new Set<SseClientEntry>();

  constructor(db?: KlinerekDatabase) {
    this.db = db ?? new KlinerekDatabase();
  }

  getDatabase(): KlinerekDatabase {
    return this.db;
  }

  broadcastSync(homeId: string, reason: string): void {
    const payload = `event: sync\ndata: ${JSON.stringify({ reason, at: new Date().toISOString() })}\n\n`;
    for (const entry of this.sseClients) {
      if (entry.homeId !== homeId) continue;
      try {
        entry.res.write(payload);
      } catch {
        this.sseClients.delete(entry);
      }
    }
  }

  private getSessionId(req: IncomingMessage): string | undefined {
    const cookies = parseCookies(req.headers.cookie);
    return cookies[SESSION_COOKIE_NAME];
  }

  private makeSessionCookie(sessionId: string): string {
    return `${SESSION_COOKIE_NAME}=${encodeURIComponent(sessionId)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${30 * 24 * 60 * 60}`;
  }

  private requireUser(req: IncomingMessage) {
    const sessionId = this.getSessionId(req);
    const user = this.db.getUserBySession(sessionId);
    if (!user) {
      throw new UnauthorizedError('Sesja wygasła lub nie jesteś zalogowany(-a).');
    }
    return { sessionId: sessionId!, user };
  }

  async handle(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
    const urlStr = req.url ?? '/';
    const url = new URL(urlStr, 'http://localhost');
    if (!url.pathname.startsWith('/api/')) {
      return false;
    }

    const method = (req.method ?? 'GET').toUpperCase();

    try {
      if (method === 'GET' && url.pathname === '/api/health') {
        sendJson(res, 200, { ok: true, mode: 'sqlite' });
        return true;
      }

      if (method === 'POST' && url.pathname === '/api/homes/create') {
        const body = await readJsonBody<Partial<CreateHomePayload>>(req);
        if (!body.homeName || !body.username || !body.displayName || !body.password) {
          throw new BadRequestError('Wypełnij nazwę domu, login, imię oraz hasło.');
        }
        const { sessionId, user } = this.db.createHome({
          homeName: body.homeName,
          inviteCode: body.inviteCode,
          username: body.username,
          displayName: body.displayName,
          password: body.password,
          avatarKey: body.avatarKey,
          participatesInRotation: body.participatesInRotation,
          createStarterEmptyZones: body.createStarterEmptyZones,
        });
        sendJson(
          res,
          201,
          { user, state: this.db.getAppState(user.id) },
          { 'Set-Cookie': this.makeSessionCookie(sessionId) },
        );
        return true;
      }

      if (method === 'POST' && url.pathname === '/api/homes/join') {
        const body = await readJsonBody<Partial<JoinHomePayload>>(req);
        if (!body.inviteCode || !body.username || !body.displayName || !body.password) {
          throw new BadRequestError('Podaj kod domu, login, imię oraz hasło.');
        }
        const { sessionId, user, homeId } = this.db.joinHome({
          inviteCode: body.inviteCode,
          username: body.username,
          displayName: body.displayName,
          password: body.password,
          avatarKey: body.avatarKey,
        });
        const state = this.db.getAppState(user.id);
        this.broadcastSync(homeId, 'member-joined');
        sendJson(res, 201, { user, state }, { 'Set-Cookie': this.makeSessionCookie(sessionId) });
        return true;
      }

      if (method === 'POST' && url.pathname === '/api/auth/login') {
        const body = await readJsonBody<{ username?: string; password?: string }>(req);
        if (!body.username || !body.password) {
          throw new BadRequestError('Podaj login oraz hasło.');
        }
        const { sessionId, user } = this.db.login(body.username, body.password);
        sendJson(
          res,
          200,
          { user, state: this.db.getAppState(user.id) },
          { 'Set-Cookie': this.makeSessionCookie(sessionId) },
        );
        return true;
      }

      if (method === 'POST' && url.pathname === '/api/auth/logout') {
        const sessionId = this.getSessionId(req);
        if (sessionId) {
          this.db.logout(sessionId);
        }
        const expiredCookie = `${SESSION_COOKIE_NAME}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`;
        sendJson(res, 200, { ok: true }, { 'Set-Cookie': expiredCookie });
        return true;
      }

      if (method === 'GET' && url.pathname === '/api/auth/me') {
        const { user } = this.requireUser(req);
        sendJson(res, 200, { user });
        return true;
      }

      if (method === 'GET' && url.pathname === '/api/state') {
        const { user } = this.requireUser(req);
        sendJson(res, 200, this.db.getAppState(user.id));
        return true;
      }

      if (method === 'GET' && url.pathname === '/api/events') {
        const { user } = this.requireUser(req);
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
        });
        res.write(`event: connected\ndata: ${JSON.stringify({ ok: true })}\n\n`);
        const entry: SseClientEntry = { res, homeId: user.homeId };
        this.sseClients.add(entry);

        const heartbeat = setInterval(() => {
          try {
            res.write(': keepalive\n\n');
          } catch {
            clearInterval(heartbeat);
            this.sseClients.delete(entry);
          }
        }, 20000);

        req.on('close', () => {
          clearInterval(heartbeat);
          this.sseClients.delete(entry);
        });
        return true;
      }

      if (method === 'PUT' && url.pathname === '/api/home/info') {
        const { user } = this.requireUser(req);
        const body = await readJsonBody<{ name?: string; inviteCode?: string }>(req);
        if (typeof body.name !== 'string' || typeof body.inviteCode !== 'string') {
          throw new BadRequestError('Wymagane pola: name oraz inviteCode.');
        }
        this.db.updateHomeInfo(user.id, { name: body.name, inviteCode: body.inviteCode });
        const state = this.db.getAppState(user.id);
        this.broadcastSync(user.homeId, 'home-info');
        sendJson(res, 200, state);
        return true;
      }

      if (method === 'POST' && url.pathname === '/api/zones') {
        const { user } = this.requireUser(req);
        const body = await readJsonBody<{
          name?: string;
          subtitle?: string;
          iconKey?: ZoneIconKey;
          accentColor?: string;
        }>(req);
        if (typeof body.name !== 'string') {
          throw new BadRequestError('Wymagana nazwa strefy.');
        }
        this.db.createZone(user.id, {
          name: body.name,
          subtitle: body.subtitle,
          iconKey: body.iconKey,
          accentColor: body.accentColor,
        });
        const state = this.db.getAppState(user.id);
        this.broadcastSync(user.homeId, 'zone-create');
        sendJson(res, 201, state);
        return true;
      }

      if (method === 'PUT' && url.pathname.startsWith('/api/zones/')) {
        const { user } = this.requireUser(req);
        const zoneId = decodeURIComponent(url.pathname.slice('/api/zones/'.length));
        const body = await readJsonBody<{
          name?: string;
          subtitle?: string;
          iconKey?: ZoneIconKey;
          accentColor?: string;
        }>(req);
        if (!zoneId || typeof body.name !== 'string') {
          throw new BadRequestError('Wymagana nazwa strefy.');
        }
        this.db.updateZone(user.id, zoneId, {
          name: body.name,
          subtitle: body.subtitle,
          iconKey: body.iconKey,
          accentColor: body.accentColor,
        });
        const state = this.db.getAppState(user.id);
        this.broadcastSync(user.homeId, 'zone-update');
        sendJson(res, 200, state);
        return true;
      }

      if (
        method === 'DELETE' &&
        url.pathname.startsWith('/api/zones/') &&
        url.pathname !== '/api/zones/check-all' &&
        url.pathname !== '/api/zones/sign'
      ) {
        const { user } = this.requireUser(req);
        const zoneId = decodeURIComponent(url.pathname.slice('/api/zones/'.length));
        if (!zoneId) {
          throw new BadRequestError('Brak identyfikatora strefy.');
        }
        this.db.deleteZone(user.id, zoneId);
        const state = this.db.getAppState(user.id);
        this.broadcastSync(user.homeId, 'zone-delete');
        sendJson(res, 200, state);
        return true;
      }

      if (method === 'POST' && url.pathname === '/api/tasks/toggle') {
        const { user } = this.requireUser(req);
        const body = await readJsonBody<{ taskId?: string; checked?: boolean }>(req);
        if (!body.taskId || typeof body.checked !== 'boolean') {
          throw new BadRequestError('Wymagane pola: taskId oraz checked.');
        }
        this.db.toggleTaskCheck(user.id, body.taskId, body.checked);
        const state = this.db.getAppState(user.id);
        this.broadcastSync(user.homeId, 'task-toggle');
        sendJson(res, 200, state);
        return true;
      }

      if (method === 'POST' && url.pathname === '/api/zones/check-all') {
        const { user } = this.requireUser(req);
        const body = await readJsonBody<{ zoneId?: ZoneId; checked?: boolean }>(req);
        if (!body.zoneId || typeof body.checked !== 'boolean') {
          throw new BadRequestError('Wymagane pola: zoneId oraz checked.');
        }
        this.db.setAllZoneTasksChecked(user.id, body.zoneId, body.checked);
        const state = this.db.getAppState(user.id);
        this.broadcastSync(user.homeId, 'zone-check-all');
        sendJson(res, 200, state);
        return true;
      }

      if (method === 'POST' && url.pathname === '/api/zones/sign') {
        const { user } = this.requireUser(req);
        const body = await readJsonBody<{ zoneId?: ZoneId; signed?: boolean }>(req);
        if (!body.zoneId || typeof body.signed !== 'boolean') {
          throw new BadRequestError('Wymagane pola: zoneId oraz signed.');
        }
        this.db.signZoneWeek(user.id, body.zoneId, body.signed);
        const state = this.db.getAppState(user.id);
        this.broadcastSync(user.homeId, 'zone-sign');
        sendJson(res, 200, state);
        return true;
      }

      if (method === 'POST' && url.pathname === '/api/zone-tasks') {
        const { user } = this.requireUser(req);
        const body = await readJsonBody<{ zoneId?: ZoneId; title?: string }>(req);
        if (!body.zoneId || typeof body.title !== 'string') {
          throw new BadRequestError('Wymagane pola: zoneId oraz title.');
        }
        this.db.createZoneTask(user.id, body.zoneId, body.title);
        const state = this.db.getAppState(user.id);
        this.broadcastSync(user.homeId, 'task-create');
        sendJson(res, 201, state);
        return true;
      }

      if (method === 'PATCH' && url.pathname.startsWith('/api/zone-tasks/')) {
        const { user } = this.requireUser(req);
        const taskId = decodeURIComponent(url.pathname.slice('/api/zone-tasks/'.length));
        const body = await readJsonBody<{ title?: string }>(req);
        if (!taskId || typeof body.title !== 'string') {
          throw new BadRequestError('Wymagane pole: title.');
        }
        this.db.updateZoneTask(user.id, taskId, body.title);
        const state = this.db.getAppState(user.id);
        this.broadcastSync(user.homeId, 'task-update');
        sendJson(res, 200, state);
        return true;
      }

      if (method === 'DELETE' && url.pathname.startsWith('/api/zone-tasks/')) {
        const { user } = this.requireUser(req);
        const taskId = decodeURIComponent(url.pathname.slice('/api/zone-tasks/'.length));
        if (!taskId) {
          throw new BadRequestError('Brak identyfikatora zadania.');
        }
        this.db.deleteZoneTask(user.id, taskId);
        const state = this.db.getAppState(user.id);
        this.broadcastSync(user.homeId, 'task-delete');
        sendJson(res, 200, state);
        return true;
      }

      if (method === 'POST' && url.pathname === '/api/personal-tasks') {
        const { user } = this.requireUser(req);
        const body = await readJsonBody<{ title?: string; assignedUserId?: string }>(req);
        if (typeof body.title !== 'string') {
          throw new BadRequestError('Wymagana treść zadania.');
        }
        this.db.createPersonalTask(user.id, {
          title: body.title,
          assignedUserId: body.assignedUserId,
        });
        const state = this.db.getAppState(user.id);
        this.broadcastSync(user.homeId, 'personal-task-create');
        sendJson(res, 201, state);
        return true;
      }

      if (method === 'POST' && url.pathname === '/api/personal-tasks/toggle') {
        const { user } = this.requireUser(req);
        const body = await readJsonBody<{ taskId?: string; checked?: boolean }>(req);
        if (!body.taskId || typeof body.checked !== 'boolean') {
          throw new BadRequestError('Wymagane pola: taskId oraz checked.');
        }
        this.db.togglePersonalTask(user.id, body.taskId, body.checked);
        const state = this.db.getAppState(user.id);
        this.broadcastSync(user.homeId, 'personal-task-toggle');
        sendJson(res, 200, state);
        return true;
      }

      if (method === 'PATCH' && url.pathname.startsWith('/api/personal-tasks/')) {
        const { user } = this.requireUser(req);
        const taskId = decodeURIComponent(url.pathname.slice('/api/personal-tasks/'.length));
        const body = await readJsonBody<{ title?: string }>(req);
        if (!taskId || typeof body.title !== 'string') {
          throw new BadRequestError('Wymagane pole: title.');
        }
        this.db.updatePersonalTask(user.id, taskId, body.title);
        const state = this.db.getAppState(user.id);
        this.broadcastSync(user.homeId, 'personal-task-update');
        sendJson(res, 200, state);
        return true;
      }

      if (method === 'DELETE' && url.pathname.startsWith('/api/personal-tasks/')) {
        const { user } = this.requireUser(req);
        const taskId = decodeURIComponent(url.pathname.slice('/api/personal-tasks/'.length));
        if (!taskId) {
          throw new BadRequestError('Brak identyfikatora zadania.');
        }
        this.db.deletePersonalTask(user.id, taskId);
        const state = this.db.getAppState(user.id);
        this.broadcastSync(user.homeId, 'personal-task-delete');
        sendJson(res, 200, state);
        return true;
      }

      if (method === 'POST' && url.pathname === '/api/home-rules') {
        const { user } = this.requireUser(req);
        const body = await readJsonBody<{ title?: string; who?: string; note?: string }>(req);
        if (typeof body.title !== 'string') {
          throw new BadRequestError('Wymagana treść zasady.');
        }
        this.db.createHomeRule(user.id, {
          title: body.title,
          who: body.who,
          note: body.note,
        });
        const state = this.db.getAppState(user.id);
        this.broadcastSync(user.homeId, 'rule-create');
        sendJson(res, 201, state);
        return true;
      }

      if (method === 'DELETE' && url.pathname.startsWith('/api/home-rules/')) {
        const { user } = this.requireUser(req);
        const ruleId = decodeURIComponent(url.pathname.slice('/api/home-rules/'.length));
        if (!ruleId) {
          throw new BadRequestError('Brak identyfikatora zasady.');
        }
        this.db.deleteHomeRule(user.id, ruleId);
        const state = this.db.getAppState(user.id);
        this.broadcastSync(user.homeId, 'rule-delete');
        sendJson(res, 200, state);
        return true;
      }

      if (method === 'PUT' && url.pathname === '/api/settings/rotation') {
        const { user } = this.requireUser(req);
        const body = await readJsonBody<{ anchorWeekStart?: string; rotationOrder?: string[] }>(req);
        if (!body.anchorWeekStart || !Array.isArray(body.rotationOrder)) {
          throw new BadRequestError('Wymagane pola: anchorWeekStart oraz rotationOrder.');
        }
        this.db.updateRotationSettings(user.id, body.anchorWeekStart, body.rotationOrder);
        const state = this.db.getAppState(user.id);
        this.broadcastSync(user.homeId, 'settings-rotation');
        sendJson(res, 200, state);
        return true;
      }

      if (method === 'PUT' && url.pathname === '/api/settings/theme') {
        const { user } = this.requireUser(req);
        const body = await readJsonBody<{ themeColors?: Partial<ThemeColors> }>(req);
        if (!body.themeColors || typeof body.themeColors !== 'object') {
          throw new BadRequestError('Wymagane pole: themeColors.');
        }
        this.db.updateThemeColors(user.id, body.themeColors);
        const state = this.db.getAppState(user.id);
        this.broadcastSync(user.homeId, 'settings-theme');
        sendJson(res, 200, state);
        return true;
      }

      if (method === 'POST' && url.pathname === '/api/admin/users') {
        const { user } = this.requireUser(req);
        const body = await readJsonBody<Partial<AdminCreateMemberPayload>>(req);
        if (!body.username || !body.displayName || !body.password) {
          throw new BadRequestError('Podaj login, imię oraz hasło nowego domownika.');
        }
        this.db.adminCreateMember(user.id, {
          username: body.username,
          displayName: body.displayName,
          password: body.password,
          role: body.role,
          participatesInRotation: body.participatesInRotation,
          avatarKey: body.avatarKey,
        });
        const state = this.db.getAppState(user.id);
        this.broadcastSync(user.homeId, 'admin-user-create');
        sendJson(res, 201, state);
        return true;
      }

      if (method === 'PUT' && url.pathname.startsWith('/api/admin/users/')) {
        const { user } = this.requireUser(req);
        const targetUserId = decodeURIComponent(url.pathname.slice('/api/admin/users/'.length));
        const body = await readJsonBody<Partial<AdminUpdateMemberPayload>>(req);
        if (!targetUserId || typeof body.username !== 'string' || typeof body.displayName !== 'string') {
          throw new BadRequestError('Wymagane pola: username oraz displayName.');
        }
        this.db.adminUpdateMember(user.id, targetUserId, {
          username: body.username,
          displayName: body.displayName,
          newPassword: body.newPassword,
          role: body.role,
          participatesInRotation: body.participatesInRotation,
          avatarKey: body.avatarKey,
        });
        const state = this.db.getAppState(user.id);
        this.broadcastSync(user.homeId, 'admin-user-update');
        sendJson(res, 200, state);
        return true;
      }

      if (method === 'DELETE' && url.pathname.startsWith('/api/admin/users/')) {
        const { user } = this.requireUser(req);
        const targetUserId = decodeURIComponent(url.pathname.slice('/api/admin/users/'.length));
        if (!targetUserId) {
          throw new BadRequestError('Brak identyfikatora użytkownika.');
        }
        this.db.adminDeleteMember(user.id, targetUserId);
        const state = this.db.getAppState(user.id);
        this.broadcastSync(user.homeId, 'admin-user-delete');
        sendJson(res, 200, state);
        return true;
      }

      sendJson(res, 404, { error: 'Nie znaleziono endpointu API.' });
      return true;
    } catch (error) {
      if (error instanceof HttpError) {
        sendJson(res, error.status, { error: error.message });
        return true;
      }
      const message = error instanceof Error ? error.message : 'Wewnętrzny błąd serwera.';
      sendJson(res, 500, { error: message });
      return true;
    }
  }
}
