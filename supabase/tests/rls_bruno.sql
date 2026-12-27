-- Company users cannot read Bruno control tables. Only platform super admins can.
-- Apply the auth stub, tenant migrations, user access, and
-- 20270206140000_bruno_ai_admin.sql first. This script checks isolation, then rolls back.

BEGIN;

CREATE FUNCTION public._dashve_test_expect(label text, actual bigint, expected bigint)
RETURNS void
LANGUAGE plpgsql
AS $$
BEGIN
  IF actual IS DISTINCT FROM expected THEN
    RAISE EXCEPTION '%: expected %, got %', label, actual, expected;
  END IF;
END;
$$;

INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-4000-8000-0000000000a1', 'owner-a@dashve.test'),
  ('00000000-0000-4000-8000-0000000000a5', 'admin@dashve.test');

UPDATE public.user_profiles
SET is_platform_super_admin = true
WHERE id = '00000000-0000-4000-8000-0000000000a5';

INSERT INTO public.tenants (id, name, slug, plan_tier) VALUES
  ('00000000-0000-4000-8000-0000000000b1', 'Company A Freight', 'company-a', 'fleet');

INSERT INTO public.tenant_memberships (tenant_id, user_id, role, status) VALUES
  ('00000000-0000-4000-8000-0000000000b1', '00000000-0000-4000-8000-0000000000a1', 'tenant_owner', 'active');

SELECT public._dashve_test_expect(
  'bruno tables force row level security',
  (SELECT count(*) FROM pg_catalog.pg_class AS relation
    JOIN pg_catalog.pg_namespace AS namespace ON namespace.oid = relation.relnamespace
    WHERE namespace.nspname = 'public'
      AND relation.relname IN ('bruno_settings', 'bruno_knowledge_articles', 'bruno_question_logs', 'bruno_answer_cache')
      AND relation.relrowsecurity
      AND relation.relforcerowsecurity),
  4
);

SELECT public._dashve_test_expect(
  'seeded help articles are present',
  (SELECT CASE WHEN count(*) >= 10 THEN 1 ELSE 0 END FROM public.bruno_knowledge_articles),
  1
);

SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('owner cannot read Bruno settings', (SELECT count(*) FROM public.bruno_settings), 0);
SELECT public._dashve_test_expect('owner cannot read help articles', (SELECT count(*) FROM public.bruno_knowledge_articles), 0);
SELECT public._dashve_test_expect('owner cannot read question logs', (SELECT count(*) FROM public.bruno_question_logs), 0);
SELECT public._dashve_test_expect('owner cannot read answer cache', (SELECT count(*) FROM public.bruno_answer_cache), 0);

DO $$
BEGIN
  UPDATE public.bruno_settings SET enabled = false WHERE id = true;
  IF FOUND THEN
    RAISE EXCEPTION 'owner updated Bruno settings';
  END IF;
END $$;

DO $$
BEGIN
  INSERT INTO public.bruno_knowledge_articles (title, category, content, status)
  VALUES ('Secret article', 'Loads', 'Do not publish this.', 'published');
  RAISE EXCEPTION 'owner inserted a help article';
EXCEPTION
  WHEN insufficient_privilege THEN
    NULL;
END $$;

RESET ROLE;
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a5', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('platform admin reads Bruno settings', (SELECT count(*) FROM public.bruno_settings), 1);

UPDATE public.bruno_settings
SET greeting = 'Hi from admin.'
WHERE id = true;

SELECT public._dashve_test_expect(
  'platform admin can update greeting',
  (SELECT count(*) FROM public.bruno_settings WHERE greeting = 'Hi from admin.'),
  1
);

INSERT INTO public.bruno_knowledge_articles (title, category, content, status)
VALUES ('Admin test article', 'Loads', 'Teach Bruno this answer.', 'published');

SELECT public._dashve_test_expect(
  'platform admin can insert a help article',
  (SELECT count(*) FROM public.bruno_knowledge_articles WHERE title = 'Admin test article'),
  1
);

RESET ROLE;
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-4000-8000-0000000000a1', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

SELECT public._dashve_test_expect('owner still cannot read admin article', (SELECT count(*) FROM public.bruno_knowledge_articles WHERE title = 'Admin test article'), 0);

RESET ROLE;
SET LOCAL ROLE service_role;

INSERT INTO public.bruno_question_logs (user_id, question, answer, needs_answer)
VALUES (
  '00000000-0000-4000-8000-0000000000a1',
  'How do I create a load?',
  'Open Loads and choose New Load.',
  false
);

SELECT public._dashve_test_expect('service role can log questions', (SELECT count(*) FROM public.bruno_question_logs), 1);

ROLLBACK;
