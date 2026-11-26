-- Import provenance: append-only batches and rows (ADR 0010).
--
-- A batch records the uploaded file fingerprint; rows record their original row number and
-- fingerprint so retries skip work already done. Imports create Card Copies and never mutate
-- existing ones.

create table public.import_batches (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null default auth.uid() references public.profiles (id) on delete restrict,
  source text not null check (source in ('manabox', 'csv', 'text')),
  file_name text,
  file_fingerprint text not null check (length(btrim(file_fingerprint)) > 0),
  status public.import_status not null default 'pending',
  row_count integer not null default 0 check (row_count >= 0),
  imported_count integer not null default 0 check (imported_count >= 0),
  skipped_count integer not null default 0 check (skipped_count >= 0),
  error text,
  applied_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- The same User cannot create two batches for the same file; a retry resumes the batch.
  unique (creator_id, file_fingerprint)
);

comment on table public.import_batches is
  'One reviewed upload of a collection file, keyed by file fingerprint so retries can resume instead of duplicating copies (ADR 0010).';

create table public.import_rows (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.import_batches (id) on delete restrict,
  row_number integer not null check (row_number > 0),
  row_fingerprint text,
  raw jsonb not null default '{}'::jsonb,
  status public.import_row_status not null default 'pending',
  card_copy_id uuid references public.card_copies (id) on delete restrict,
  resolution jsonb,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (batch_id, row_number)
);

comment on table public.import_rows is
  'Original rows and resolution state for an Import Batch, including the Card Copy created by each imported row.';
