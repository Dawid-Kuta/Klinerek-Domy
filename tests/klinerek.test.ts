import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { KlinerekApiRouter } from '../server/api.ts';
import { KlinerekDatabase } from '../server/db.ts';
import {
  addWeeks,
  getAssignedZonesForUser,
  getCycleWeekNumber,
  getWarsawMonday,
  getWeekAssignments,
  msUntilNextWarsawMonday,
  normalizeToMonday,
} from '../src/shared/rotation.ts';

describe('Dynamiczna rotacja stref i czas Europe/Warsaw', () => {
  it('poprawnie wyznacza poniedziałek i przejście niedziela 23:59 -> poniedziałek 00:00 w Warszawie', () => {
    const sundayNight = new Date('2026-12-13T22:59:30Z'); // 23:59:30 CET
    const mondayMidnight = new Date('2026-12-13T23:00:05Z'); // 00:00:05 CET w poniedziałek 2026-12-14

    expect(getWarsawMonday(sundayNight)).toBe('2026-12-07');
    expect(getWarsawMonday(mondayMidnight)).toBe('2026-12-14');
    expect(msUntilNextWarsawMonday(sundayNight)).toBeGreaterThan(20_000);
    expect(msUntilNextWarsawMonday(sundayNight)).toBeLessThan(60_000);
    expect(normalizeToMonday('2026-12-09')).toBe('2026-12-07');
  });

  it('obsługuje dowolną liczbę osób i stref (2 osoby / 3 strefy oraz 4 osoby / 3 strefy)', () => {
    const anchor = '2026-12-07';
    const zones = ['z1', 'z2', 'z3'];

    // 2 osoby na 3 strefy -> wszystkie strefy obsadzone, obciążenie rotuje co tydzień
    const twoPeople = ['u1', 'u2'];
    expect(getCycleWeekNumber(anchor, anchor, 2)).toBe(1);
    expect(getAssignedZonesForUser('u1', anchor, anchor, twoPeople, zones)).toEqual(['z1', 'z3']);
    expect(getAssignedZonesForUser('u2', anchor, anchor, twoPeople, zones)).toEqual(['z2']);

    const week2 = addWeeks(anchor, 1);
    expect(getCycleWeekNumber(week2, anchor, 2)).toBe(2);
    expect(getAssignedZonesForUser('u1', week2, anchor, twoPeople, zones)).toEqual(['z2']);
    expect(getAssignedZonesForUser('u2', week2, anchor, twoPeople, zones)).toEqual(['z1', 'z3']);

    // 4 osoby na 3 strefy -> zawsze 1 osoba ma tydzień wolny, cykl 4-tygodniowy
    const fourPeople = ['p1', 'p2', 'p3', 'p4'];
    expect(getWeekAssignments(anchor, anchor, fourPeople, zones)).toEqual({
      z1: 'p1',
      z2: 'p2',
      z3: 'p3',
    });
    expect(getAssignedZonesForUser('p4', anchor, anchor, fourPeople, zones)).toEqual([]);
    expect(getAssignedZonesForUser('p4', week2, anchor, fourPeople, zones)).toEqual(['z1']);
  });
});

