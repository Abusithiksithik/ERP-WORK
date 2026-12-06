-- Teacher master module. One additive, idempotent migration.
CREATE TABLE IF NOT EXISTS teachers (
  id BIGSERIAL PRIMARY KEY,
  teacher_code VARCHAR(30) UNIQUE,
  teacher_name VARCHAR(160) NOT NULL,
  mobile VARCHAR(20) NOT NULL,
  email VARCHAR(160),
  joining_date DATE,
  qualification VARCHAR(180),
  designation VARCHAR(80) NOT NULL DEFAULT 'Lecturer',
  employment_type VARCHAR(40) NOT NULL DEFAULT 'Full-time',
  experience_years NUMERIC(5,2) NOT NULL DEFAULT 0 CHECK (experience_years >= 0),
  course_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  batch_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  subjects TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_teachers_name ON teachers (LOWER(teacher_name));
CREATE INDEX IF NOT EXISTS idx_teachers_status ON teachers (status);
