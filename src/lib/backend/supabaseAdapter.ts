import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  addWeeks,
  getAssignedZonesForUser,
  getCycleLength,
  getCycleWeekNumber,
  getWarsawMonday,
  getWeekAssignments,
  normalizeToMonday,
  type ZoneId,
} from '../../shared/rotation.ts';
import {
  AVATAR_OPTIONS,
  DEFAULT_THEME_COLORS,
  EMPTY_ZONE_TEMPLATES,
  ZONE_ICON_OPTIONS,
  getDefaultAnchorWeekStart,
  type AvatarKey,
  type ThemeColors,
  type ZoneIconKey,
} from '../../shared/seedData.ts';
import { createCookieStorage } from './cookieStorage.ts';
import type {
  AdminCreateMemberPayload,
  AdminUpdateMemberPayload,
  AppStatePayload,
  BackendClient,
  CreateHomePayload,
  HistoryWeekItem,
  HomeRuleItem,
  JoinHomePayload,
  MemberProfile,
  PersonalTaskItem,
  RotationSettings,
  WeekScheduleSnapshot,
  WeekSignatureItem,
  WeekTaskCheckItem,
  ZoneItem,
  ZoneTaskItem,
} from './types.ts';

function toInternalEmail(username: string): string {
  const clean = username.trim().toLowerCase();
  return clean.includes('@') ? clean : `${clean}@klinerek.dom`;
}

export class SupabaseBackendAdapter implements BackendClient {
  readonly modeName = 'supabase' as const;
  private readonly supabase: SupabaseClient;

