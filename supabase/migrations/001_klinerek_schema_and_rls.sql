-- ============================================================================
-- Klinerek – Domy (wersja wielodomowa, bez predefiniowanych osób ani zadań)
-- Kompletny schemat PostgreSQL + Row Level Security (RLS) + Realtime
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Tabele wielodomowe (ZERO predefiniowanych danych)
CREATE TABLE IF NOT EXISTS public.homes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 60),
  invite_code TEXT NOT NULL UNIQUE,
  anchor_week_start DATE NOT NULL,
  rotation_order UUID[] NOT NULL DEFAULT '{}'::uuid[],
  theme_colors JSONB NOT NULL DEFAULT '{"brandPrimary":"#b84a39","secondaryAccent":"#1d647c","tertiaryAccent":"#573d8e"}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  home_id UUID NOT NULL REFERENCES public.homes(id) ON DELETE CASCADE,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'admin')),
  participates_in_rotation BOOLEAN NOT NULL DEFAULT true,
  avatar_key TEXT NOT NULL DEFAULT 'cat',
  accent_color TEXT NOT NULL DEFAULT '#c2593f',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.zones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  home_id UUID NOT NULL REFERENCES public.homes(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 2 AND 50),
  subtitle TEXT NOT NULL DEFAULT '',
  icon_key TEXT NOT NULL DEFAULT 'sparkles',
  accent_color TEXT NOT NULL DEFAULT '#b84a39',
  sort_order INTEGER NOT NULL DEFAULT 1,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.zone_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  home_id UUID NOT NULL REFERENCES public.homes(id) ON DELETE CASCADE,
  zone_id UUID NOT NULL REFERENCES public.zones(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 220),
  sort_order INTEGER NOT NULL DEFAULT 1,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.personal_tasks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  home_id UUID NOT NULL REFERENCES public.homes(id) ON DELETE CASCADE,
  assigned_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_by_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 220),
  is_checked BOOLEAN NOT NULL DEFAULT false,
  checked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.home_rules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  home_id UUID NOT NULL REFERENCES public.homes(id) ON DELETE CASCADE,
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 160),
  who TEXT NOT NULL DEFAULT 'Wszyscy domownicy',
  note TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.week_assignments (
  home_id UUID NOT NULL REFERENCES public.homes(id) ON DELETE CASCADE,
  week_start DATE NOT NULL,
  zone_id UUID NOT NULL REFERENCES public.zones(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  PRIMARY KEY (home_id, week_start, zone_id)
);

CREATE TABLE IF NOT EXISTS public.week_task_checks (
  home_id UUID NOT NULL REFERENCES public.homes(id) ON DELETE CASCADE,
  week_start DATE NOT NULL,
  task_id UUID NOT NULL REFERENCES public.zone_tasks(id) ON DELETE CASCADE,
  zone_id UUID NOT NULL REFERENCES public.zones(id) ON DELETE CASCADE,
  checked_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  checked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (home_id, week_start, task_id)
);

CREATE TABLE IF NOT EXISTS public.week_signatures (
  home_id UUID NOT NULL REFERENCES public.homes(id) ON DELETE CASCADE,
  week_start DATE NOT NULL,
  zone_id UUID NOT NULL REFERENCES public.zones(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  signed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_count INTEGER NOT NULL,
  total_count INTEGER NOT NULL,
  PRIMARY KEY (home_id, week_start, zone_id)
);

-- 2. Funkcje pomocnicze i RPC tworzenia / dołączania do domu
CREATE OR REPLACE FUNCTION public.my_home_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT home_id FROM public.profiles WHERE id = auth.uid();
$$;

CREATE OR REPLACE FUNCTION public.is_my_home_admin(p_home_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND home_id = p_home_id AND role = 'admin'
  );
$$;

CREATE OR REPLACE FUNCTION public.bootstrap_new_home(
  p_home_name TEXT,
  p_invite_code TEXT,
  p_anchor_week DATE,
  p_username TEXT,
  p_display_name TEXT,
  p_avatar_key TEXT,
  p_accent_color TEXT,
  p_participates BOOLEAN
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_home_id UUID := gen_random_uuid();
  v_code TEXT;
  v_order UUID[];
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Wymagane uwierzytelnienie.';
  END IF;

  v_code := COALESCE(NULLIF(trim(p_invite_code), ''), 'DOM-' || upper(substr(encode(gen_random_bytes(4), 'hex'), 1, 6)));
  v_order := CASE WHEN p_participates THEN ARRAY[v_uid] ELSE '{}'::uuid[] END;

  INSERT INTO public.homes (id, name, invite_code, anchor_week_start, rotation_order)
  VALUES (v_home_id, trim(p_home_name), v_code, p_anchor_week, v_order);

  INSERT INTO public.profiles (id, home_id, username, display_name, role, participates_in_rotation, avatar_key, accent_color)
  VALUES (v_uid, v_home_id, lower(trim(p_username)), trim(p_display_name), 'admin', p_participates, p_avatar_key, p_accent_color);

  RETURN v_home_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.join_home_by_code(
  p_invite_code TEXT,
  p_username TEXT,
  p_display_name TEXT,
  p_avatar_key TEXT,
  p_accent_color TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_home_id UUID;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Wymagane uwierzytelnienie.';
  END IF;

  SELECT id INTO v_home_id
  FROM public.homes
  WHERE lower(trim(invite_code)) = lower(trim(p_invite_code));

  IF v_home_id IS NULL THEN
    RAISE EXCEPTION 'Nie znaleziono domu o podanym kodzie dostępu.';
  END IF;

  INSERT INTO public.profiles (id, home_id, username, display_name, role, participates_in_rotation, avatar_key, accent_color)
  VALUES (v_uid, v_home_id, lower(trim(p_username)), trim(p_display_name), 'member', true, p_avatar_key, p_accent_color);

  UPDATE public.homes
  SET rotation_order = array_append(rotation_order, v_uid), updated_at = now()
  WHERE id = v_home_id;

  RETURN v_home_id;
END;
$$;

-- 3. Izolacja wielodomowa Row Level Security (RLS)
ALTER TABLE public.homes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.zones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.zone_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.personal_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.home_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.week_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.week_task_checks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.week_signatures ENABLE ROW LEVEL SECURITY;

CREATE POLICY homes_select ON public.homes FOR SELECT TO authenticated USING (id = public.my_home_id());
CREATE POLICY homes_update ON public.homes FOR UPDATE TO authenticated USING (public.is_my_home_admin(id)) WITH CHECK (public.is_my_home_admin(id));

CREATE POLICY profiles_select ON public.profiles FOR SELECT TO authenticated USING (home_id = public.my_home_id());
CREATE POLICY profiles_update ON public.profiles FOR UPDATE TO authenticated USING (public.is_my_home_admin(home_id)) WITH CHECK (public.is_my_home_admin(home_id));
CREATE POLICY profiles_delete ON public.profiles FOR DELETE TO authenticated USING (public.is_my_home_admin(home_id) AND id <> auth.uid());

CREATE POLICY zones_select ON public.zones FOR SELECT TO authenticated USING (home_id = public.my_home_id());
CREATE POLICY zones_admin_all ON public.zones FOR ALL TO authenticated USING (public.is_my_home_admin(home_id)) WITH CHECK (public.is_my_home_admin(home_id));

CREATE POLICY zone_tasks_home_all ON public.zone_tasks FOR ALL TO authenticated USING (home_id = public.my_home_id()) WITH CHECK (home_id = public.my_home_id());
CREATE POLICY personal_tasks_select ON public.personal_tasks FOR SELECT TO authenticated USING (home_id = public.my_home_id());
CREATE POLICY personal_tasks_write ON public.personal_tasks FOR ALL TO authenticated
  USING (home_id = public.my_home_id() AND (assigned_user_id = auth.uid() OR public.is_my_home_admin(home_id)))
  WITH CHECK (home_id = public.my_home_id() AND (assigned_user_id = auth.uid() OR public.is_my_home_admin(home_id)));

CREATE POLICY home_rules_select ON public.home_rules FOR SELECT TO authenticated USING (home_id = public.my_home_id());
CREATE POLICY home_rules_admin ON public.home_rules FOR ALL TO authenticated USING (public.is_my_home_admin(home_id)) WITH CHECK (public.is_my_home_admin(home_id));

CREATE POLICY week_assignments_home ON public.week_assignments FOR ALL TO authenticated USING (home_id = public.my_home_id()) WITH CHECK (home_id = public.my_home_id());
CREATE POLICY week_checks_home ON public.week_task_checks FOR ALL TO authenticated USING (home_id = public.my_home_id()) WITH CHECK (home_id = public.my_home_id());
CREATE POLICY week_sigs_home ON public.week_signatures FOR ALL TO authenticated USING (home_id = public.my_home_id()) WITH CHECK (home_id = public.my_home_id());

-- 4. Realtime
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.homes; EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.profiles; EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.zones; EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.zone_tasks; EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.personal_tasks; EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.home_rules; EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.week_assignments; EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.week_task_checks; EXCEPTION WHEN duplicate_object THEN NULL; END;
    BEGIN ALTER PUBLICATION supabase_realtime ADD TABLE public.week_signatures; EXCEPTION WHEN duplicate_object THEN NULL; END;
  END IF;
END;
$$;
