-- #4090 / #2670: bounded canonical write/readback receipt, not production data.
BEGIN;
CREATE TABLE IF NOT EXISTS public.studio_runner_database_probe (
  id integer PRIMARY KEY CHECK (id = 1),
  nonce text NOT NULL CHECK (nonce ~ '^[a-f0-9]{32}$')
);
ALTER TABLE public.studio_runner_database_probe ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.studio_runner_database_probe FROM PUBLIC, anon, authenticated, service_role;
GRANT SELECT, UPDATE (nonce) ON public.studio_runner_database_probe TO service_role;
INSERT INTO public.studio_runner_database_probe(id,nonce) VALUES (1,repeat('0',32)) ON CONFLICT (id) DO NOTHING;
COMMIT;
