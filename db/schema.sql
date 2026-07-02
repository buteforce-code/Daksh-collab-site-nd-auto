-- ============================================================
-- Idea Throne — Supabase (Postgres) schema
-- Run in Supabase SQL editor (or psql). Safe to re-run.
-- ============================================================

-- MEMBERS ----------------------------------------------------
CREATE TABLE IF NOT EXISTS public.members (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  full_name    text        NOT NULL,
  mobile       text        NOT NULL UNIQUE,                 -- +91XXXXXXXXXX ; UNIQUE drives WF1 ON CONFLICT
  consent_ts   timestamptz,
  paid_status  text        NOT NULL DEFAULT 'trial'
                 CHECK (paid_status IN ('trial','active','expired','free')),
  tier         text,
  joined_at    timestamptz NOT NULL DEFAULT now(),
  opt_out      boolean     NOT NULL DEFAULT false
);
CREATE INDEX IF NOT EXISTS idx_members_active
  ON public.members (paid_status) WHERE opt_out = false;

-- SESSIONS ---------------------------------------------------
CREATE TABLE IF NOT EXISTS public.sessions (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  date         date        NOT NULL,                        -- IST calendar date of the lecture
  topic        text        NOT NULL,
  zoom_link    text,
  youtube_link text,
  status       text        NOT NULL DEFAULT 'scheduled'
                 CHECK (status IN ('scheduled','live','done','cancelled'))
);
-- One session per day keeps WF2/WF3 lookups unambiguous (drop if you run multiple/day).
CREATE UNIQUE INDEX IF NOT EXISTS uq_sessions_date ON public.sessions (date);

-- ATTENDANCE -------------------------------------------------
CREATE TABLE IF NOT EXISTS public.attendance (
  session_id  bigint  NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
  member_id   bigint  NOT NULL REFERENCES public.members(id)  ON DELETE CASCADE,
  attended    boolean NOT NULL DEFAULT false,
  PRIMARY KEY (session_id, member_id)                        -- drives WF3 ON CONFLICT (idempotent)
);
CREATE INDEX IF NOT EXISTS idx_attendance_member ON public.attendance (member_id);
