import type { ZoneId } from '../../shared/rotation.ts';
import type { ThemeColors, ZoneIconKey } from '../../shared/seedData.ts';
import type {
  AdminCreateMemberPayload,
  AdminUpdateMemberPayload,
  AppStatePayload,
  BackendClient,
  CreateHomePayload,
  JoinHomePayload,
} from './types.ts';

async function apiRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers ?? {}),
    },
    ...options,
  });

  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(data.error ?? `Błąd żądania (${res.status})`);
  }
  return data;
}

export class ApiSqliteBackendAdapter implements BackendClient {
  readonly modeName = 'sqlite' as const;

  async getCurrentState(): Promise<AppStatePayload | null> {
    const res = await fetch('/api/state', {
      credentials: 'include',
      cache: 'no-store',
    });
    if (res.status === 401) {
      return null;
    }
    const data = (await res.json().catch(() => ({}))) as AppStatePayload & { error?: string };
    if (!res.ok) {
      throw new Error(data.error ?? 'Nie udało się pobrać stanu z bazy danych.');
    }
    return data;
  }

  async login(username: string, password: string): Promise<AppStatePayload> {
    const data = await apiRequest<{ state: AppStatePayload }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    return data.state;
  }

  async createHome(payload: CreateHomePayload): Promise<AppStatePayload> {
    const data = await apiRequest<{ state: AppStatePayload }>('/api/homes/create', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return data.state;
  }

  async joinHome(payload: JoinHomePayload): Promise<AppStatePayload> {
    const data = await apiRequest<{ state: AppStatePayload }>('/api/homes/join', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return data.state;
  }

  async logout(): Promise<void> {
    await apiRequest('/api/auth/logout', { method: 'POST' });
  }

  async updateHomeInfo(payload: { name: string; inviteCode: string }): Promise<AppStatePayload> {
    return apiRequest<AppStatePayload>('/api/home/info', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  async createZone(payload: {
    name: string;
    subtitle?: string;
    iconKey?: ZoneIconKey;
    accentColor?: string;
  }): Promise<AppStatePayload> {
    return apiRequest<AppStatePayload>('/api/zones', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async updateZone(
    zoneId: ZoneId,
    payload: {
      name: string;
      subtitle?: string;
      iconKey?: ZoneIconKey;
      accentColor?: string;
    },
  ): Promise<AppStatePayload> {
    return apiRequest<AppStatePayload>(`/api/zones/${encodeURIComponent(zoneId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  async deleteZone(zoneId: ZoneId): Promise<AppStatePayload> {
    return apiRequest<AppStatePayload>(`/api/zones/${encodeURIComponent(zoneId)}`, {
      method: 'DELETE',
    });
  }

  async toggleTask(taskId: string, checked: boolean): Promise<AppStatePayload> {
    return apiRequest<AppStatePayload>('/api/tasks/toggle', {
      method: 'POST',
      body: JSON.stringify({ taskId, checked }),
    });
  }

  async setAllZoneTasksChecked(zoneId: ZoneId, checked: boolean): Promise<AppStatePayload> {
    return apiRequest<AppStatePayload>('/api/zones/check-all', {
      method: 'POST',
      body: JSON.stringify({ zoneId, checked }),
    });
  }

  async signZone(zoneId: ZoneId, signed: boolean): Promise<AppStatePayload> {
    return apiRequest<AppStatePayload>('/api/zones/sign', {
      method: 'POST',
      body: JSON.stringify({ zoneId, signed }),
    });
  }

  async createZoneTask(zoneId: ZoneId, title: string): Promise<AppStatePayload> {
    return apiRequest<AppStatePayload>('/api/zone-tasks', {
      method: 'POST',
      body: JSON.stringify({ zoneId, title }),
    });
  }

  async updateZoneTask(taskId: string, title: string): Promise<AppStatePayload> {
    return apiRequest<AppStatePayload>(`/api/zone-tasks/${encodeURIComponent(taskId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ title }),
    });
  }

  async deleteZoneTask(taskId: string): Promise<AppStatePayload> {
    return apiRequest<AppStatePayload>(`/api/zone-tasks/${encodeURIComponent(taskId)}`, {
      method: 'DELETE',
    });
  }

  async createPersonalTask(payload: { title: string; assignedUserId?: string }): Promise<AppStatePayload> {
    return apiRequest<AppStatePayload>('/api/personal-tasks', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async togglePersonalTask(taskId: string, checked: boolean): Promise<AppStatePayload> {
    return apiRequest<AppStatePayload>('/api/personal-tasks/toggle', {
      method: 'POST',
      body: JSON.stringify({ taskId, checked }),
    });
  }

  async updatePersonalTask(taskId: string, title: string): Promise<AppStatePayload> {
    return apiRequest<AppStatePayload>(`/api/personal-tasks/${encodeURIComponent(taskId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ title }),
    });
  }

  async deletePersonalTask(taskId: string): Promise<AppStatePayload> {
    return apiRequest<AppStatePayload>(`/api/personal-tasks/${encodeURIComponent(taskId)}`, {
      method: 'DELETE',
    });
  }

  async createHomeRule(payload: { title: string; who?: string; note?: string }): Promise<AppStatePayload> {
    return apiRequest<AppStatePayload>('/api/home-rules', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async deleteHomeRule(ruleId: string): Promise<AppStatePayload> {
    return apiRequest<AppStatePayload>(`/api/home-rules/${encodeURIComponent(ruleId)}`, {
      method: 'DELETE',
    });
  }

  async updateRotationSettings(anchorWeekStart: string, rotationOrder: string[]): Promise<AppStatePayload> {
    return apiRequest<AppStatePayload>('/api/settings/rotation', {
      method: 'PUT',
      body: JSON.stringify({ anchorWeekStart, rotationOrder }),
    });
  }

  async updateThemeColors(themeColors: ThemeColors): Promise<AppStatePayload> {
    return apiRequest<AppStatePayload>('/api/settings/theme', {
      method: 'PUT',
      body: JSON.stringify({ themeColors }),
    });
  }

  async adminCreateMember(payload: AdminCreateMemberPayload): Promise<AppStatePayload> {
    return apiRequest<AppStatePayload>('/api/admin/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async adminUpdateMember(targetUserId: string, payload: AdminUpdateMemberPayload): Promise<AppStatePayload> {
    return apiRequest<AppStatePayload>(`/api/admin/users/${encodeURIComponent(targetUserId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  }

  async adminDeleteMember(targetUserId: string): Promise<AppStatePayload> {
    return apiRequest<AppStatePayload>(`/api/admin/users/${encodeURIComponent(targetUserId)}`, {
      method: 'DELETE',
    });
  }

  subscribe(onSync: () => void): () => void {
    if (typeof EventSource === 'undefined') {
      return () => {};
    }
    const source = new EventSource('/api/events');
    const handler = () => {
      onSync();
    };
    source.addEventListener('sync', handler);
    return () => {
      source.removeEventListener('sync', handler);
      source.close();
    };
  }
}
