# Klinerek – grafik sprzątania dla współlokatorów

Klinerek automatycznie rozdziela obowiązki między domowników. Każde mieszkanie ma własny grafik, listy zadań i kod zaproszenia. Domownicy mogą na telefonie sprawdzić swój przydział, odhaczyć zadania i potwierdzić zakończenie sprzątania.

**Technologie:** React 19 · TypeScript · Vite · Node.js · SQLite · Supabase (PostgreSQL) · Vitest

## Jak działa grafik?

1. Załóż dom, utwórz strefy sprzątania i zaproś współlokatorów kodem.
2. Dodaj zadania do stref lub przypisz je konkretnym osobom. Domownicy mogą też tworzyć własne zadania.
3. W każdy poniedziałek o północy czasu polskiego przydział stref zmienia się automatycznie.

Liczba stref nie musi odpowiadać liczbie osób. Przy dwóch osobach i trzech strefach dodatkowa strefa przypada im na zmianę. Przy czterech osobach i trzech strefach co tydzień ktoś inny ma wolne. [Algorytm rotacji](src/shared/rotation.ts) wylicza przydział na podstawie daty i kolejności uczestników.

## Dwa tryby działania

Interfejs React korzysta ze [wspólnego interfejsu backendu](src/lib/backend/types.ts). [Wybór trybu](src/lib/backend/index.ts) zależy od konfiguracji środowiska:

- **Lokalnie:** API w Node.js, baza SQLite, sesje w ciasteczkach `HttpOnly` i aktualizacje przez Server-Sent Events.
- **W chmurze:** Supabase Auth, PostgreSQL z regułami Row Level Security oraz Supabase Realtime. Domownicy dołączają kodem. Ręczne tworzenie kont przez administratora jest dostępne tylko w trybie lokalnym.

## Uruchomienie lokalne (SQLite bez zewnętrznych kluczy)

Zalecany **Node.js 24** z wbudowanym modułem `node:sqlite`. Nie musisz konfigurować pliku `.env`.

```bash
npm ci
npm run dev
```

Aplikacja uruchamia się pod adresem `http://localhost:5173`, a baza SQLite zapisuje się w pliku `data/klinerek-domy.sqlite`.

## Testy i wersja produkcyjna

Testy obejmują rotację stref, zmianę tygodnia w strefie `Europe/Warsaw` oraz działanie API z bazą SQLite w pamięci.

```bash
npm test       # uruchom testy Vitest
npm run build  # sprawdź typy i zbuduj frontend
npm start      # uruchom lokalny serwer na http://localhost:4174
```

---

## Wdrożenie w chmurze (Supabase + Vercel / Netlify)

1. Utwórz projekt w **Supabase** i w ustawieniach Auth wyłącz obowiązkowe potwierdzanie e-mail (`Confirm email`), aby logowanie samym loginem i hasłem działało natychmiast.
2. W **SQL Editor** uruchom skrypt [`supabase/migrations/001_klinerek_schema_and_rls.sql`](supabase/migrations/001_klinerek_schema_and_rls.sql).
3. Ustaw `VITE_SUPABASE_URL` i `VITE_SUPABASE_ANON_KEY` zgodnie z [`.env.example`](.env.example) w ustawieniach hostingu. Użyj publicznego klucza `anon`, nigdy `service_role`.
4. Ustaw komendę budowania `npm run build` i katalog wynikowy `dist`, a następnie wdróż aplikację.
