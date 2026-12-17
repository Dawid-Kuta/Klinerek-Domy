import type { ZoneId } from '../../shared/rotation.ts';
import type { AvatarKey, ThemeColors, UserRole, ZoneIconKey } from '../../shared/seedData.ts';

export interface HomeSummary {
  id: string;
  name: string;
  inviteCode?: string;
}

export interface MemberProfile {
  id: string;
  homeId: string;
  username: string;
  displayName: string;
  role: UserRole;
  participatesInRotation: boolean;
  avatarKey: AvatarKey;
  accentColor: string;
}

export interface ZoneItem {
  id: ZoneId;
  homeId: string;
  name: string;
  subtitle: string;
  iconKey: ZoneIconKey;
  accentColor: string;
  sortOrder: number;
}

export interface ZoneTaskItem {
  id: string;
  zoneId: ZoneId;
  title: string;
  sortOrder: number;
  createdBy: string | null;
}

export interface PersonalTaskItem {
  id: string;
  assignedUserId: string;
  createdByUserId: string | null;
  title: string;
  isChecked: boolean;
  checkedAt: string | null;
  createdAt: string;
}

export interface HomeRuleItem {
  id: string;
  title: string;
  who: string;
  note: string;
  sortOrder: number;
}

export interface WeekTaskCheckItem {
  weekStart: string;
  taskId: string;
  zoneId: ZoneId;
  checkedBy: string;
  checkedAt: string;
}

export interface WeekSignatureItem {
  weekStart: string;
  zoneId: ZoneId;
  userId: string;
  signedAt: string;
  completedCount: number;
  totalCount: number;
}

export interface RotationSettings {
  anchorWeekStart: string;
  rotationOrder: string[];
  themeColors: ThemeColors;
  updatedAt: string;
}

export interface WeekScheduleSnapshot {
  weekStart: string;
  cycleWeek: number;
  cycleLength: number;
  assignments: Record<ZoneId, string>;
}

export interface HistoryWeekItem {
  weekStart: string;
  cycleWeek: number;
  cycleLength: number;
  assignments: Record<ZoneId, string>;
  signatures: WeekSignatureItem[];
  checksCountByZone: Record<ZoneId, number>;
  totalCountByZone: Record<ZoneId, number>;
}

export interface AppStatePayload {
  home: HomeSummary;
  currentUser: MemberProfile;
  currentWeekStart: string;
  settings: RotationSettings;
  members: MemberProfile[];
  zones: ZoneItem[];
  tasks: ZoneTaskItem[];
  personalTasks: PersonalTaskItem[];
  rules: HomeRuleItem[];
  currentChecks: WeekTaskCheckItem[];
  currentSignatures: WeekSignatureItem[];
  scheduleWeeks: WeekScheduleSnapshot[];
  historyWeeks: HistoryWeekItem[];
}

export interface CreateHomePayload {
  homeName: string;
  inviteCode?: string;
  username: string;
  displayName: string;
  password: string;
  avatarKey?: AvatarKey;
  participatesInRotation?: boolean;
  createStarterEmptyZones?: boolean;
}

export interface JoinHomePayload {
  inviteCode: string;
  username: string;
  displayName: string;
  password: string;
  avatarKey?: AvatarKey;
}

export interface AdminCreateMemberPayload {
  username: string;
  displayName: string;
  password: string;
  role?: UserRole;
  participatesInRotation?: boolean;
  avatarKey?: AvatarKey;
}

export interface AdminUpdateMemberPayload {
  username: string;
  displayName: string;
  newPassword?: string;
  role?: UserRole;
  participatesInRotation?: boolean;
  avatarKey?: AvatarKey;
}

export interface BackendClient {
  readonly modeName: 'supabase' | 'sqlite';
  getCurrentState(): Promise<AppStatePayload | null>;
  login(username: string, password: string): Promise<AppStatePayload>;
  createHome(payload: CreateHomePayload): Promise<AppStatePayload>;
  joinHome(payload: JoinHomePayload): Promise<AppStatePayload>;
  logout(): Promise<void>;
  updateHomeInfo(payload: { name: string; inviteCode: string }): Promise<AppStatePayload>;
  createZone(payload: {
    name: string;
    subtitle?: string;
    iconKey?: ZoneIconKey;
    accentColor?: string;
  }): Promise<AppStatePayload>;
  updateZone(
    zoneId: ZoneId,
    payload: {
      name: string;
      subtitle?: string;
      iconKey?: ZoneIconKey;
      accentColor?: string;
    },
  ): Promise<AppStatePayload>;
  deleteZone(zoneId: ZoneId): Promise<AppStatePayload>;
  toggleTask(taskId: string, checked: boolean): Promise<AppStatePayload>;
  setAllZoneTasksChecked(zoneId: ZoneId, checked: boolean): Promise<AppStatePayload>;
  signZone(zoneId: ZoneId, signed: boolean): Promise<AppStatePayload>;
  createZoneTask(zoneId: ZoneId, title: string): Promise<AppStatePayload>;
  updateZoneTask(taskId: string, title: string): Promise<AppStatePayload>;
  deleteZoneTask(taskId: string): Promise<AppStatePayload>;
  createPersonalTask(payload: { title: string; assignedUserId?: string }): Promise<AppStatePayload>;
  togglePersonalTask(taskId: string, checked: boolean): Promise<AppStatePayload>;
  updatePersonalTask(taskId: string, title: string): Promise<AppStatePayload>;
  deletePersonalTask(taskId: string): Promise<AppStatePayload>;
  createHomeRule(payload: { title: string; who?: string; note?: string }): Promise<AppStatePayload>;
  deleteHomeRule(ruleId: string): Promise<AppStatePayload>;
  updateRotationSettings(anchorWeekStart: string, rotationOrder: string[]): Promise<AppStatePayload>;
  updateThemeColors(themeColors: ThemeColors): Promise<AppStatePayload>;
  adminCreateMember(payload: AdminCreateMemberPayload): Promise<AppStatePayload>;
  adminUpdateMember(targetUserId: string, payload: AdminUpdateMemberPayload): Promise<AppStatePayload>;
  adminDeleteMember(targetUserId: string): Promise<AppStatePayload>;
  subscribe(onSync: () => void): () => void;
}