  constructor(url: string, anonKey: string) {
    this.supabase = createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        storage: createCookieStorage(),
      },
    });
  }

  private async requireUserId(): Promise<string> {
    const { data, error } = await this.supabase.auth.getUser();
    if (error || !data.user) {
      throw new Error('Sesja wygasła. Zaloguj się ponownie.');
    }
    return data.user.id;
  }

  private async fetchFullState(userId: string): Promise<AppStatePayload> {
    const currentWeekStart = getWarsawMonday();

    const meRes = await this.supabase.from('profiles').select('*').eq('id', userId).single();
    if (meRes.error || !meRes.data) {
      throw new Error('Nie znaleziono profilu domownika w bazie Supabase.');
    }
    const homeId = String(meRes.data.home_id);

    const [
      homeRes,
      membersRes,
      zonesRes,
      tasksRes,
      personalRes,
      rulesRes,
      checksRes,
      sigsRes,
      pastAssignRes,
      pastSigRes,
      pastChecksRes,
    ] = await Promise.all([
      this.supabase.from('homes').select('*').eq('id', homeId).single(),
      this.supabase
        .from('profiles')
        .select('*')
        .eq('home_id', homeId)
        .order('created_at', { ascending: true }),
      this.supabase
        .from('zones')
        .select('*')
        .eq('home_id', homeId)
        .eq('is_active', true)
        .order('sort_order', { ascending: true }),
      this.supabase
        .from('zone_tasks')
        .select('*')
        .eq('home_id', homeId)
        .eq('is_active', true)
        .order('sort_order', { ascending: true }),
      this.supabase
        .from('personal_tasks')
        .select('*')
        .eq('home_id', homeId)
        .order('is_checked', { ascending: true })
        .order('created_at', { ascending: true }),
      this.supabase
        .from('home_rules')
        .select('*')
        .eq('home_id', homeId)
        .order('sort_order', { ascending: true }),
      this.supabase
        .from('week_task_checks')
        .select('*')
        .eq('home_id', homeId)
        .eq('week_start', currentWeekStart),
      this.supabase
        .from('week_signatures')
        .select('*')
        .eq('home_id', homeId)
        .eq('week_start', currentWeekStart),
      this.supabase
        .from('week_assignments')
        .select('*')
        .eq('home_id', homeId)
        .lt('week_start', currentWeekStart)
        .order('week_start', { ascending: false }),
      this.supabase
        .from('week_signatures')
        .select('*')
        .eq('home_id', homeId)
        .lt('week_start', currentWeekStart)
        .order('week_start', { ascending: false }),
      this.supabase
        .from('week_task_checks')
        .select('week_start, zone_id')
        .eq('home_id', homeId)
        .lt('week_start', currentWeekStart),
    ]);

    if (homeRes.error || !homeRes.data) throw new Error(homeRes.error?.message ?? 'Brak danych domu.');
    if (membersRes.error) throw new Error(membersRes.error.message);
    if (zonesRes.error) throw new Error(zonesRes.error.message);
    if (tasksRes.error) throw new Error(tasksRes.error.message);
    if (personalRes.error) throw new Error(personalRes.error.message);
    if (rulesRes.error) throw new Error(rulesRes.error.message);
    if (checksRes.error) throw new Error(checksRes.error.message);
    if (sigsRes.error) throw new Error(sigsRes.error.message);

    const members: MemberProfile[] = (membersRes.data ?? []).map((p) => ({
      id: p.id,
      homeId: p.home_id,
      username: p.username,
      displayName: p.display_name,
      role: p.role === 'admin' ? 'admin' : 'member',
      participatesInRotation: Boolean(p.participates_in_rotation),
      avatarKey: (p.avatar_key ?? 'cat') as AvatarKey,
      accentColor: p.accent_color ?? '#c2593f',
    }));

    const currentUser = members.find((m) => m.id === userId);
    if (!currentUser) {
      throw new Error('Nie znaleziono bieżącego konta na liście domowników.');
    }

    const activeIds = members.filter((m) => m.participatesInRotation).map((m) => m.id);
    const rawOrder: string[] = Array.isArray(homeRes.data.rotation_order)
      ? homeRes.data.rotation_order
      : [];
    const rotationOrder = [
      ...rawOrder.filter((id) => activeIds.includes(id)),
      ...activeIds.filter((id) => !rawOrder.includes(id)),
    ];

    const settings: RotationSettings = {
      anchorWeekStart: homeRes.data.anchor_week_start,
      rotationOrder,
      themeColors: {
        ...DEFAULT_THEME_COLORS,
        ...(homeRes.data.theme_colors ?? {}),
      },
      updatedAt: homeRes.data.updated_at,
    };

    const zones: ZoneItem[] = (zonesRes.data ?? []).map((z) => ({
      id: z.id,
      homeId: z.home_id,
      name: z.name,
      subtitle: z.subtitle ?? '',
      iconKey: (z.icon_key ?? 'sparkles') as ZoneIconKey,
      accentColor: z.accent_color ?? '#b84a39',
      sortOrder: z.sort_order,
    }));
    const zoneIds = zones.map((z) => z.id);

    const tasks: ZoneTaskItem[] = (tasksRes.data ?? []).map((t) => ({
      id: t.id,
      zoneId: t.zone_id,
      title: t.title,
      sortOrder: t.sort_order,
      createdBy: t.created_by ?? null,
    }));

    const personalTasks: PersonalTaskItem[] = (personalRes.data ?? []).map((pt) => ({
      id: pt.id,
      assignedUserId: pt.assigned_user_id,
      createdByUserId: pt.created_by_user_id ?? null,
      title: pt.title,
      isChecked: Boolean(pt.is_checked),
      checkedAt: pt.checked_at ?? null,
      createdAt: pt.created_at,
    }));

    const rules: HomeRuleItem[] = (rulesRes.data ?? []).map((r) => ({
      id: r.id,
      title: r.title,
      who: r.who ?? 'Wszyscy domownicy',
      note: r.note ?? '',
      sortOrder: r.sort_order,
    }));

    const currentChecks: WeekTaskCheckItem[] = (checksRes.data ?? []).map((c) => ({
      weekStart: c.week_start,
      taskId: c.task_id,
      zoneId: c.zone_id,
      checkedBy: c.checked_by,
      checkedAt: c.checked_at,
    }));

    const currentSignatures: WeekSignatureItem[] = (sigsRes.data ?? []).map((s) => ({
      weekStart: s.week_start,
      zoneId: s.zone_id,
      userId: s.user_id,
      signedAt: s.signed_at,
      completedCount: s.completed_count,
      totalCount: s.total_count,
    }));

    const cycleLength = getCycleLength(rotationOrder.length);
    const scheduleWeeks: WeekScheduleSnapshot[] = [0, 1, 2, 3].map((offset) => {
      const weekStart = addWeeks(currentWeekStart, offset);
      return {
        weekStart,
        cycleWeek: getCycleWeekNumber(weekStart, settings.anchorWeekStart, rotationOrder.length),
        cycleLength,
        assignments: getWeekAssignments(weekStart, settings.anchorWeekStart, rotationOrder, zoneIds),
      };
    });

    const pastMap = new Map<string, Record<ZoneId, string>>();
    for (const row of pastAssignRes.data ?? []) {
      const map = pastMap.get(row.week_start) ?? {};
      map[row.zone_id] = row.user_id;
      pastMap.set(row.week_start, map);
    }

    const activeCounts: Record<ZoneId, number> = {};
    for (const zId of zoneIds) {
      activeCounts[zId] = tasks.filter((t) => t.zoneId === zId).length;
    }

    const historyWeeks: HistoryWeekItem[] = Array.from(pastMap.entries()).map(
      ([weekStart, assignments]) => {
        const signatures: WeekSignatureItem[] = (pastSigRes.data ?? [])
          .filter((s) => s.week_start === weekStart)
          .map((s) => ({
            weekStart: s.week_start,
            zoneId: s.zone_id,
            userId: s.user_id,
            signedAt: s.signed_at,
            completedCount: s.completed_count,
            totalCount: s.total_count,
          }));

        const checksCountByZone: Record<ZoneId, number> = {};
        const totalCountByZone: Record<ZoneId, number> = { ...activeCounts };
        for (const z of Object.keys(assignments)) {
          checksCountByZone[z] = 0;
          if (!(z in totalCountByZone)) totalCountByZone[z] = 0;
        }

        for (const row of pastChecksRes.data ?? []) {
          if (row.week_start === weekStart) {
            checksCountByZone[row.zone_id] = (checksCountByZone[row.zone_id] ?? 0) + 1;
          }
        }
        for (const sig of signatures) {
          checksCountByZone[sig.zoneId] = Math.max(
            checksCountByZone[sig.zoneId] ?? 0,
            sig.completedCount,
          );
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

    return {
      home: {
        id: homeRes.data.id,
        name: homeRes.data.name,
        ...(currentUser.role === 'admin' ? { inviteCode: homeRes.data.invite_code } : {}),
      },
      currentUser,
      currentWeekStart,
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

  async getCurrentState(): Promise<AppStatePayload | null> {
    const { data } = await this.supabase.auth.getSession();
    if (!data.session?.user) {
      return null;
    }
    return this.fetchFullState(data.session.user.id);
  }

  async login(username: string, password: string): Promise<AppStatePayload> {
    const { data, error } = await this.supabase.auth.signInWithPassword({
      email: toInternalEmail(username),
      password,
    });
    if (error || !data.user) {
      throw new Error('Nieprawidłowy login lub hasło.');
    }
    return this.fetchFullState(data.user.id);
  }

  async createHome(payload: CreateHomePayload): Promise<AppStatePayload> {
    const cleanUser = payload.username.trim().toLowerCase();
    const { data, error } = await this.supabase.auth.signUp({
      email: toInternalEmail(cleanUser),
      password: payload.password,
    });
    if (error || !data.user) {
      throw new Error(error?.message ?? 'Nie udało się utworzyć konta założyciela domu.');
    }

    const avatarMeta =
      AVATAR_OPTIONS.find((a) => a.key === payload.avatarKey) ?? AVATAR_OPTIONS[0];
    const rpcRes = await this.supabase.rpc('bootstrap_new_home', {
      p_home_name: payload.homeName.trim(),
      p_invite_code: payload.inviteCode?.trim() || null,
      p_anchor_week: getDefaultAnchorWeekStart(),
      p_username: cleanUser,
      p_display_name: payload.displayName.trim(),
      p_avatar_key: avatarMeta.key,
      p_accent_color: avatarMeta.accentColor,
      p_participates: payload.participatesInRotation !== false,
    });
    if (rpcRes.error) {
      throw new Error(rpcRes.error.message);
    }

    if (payload.createStarterEmptyZones) {
      const homeId = String(rpcRes.data);
      const rows = EMPTY_ZONE_TEMPLATES.slice(0, 3).map((tpl, idx) => ({
        home_id: homeId,
        name: tpl.name,
        subtitle: tpl.subtitle,
        icon_key: tpl.iconKey,
        accent_color: tpl.accentColor,
        sort_order: idx + 1,
        is_active: true,
      }));
      await this.supabase.from('zones').insert(rows);
    }

    return this.fetchFullState(data.user.id);
  }

  async joinHome(payload: JoinHomePayload): Promise<AppStatePayload> {
    const cleanUser = payload.username.trim().toLowerCase();
    const { data, error } = await this.supabase.auth.signUp({
      email: toInternalEmail(cleanUser),
      password: payload.password,
    });
    if (error || !data.user) {
      throw new Error(error?.message ?? 'Nie udało się zarejestrować konta.');
    }

    const avatarMeta =
      AVATAR_OPTIONS.find((a) => a.key === payload.avatarKey) ?? AVATAR_OPTIONS[0];
    const rpcRes = await this.supabase.rpc('join_home_by_code', {
      p_invite_code: payload.inviteCode.trim(),
      p_username: cleanUser,
      p_display_name: payload.displayName.trim(),
      p_avatar_key: avatarMeta.key,
      p_accent_color: avatarMeta.accentColor,
    });
    if (rpcRes.error) {
      throw new Error(rpcRes.error.message);
    }

    return this.fetchFullState(data.user.id);
  }

  async logout(): Promise<void> {
    await this.supabase.auth.signOut();
  }

  async updateHomeInfo(payload: { name: string; inviteCode: string }): Promise<AppStatePayload> {
    const userId = await this.requireUserId();
    const state = await this.fetchFullState(userId);
    const { error } = await this.supabase
      .from('homes')
      .update({
        name: payload.name.trim(),
        invite_code: payload.inviteCode.trim(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', state.home.id);
    if (error) throw new Error(error.message);
    return this.fetchFullState(userId);
  }

  async createZone(payload: {
    name: string;
    subtitle?: string;
    iconKey?: ZoneIconKey;
    accentColor?: string;
  }): Promise<AppStatePayload> {
    const userId = await this.requireUserId();
    const state = await this.fetchFullState(userId);
    const maxOrder = state.zones.reduce((m, z) => Math.max(m, z.sortOrder), 0);
    const iconKey = payload.iconKey ?? 'sparkles';
    const fallbackColor =
      ZONE_ICON_OPTIONS.find((i) => i.key === iconKey)?.defaultColor ??
      DEFAULT_THEME_COLORS.brandPrimary;

    const { error } = await this.supabase.from('zones').insert({
      home_id: state.home.id,
      name: payload.name.trim(),
      subtitle: (payload.subtitle ?? '').trim(),
      icon_key: iconKey,
      accent_color: payload.accentColor ?? fallbackColor,
      sort_order: maxOrder + 1,
      is_active: true,
    });
    if (error) throw new Error(error.message);
    return this.fetchFullState(userId);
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
    const userId = await this.requireUserId();
    const { error } = await this.supabase
      .from('zones')
      .update({
        name: payload.name.trim(),
        subtitle: (payload.subtitle ?? '').trim(),
        icon_key: payload.iconKey,
        accent_color: payload.accentColor,
      })
      .eq('id', zoneId);
    if (error) throw new Error(error.message);
    return this.fetchFullState(userId);
  }

  async deleteZone(zoneId: ZoneId): Promise<AppStatePayload> {
    const userId = await this.requireUserId();
    const { error } = await this.supabase
      .from('zones')
      .update({ is_active: false })
      .eq('id', zoneId);
    if (error) throw new Error(error.message);
    return this.fetchFullState(userId);
  }

  async toggleTask(taskId: string, checked: boolean): Promise<AppStatePayload> {
    const userId = await this.requireUserId();
    const state = await this.fetchFullState(userId);
    const task = state.tasks.find((t) => t.id === taskId);
    if (!task) throw new Error('Nie znaleziono zadania.');

    const myZones = getAssignedZonesForUser(
      userId,
      state.currentWeekStart,
      state.settings.anchorWeekStart,
      state.settings.rotationOrder,
      state.zones.map((z) => z.id),
    );
    if (!myZones.includes(task.zoneId)) {
      throw new Error('Możesz odhaczać zadania wyłącznie w swojej strefie na bieżący tydzień.');
    }

    if (checked) {
      const { error } = await this.supabase.from('week_task_checks').upsert({
        home_id: state.home.id,
        week_start: state.currentWeekStart,
        task_id: taskId,
        zone_id: task.zoneId,
        checked_by: userId,
        checked_at: new Date().toISOString(),
      });
      if (error) throw new Error(error.message);
    } else {
      const { error } = await this.supabase
        .from('week_task_checks')
        .delete()
        .eq('home_id', state.home.id)
        .eq('week_start', state.currentWeekStart)
        .eq('task_id', taskId);
      if (error) throw new Error(error.message);

      await this.supabase
        .from('week_signatures')
        .delete()
        .eq('home_id', state.home.id)
        .eq('week_start', state.currentWeekStart)
        .eq('zone_id', task.zoneId);
    }

    return this.fetchFullState(userId);
  }

  async setAllZoneTasksChecked(zoneId: ZoneId, checked: boolean): Promise<AppStatePayload> {
    const userId = await this.requireUserId();
    const state = await this.fetchFullState(userId);

    if (checked) {
      const checkedAt = new Date().toISOString();
      const rows = state.tasks
        .filter((t) => t.zoneId === zoneId)
        .map((t) => ({
          home_id: state.home.id,
          week_start: state.currentWeekStart,
          task_id: t.id,
          zone_id: zoneId,
          checked_by: userId,
          checked_at: checkedAt,
        }));
      if (rows.length > 0) {
        const { error } = await this.supabase.from('week_task_checks').upsert(rows);
        if (error) throw new Error(error.message);
      }
    } else {
      await this.supabase
        .from('week_task_checks')
        .delete()
        .eq('home_id', state.home.id)
        .eq('week_start', state.currentWeekStart)
        .eq('zone_id', zoneId);
      await this.supabase
        .from('week_signatures')
        .delete()
        .eq('home_id', state.home.id)
        .eq('week_start', state.currentWeekStart)
        .eq('zone_id', zoneId);
    }

    return this.fetchFullState(userId);
  }

  async signZone(zoneId: ZoneId, signed: boolean): Promise<AppStatePayload> {
    const userId = await this.requireUserId();
    const state = await this.fetchFullState(userId);

    if (!signed) {
      const { error } = await this.supabase
        .from('week_signatures')
        .delete()
        .eq('home_id', state.home.id)
        .eq('week_start', state.currentWeekStart)
        .eq('zone_id', zoneId);
      if (error) throw new Error(error.message);
      return this.fetchFullState(userId);
    }

    const totalCount = state.tasks.filter((t) => t.zoneId === zoneId).length;
    const completedCount = state.currentChecks.filter((c) => c.zoneId === zoneId).length;
    const { error } = await this.supabase.from('week_signatures').upsert({
      home_id: state.home.id,
      week_start: state.currentWeekStart,
      zone_id: zoneId,
      user_id: userId,
      signed_at: new Date().toISOString(),
      completed_count: completedCount,
      total_count: totalCount,
    });
    if (error) throw new Error(error.message);
    return this.fetchFullState(userId);
  }

  async createZoneTask(zoneId: ZoneId, title: string): Promise<AppStatePayload> {
    const userId = await this.requireUserId();
    const state = await this.fetchFullState(userId);
    const maxOrder = state.tasks
      .filter((t) => t.zoneId === zoneId)
      .reduce((max, t) => Math.max(max, t.sortOrder), 0);

    const { error } = await this.supabase.from('zone_tasks').insert({
      home_id: state.home.id,
      zone_id: zoneId,
      title: title.trim(),
      sort_order: maxOrder + 1,
      created_by: userId,
      is_active: true,
    });
    if (error) throw new Error(error.message);

    await this.supabase
      .from('week_signatures')
      .delete()
      .eq('home_id', state.home.id)
      .eq('week_start', state.currentWeekStart)
      .eq('zone_id', zoneId);

    return this.fetchFullState(userId);
  }

  async updateZoneTask(taskId: string, title: string): Promise<AppStatePayload> {
    const userId = await this.requireUserId();
    const { error } = await this.supabase
      .from('zone_tasks')
      .update({ title: title.trim() })
      .eq('id', taskId);
    if (error) throw new Error(error.message);
    return this.fetchFullState(userId);
  }

  async deleteZoneTask(taskId: string): Promise<AppStatePayload> {
    const userId = await this.requireUserId();
    const { error } = await this.supabase
      .from('zone_tasks')
      .update({ is_active: false })
      .eq('id', taskId);
    if (error) throw new Error(error.message);
    return this.fetchFullState(userId);
  }

  async createPersonalTask(payload: {
    title: string;
    assignedUserId?: string;
  }): Promise<AppStatePayload> {
    const userId = await this.requireUserId();
    const state = await this.fetchFullState(userId);
    const { error } = await this.supabase.from('personal_tasks').insert({
      home_id: state.home.id,
      assigned_user_id: payload.assignedUserId ?? userId,
      created_by_user_id: userId,
      title: payload.title.trim(),
      is_checked: false,
    });
    if (error) throw new Error(error.message);
    return this.fetchFullState(userId);
  }

  async togglePersonalTask(taskId: string, checked: boolean): Promise<AppStatePayload> {
    const userId = await this.requireUserId();
    const { error } = await this.supabase
      .from('personal_tasks')
      .update({
        is_checked: checked,
        checked_at: checked ? new Date().toISOString() : null,
      })
      .eq('id', taskId);
    if (error) throw new Error(error.message);
    return this.fetchFullState(userId);
  }

  async updatePersonalTask(taskId: string, title: string): Promise<AppStatePayload> {
    const userId = await this.requireUserId();
    const { error } = await this.supabase
      .from('personal_tasks')
      .update({ title: title.trim() })
      .eq('id', taskId);
    if (error) throw new Error(error.message);
    return this.fetchFullState(userId);
  }

  async deletePersonalTask(taskId: string): Promise<AppStatePayload> {
    const userId = await this.requireUserId();
    const { error } = await this.supabase.from('personal_tasks').delete().eq('id', taskId);
    if (error) throw new Error(error.message);
    return this.fetchFullState(userId);
  }

  async createHomeRule(payload: {
    title: string;
    who?: string;
    note?: string;
  }): Promise<AppStatePayload> {
    const userId = await this.requireUserId();
    const state = await this.fetchFullState(userId);
    const maxOrder = state.rules.reduce((m, r) => Math.max(m, r.sortOrder), 0);
    const { error } = await this.supabase.from('home_rules').insert({
      home_id: state.home.id,
      title: payload.title.trim(),
      who: (payload.who ?? '').trim() || 'Wszyscy domownicy',
      note: (payload.note ?? '').trim(),
      sort_order: maxOrder + 1,
    });
    if (error) throw new Error(error.message);
    return this.fetchFullState(userId);
  }

  async deleteHomeRule(ruleId: string): Promise<AppStatePayload> {
    const userId = await this.requireUserId();
    const { error } = await this.supabase.from('home_rules').delete().eq('id', ruleId);
    if (error) throw new Error(error.message);
    return this.fetchFullState(userId);
  }

  async updateRotationSettings(
    anchorWeekStart: string,
    rotationOrder: string[],
  ): Promise<AppStatePayload> {
    const userId = await this.requireUserId();
    const state = await this.fetchFullState(userId);
    const normalized = normalizeToMonday(anchorWeekStart);
    const { error } = await this.supabase
      .from('homes')
      .update({
        anchor_week_start: normalized,
        rotation_order: rotationOrder,
        updated_at: new Date().toISOString(),
      })
      .eq('id', state.home.id);
    if (error) throw new Error(error.message);

    const zoneIds = state.zones.map((z) => z.id);
    if (zoneIds.length > 0 && rotationOrder.length > 0) {
      const currentWeekStart = getWarsawMonday();
      const rows = [0, 1, 2, 3].flatMap((offset) => {
        const ws = addWeeks(currentWeekStart, offset);
        const map = getWeekAssignments(ws, normalized, rotationOrder, zoneIds);
        return zoneIds.map((zoneId) => ({
          home_id: state.home.id,
          week_start: ws,
          zone_id: zoneId,
          user_id: map[zoneId],
        }));
      });
      await this.supabase.from('week_assignments').upsert(rows);
    }

    return this.fetchFullState(userId);
  }

  async updateThemeColors(themeColors: ThemeColors): Promise<AppStatePayload> {
    const userId = await this.requireUserId();
    const state = await this.fetchFullState(userId);
    const { error } = await this.supabase
      .from('homes')
      .update({
        theme_colors: themeColors,
        updated_at: new Date().toISOString(),
      })
      .eq('id', state.home.id);
    if (error) throw new Error(error.message);
    return this.fetchFullState(userId);
  }

  async adminCreateMember(_payload: AdminCreateMemberPayload): Promise<AppStatePayload> {
    throw new Error(
      'W trybie chmurowym Supabase poproś domownika o dołączenie w zakładce "Dołącz kodem" przy użyciu kodu zaproszenia domu.',
    );
  }

  async adminUpdateMember(
    targetUserId: string,
    payload: AdminUpdateMemberPayload,
  ): Promise<AppStatePayload> {
    const userId = await this.requireUserId();
    const avatarMeta = AVATAR_OPTIONS.find((a) => a.key === payload.avatarKey);
    const { error } = await this.supabase
      .from('profiles')
      .update({
        username: payload.username.trim().toLowerCase(),
        display_name: payload.displayName.trim(),
        role: payload.role,
        participates_in_rotation: payload.participatesInRotation,
        ...(avatarMeta
          ? { avatar_key: avatarMeta.key, accent_color: avatarMeta.accentColor }
          : {}),
      })
      .eq('id', targetUserId);
    if (error) throw new Error(error.message);

    if (payload.newPassword && payload.newPassword.trim().length >= 6) {
      if (targetUserId === userId) {
        const passRes = await this.supabase.auth.updateUser({
          password: payload.newPassword.trim(),
        });
        if (passRes.error) throw new Error(passRes.error.message);
      } else {
        throw new Error(
          'Zmiana hasła innego konta w chmurze Supabase wymaga Supabase Dashboard lub Edge Function.',
        );
      }
    }

    return this.fetchFullState(userId);
  }

  async adminDeleteMember(targetUserId: string): Promise<AppStatePayload> {
    const userId = await this.requireUserId();
    const { error } = await this.supabase.from('profiles').delete().eq('id', targetUserId);
    if (error) throw new Error(error.message);
    return this.fetchFullState(userId);
  }

  subscribe(onSync: () => void): () => void {
    const channel = this.supabase
      .channel('klinerek-domy-realtime')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'homes' }, onSync)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, onSync)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'zones' }, onSync)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'zone_tasks' }, onSync)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'personal_tasks' }, onSync)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'home_rules' }, onSync)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'week_assignments' }, onSync)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'week_task_checks' }, onSync)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'week_signatures' }, onSync)
      .subscribe();

    return () => {
      void this.supabase.removeChannel(channel);
    };
  }
}
