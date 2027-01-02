-- Admin console RLS: tenant users cannot read staff tables or error logs,
-- tenants only see visibility=tenant activity for their own company,
-- and activity_log cannot be updated or deleted.

INSERT INTO auth.users (id, email) VALUES
  ('00000000-0000-4000-8000-0000000000a1', 'owner-a@example.test'),
  ('00000000-0000-4000-8000-0000000000b1', 'owner-b@example.test'),
  ('00000000-0000-4000-8000-0000000000c1', 'staff@example.test'),
  ('00000000-0000-4000-8000-0000000000e1', 'driver-a@example.test');

UPDATE public.user_profiles SET email = 'owner-a@example.test', is_platform_super_admin = false WHERE id = '00000000-0000-4000-8000-0000000000a1';
UPDATE public.user_profiles SET email = 'owner-b@example.test', is_platform_super_admin = false WHERE id = '00000000-0000-4000-8000-0000000000b1';
UPDATE public.user_profiles SET email = 'staff@example.test', full_name = 'Casey Staff', is_platform_super_admin = true WHERE id = '00000000-0000-4000-8000-0000000000c1';
UPDATE public.user_profiles SET email = 'driver-a@example.test', is_platform_super_admin = false WHERE id = '00000000-0000-4000-8000-0000000000e1';

INSERT INTO public.tenants (id, name, slug, plan_tier, status, signup_source) VALUES
  ('00000000-0000-4000-8000-0000000000d1', 'Alpha Freight', 'alpha-freight', 'solo', 'trialing', 'self_serve'),
  ('00000000-0000-4000-8000-0000000000d2', 'Bravo Freight', 'bravo-freight', 'fleet', 'active', 'admin_invite');

INSERT INTO public.tenant_memberships (tenant_id, user_id, role, status) VALUES
  ('00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000a1', 'tenant_owner', 'active'),
  ('00000000-0000-4000-8000-0000000000d2', '00000000-0000-4000-8000-0000000000b1', 'tenant_owner', 'active'),
  ('00000000-0000-4000-8000-0000000000d1', '00000000-0000-4000-8000-0000000000e1', 'driver', 'active');

INSERT INTO public.platform_staff (user_id, role, status) VALUES
  ('00000000-0000-4000-8000-0000000000c1', 'owner', 'active');

SELECT public.log_activity(
  '00000000-0000-4000-8000-0000000000d1',
  '00000000-0000-4000-8000-0000000000c1',
  'platform_staff',
  'owner',
  'tenant',
  'accounts',
  'tenant',
  '00000000-0000-4000-8000-0000000000d1',
  'account.plan_changed',
  'Tevu Support changed your plan',
  'Alpha Freight',
  NULL, NULL, NULL, NULL, NULL, NULL
);

SELECT public.log_activity(
  '00000000-0000-4000-8000-0000000000d1',
  '00000000-0000-4000-8000-0000000000c1',
  'platform_staff',
  'owner',
  'platform_only',
  'accounts',
  'note',
  'n1',
  'account.note_added',
  'Added an internal note',
  'Alpha Freight',
  NULL, NULL, NULL, NULL, NULL, NULL
);

SELECT public.log_activity(
  '00000000-0000-4000-8000-0000000000d2',
  '00000000-0000-4000-8000-0000000000b1',
  'tenant_user',
  'tenant_owner',
  'tenant',
  'accounts',
  'tenant',
  '00000000-0000-4000-8000-0000000000d2',
  'account.created_self_serve',
  'Account created',
  'Bravo Freight',
  NULL, NULL, NULL, NULL, NULL, NULL
);

SELECT public.log_app_error(
  '00000000-0000-4000-8000-0000000000d1',
  '00000000-0000-4000-8000-0000000000a1',
  'server',
  '/loads',
  'GET',
  500,
  'Error',
  'boom for ada@example.com',
  'stack',
  'req-alpha-1',
  '1.9.0',
  'test',
  'desktop',
  'chrome',
  'fp-alpha',
  '{}'::jsonb
);