describe('Wielodomowe API SQLite, brak predefiniowanych osób/zadań i uprawnienia do zadań', () => {
  let db: KlinerekDatabase;
  let server: http.Server;
  let baseUrl: string;

  beforeAll(async () => {
    db = new KlinerekDatabase(':memory:');
    const router = new KlinerekApiRouter(db);
    server = http.createServer(async (req, res) => {
      const handled = await router.handle(req, res);
      if (!handled) {
        res.writeHead(404);
        res.end();
      }
    });
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          baseUrl = `http://127.0.0.1:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
  });

  async function apiCall(pathname: string, options: RequestInit = {}, cookie?: string) {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(cookie ? { Cookie: cookie } : {}),
    };
    const res = await fetch(`${baseUrl}${pathname}`, { ...options, headers });
    const data = await res.json().catch(() => ({}));
    return { res, data };
  }

  it('startuje bez żadnych predefiniowanych kont, tworzy niezależne domy z kodami i pozwala dodawać zadania sobie oraz przez admina domu', async () => {
    // 1. Brak sesji i brak jakichkolwiek predefiniowanych kont na starcie
    const unauth = await apiCall('/api/state');
    expect(unauth.res.status).toBe(401);

    const noPredefinedAdmin = await apiCall('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username: 'admin', password: 'Admin123!' }),
    });
    expect(noPredefinedAdmin.res.status).toBe(401);

    // 2. Utworzenie Domu 1 z własnym hasłem/kodem zaproszenia (start całkowicie od zera: 0 stref, 0 zadań)
    const createHome1 = await apiCall('/api/homes/create', {
      method: 'POST',
      body: JSON.stringify({
        homeName: 'Mieszkanie Słoneczna',
        inviteCode: 'SLONECZNA-2026',
        username: 'kamil',
        displayName: 'Kamil',
        password: 'HasloKamila1!',
        participatesInRotation: true,
      }),
    });
    expect(createHome1.res.status).toBe(201);
    const admin1Cookie = (createHome1.res.headers.get('set-cookie') ?? '').split(';')[0];
    expect(createHome1.data.state.home.name).toBe('Mieszkanie Słoneczna');
    expect(createHome1.data.state.home.inviteCode).toBe('SLONECZNA-2026');
    expect(createHome1.data.state.zones).toHaveLength(0);
    expect(createHome1.data.state.tasks).toHaveLength(0);
    expect(createHome1.data.state.rules).toHaveLength(0);
    expect(createHome1.data.state.members).toHaveLength(1);

    // 3. Dołączenie drugiego domownika za pomocą kodu/hasła domu (bez rozróżniania wielkości liter kodu)
    const badJoin = await apiCall('/api/homes/join', {
      method: 'POST',
      body: JSON.stringify({
        inviteCode: 'ZLY-KOD',
        username: 'zofia',
        displayName: 'Zofia',
        password: 'HasloZofii1!',
      }),
    });
    expect(badJoin.res.status).toBe(404);

    const joinZofia = await apiCall('/api/homes/join', {
      method: 'POST',
      body: JSON.stringify({
        inviteCode: 'sloneczna-2026',
        username: 'zofia',
        displayName: 'Zofia',
        password: 'HasloZofii1!',
      }),
    });
    expect(joinZofia.res.status).toBe(201);
    const zofiaCookie = (joinZofia.res.headers.get('set-cookie') ?? '').split(';')[0];
    const zofiaId = joinZofia.data.user.id as string;
    expect(joinZofia.data.state.members).toHaveLength(2);
    // Zwykły domownik nie widzi tajnego kodu admina w payloadzie stanu
    expect(joinZofia.data.state.home.inviteCode).toBeUndefined();

    // 4. Admin domu tworzy 2 strefy ("Kuchnia" -> przypada Kamilowi, "Łazienka" -> przypada Zofii w Tygodniu 1)
    const zone1Res = await apiCall(
      '/api/zones',
      {
        method: 'POST',
        body: JSON.stringify({ name: 'Kuchnia', iconKey: 'utensils', accentColor: '#b84a39' }),
      },
      admin1Cookie,
    );
    expect(zone1Res.res.status).toBe(201);

    const zone2Res = await apiCall(
      '/api/zones',
      {
        method: 'POST',
        body: JSON.stringify({ name: 'Łazienka', iconKey: 'bath', accentColor: '#1d647c' }),
      },
      admin1Cookie,
    );
    expect(zone2Res.res.status).toBe(201);

    const zones = zone2Res.data.zones as Array<{ id: string; name: string }>;
    const kuchniaId = zones.find((z) => z.name === 'Kuchnia')!.id;
    const lazienkaId = zones.find((z) => z.name === 'Łazienka')!.id;

    // Zwykły domownik nie może tworzyć stref -> 403
    const forbiddenZone = await apiCall(
      '/api/zones',
      { method: 'POST', body: JSON.stringify({ name: 'Tajny Pokój' }) },
      zofiaCookie,
    );
    expect(forbiddenZone.res.status).toBe(403);

    // 5. Dodawanie zadań w strefach przez SIEBIE i przez ADMINA DOMU:
    // - Admin (Kamil) ma w tym tygodniu Kuchnię, ale jako admin może dodać zadanie TAKŻE do Łazienki Zofii!
    const adminTaskInZofiaZone = await apiCall(
      '/api/zone-tasks',
      {
        method: 'POST',
        body: JSON.stringify({ zoneId: lazienkaId, title: 'Umycie lustra i kabiny' }),
      },
      admin1Cookie,
    );
    expect(adminTaskInZofiaZone.res.status).toBe(201);

    // - Zofia (zwykły domownik) dodaje zadanie we WŁASNEJ strefie (Łazienka) -> 201
    const zofiaOwnZoneTask = await apiCall(
      '/api/zone-tasks',
      {
        method: 'POST',
        body: JSON.stringify({ zoneId: lazienkaId, title: 'Wyrzucenie kosza łazienkowego' }),
      },
      zofiaCookie,
    );
    expect(zofiaOwnZoneTask.res.status).toBe(201);

    // - Zofia próbuje dodać zadanie do CUDZEJ strefy (Kuchnia Kamila) -> 403 Forbidden
    const zofiaOtherZoneForbidden = await apiCall(
      '/api/zone-tasks',
      {
        method: 'POST',
        body: JSON.stringify({ zoneId: kuchniaId, title: 'Podrzucenie zadania Kamilowi' }),
      },
      zofiaCookie,
    );
    expect(zofiaOtherZoneForbidden.res.status).toBe(403);

    // 6. Zadania indywidualne (dodawane samemu sobie oraz przypisywane przez admina domu):
    // - Zofia dodaje zadanie dla samej siebie -> 201
    const zofiaSelfTask = await apiCall(
      '/api/personal-tasks',
      {
        method: 'POST',
        body: JSON.stringify({ title: 'Podlać kwiatki na parapecie' }),
      },
      zofiaCookie,
    );
    expect(zofiaSelfTask.res.status).toBe(201);

    // - Zofia próbuje przypisać zadanie indywidualne Kamilowi -> 403 Forbidden
    const kamilId = createHome1.data.user.id as string;
    const zofiaAssignAdminForbidden = await apiCall(
      '/api/personal-tasks',
      {
        method: 'POST',
        body: JSON.stringify({ title: 'Wynieś gabaryty', assignedUserId: kamilId }),
      },
      zofiaCookie,
    );
    expect(zofiaAssignAdminForbidden.res.status).toBe(403);

    // - Admin (Kamil) przypisuje zadanie indywidualne Zofii -> 201
    const adminAssignZofia = await apiCall(
      '/api/personal-tasks',
      {
        method: 'POST',
        body: JSON.stringify({ title: 'Kupić kostki do zmywarki', assignedUserId: zofiaId }),
      },
      admin1Cookie,
    );
    expect(adminAssignZofia.res.status).toBe(201);
    expect(
      adminAssignZofia.data.personalTasks.filter(
        (t: { assignedUserId: string }) => t.assignedUserId === zofiaId,
      ),
    ).toHaveLength(2);

    // 7. Odhaczenie wszystkich zadań Łazienki i podpisanie tygodnia przez Zofię
    const checkAllZofia = await apiCall(
      '/api/zones/check-all',
      {
        method: 'POST',
        body: JSON.stringify({ zoneId: lazienkaId, checked: true }),
      },
      zofiaCookie,
    );
    expect(checkAllZofia.res.status).toBe(200);

    const signZofia = await apiCall(
      '/api/zones/sign',
      {
        method: 'POST',
        body: JSON.stringify({ zoneId: lazienkaId, signed: true }),
      },
      zofiaCookie,
    );
    expect(signZofia.res.status).toBe(200);
    expect(signZofia.data.currentSignatures).toHaveLength(1);

    // 8. Drugi niezależny dom (Dom 2) z automatycznie wygenerowanym kodem — pełna izolacja między domami!
    const createHome2 = await apiCall('/api/homes/create', {
      method: 'POST',
      body: JSON.stringify({
        homeName: 'Dom na Mokotowie',
        username: 'piotr',
        displayName: 'Piotr',
        password: 'HasloPiotra1!',
        participatesInRotation: false,
        createStarterEmptyZones: true,
      }),
    });
    expect(createHome2.res.status).toBe(201);
    const admin2Cookie = (createHome2.res.headers.get('set-cookie') ?? '').split(';')[0];
    expect(createHome2.data.state.home.inviteCode).toMatch(/^DOM-[A-Z0-9]{6,8}$/);
    expect(createHome2.data.state.zones).toHaveLength(3);
    expect(createHome2.data.state.tasks).toHaveLength(0);
    expect(createHome2.data.state.members).toHaveLength(1);
    expect(createHome2.data.state.settings.rotationOrder).toEqual([]);

    // Admin Domu 2 nie może dodać zadania do strefy w Domu 1 -> 404
    const crossHomeHack = await apiCall(
      '/api/zone-tasks',
      {
        method: 'POST',
        body: JSON.stringify({ zoneId: lazienkaId, title: 'Włam z innego domu' }),
      },
      admin2Cookie,
    );
    expect(crossHomeHack.res.status).toBe(404);

    // Admin Domu 2 dodaje ręcznie domownika do swojego domu -> automatycznie trafia do rotacji Domu 2
    const manualMember = await apiCall(
      '/api/admin/users',
      {
        method: 'POST',
        body: JSON.stringify({
          username: 'karolina',
          displayName: 'Karolina',
          password: 'Karolina123!',
          participatesInRotation: true,
        }),
      },
      admin2Cookie,
    );
    expect(manualMember.res.status).toBe(201);
    expect(manualMember.data.members).toHaveLength(2);
    expect(manualMember.data.settings.rotationOrder).toHaveLength(1);
  });

  it('nie używa localStorage ani żadnych dawnych imion w kodzie źródłowym src/ i server/', () => {
    const collectFiles = (dir: string): string[] => {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      return entries.flatMap((entry) => {
        const full = path.join(dir, entry.name);
        return entry.isDirectory() ? collectFiles(full) : [full];
      });
    };
    const rootDir = path.resolve(import.meta.dirname, '..');
    const files = [
      ...collectFiles(path.join(rootDir, 'src')),
      ...collectFiles(path.join(rootDir, 'server')),
    ];
    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      expect(content).not.toMatch(/\blocalStorage\b/);
      expect(content).not.toMatch(/\b(Hania|Marta|Oliwia|hania|marta|oliwia|sierot)\b/);
    }
  });
});
