-- Bruno AI Control: platform settings, knowledge articles, question logs, and answer cache.
--
-- Platform configuration only. Question logs carry tenant_id for company isolation
-- of usage history; authenticated company users cannot read these tables.
-- Chat, feedback, and launcher availability go through signed-in API routes.
--
-- Idempotent: CREATE IF NOT EXISTS, DROP POLICY IF EXISTS, ON CONFLICT DO NOTHING.

-- ---------------------------------------------------------------------------
-- Settings (singleton)
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.bruno_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  enabled boolean NOT NULL DEFAULT true,
  greeting text NOT NULL DEFAULT 'Hi, I''m Bruno! Ask me anything about loads, billing, fuel, or settings.',
  personality_prompt text NOT NULL DEFAULT 'Be friendly and concise. Never share one company''s data with another.',
  monthly_spend_cap_usd numeric(12, 4) NOT NULL DEFAULT 50 CHECK (monthly_spend_cap_usd >= 0 AND monthly_spend_cap_usd <= 100000),
  plan_limits jsonb NOT NULL DEFAULT jsonb_build_object(
    'dailyQuestionsPerUser', 50,
    'solo', jsonb_build_object('enabled', false),
    'fleet', jsonb_build_object('enabled', true),
    'enterprise', jsonb_build_object('enabled', true)
  ),
  starter_chips jsonb NOT NULL DEFAULT '["How do I create a load?","How does Load Billing work?","How do I upload fuel receipts?"]'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_by uuid REFERENCES auth.users (id)
);

COMMENT ON TABLE public.bruno_settings IS
  'Singleton Bruno control row. enabled is the master switch. plan_limits gates Solo / Fleet / Enterprise access and the daily question cap.';

INSERT INTO public.bruno_settings (id)
VALUES (true)
ON CONFLICT (id) DO NOTHING;

DROP TRIGGER IF EXISTS trg_bruno_settings_set_updated_at ON public.bruno_settings;
CREATE TRIGGER trg_bruno_settings_set_updated_at
  BEFORE UPDATE ON public.bruno_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Knowledge articles
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.bruno_knowledge_articles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 160),
  category text NOT NULL CHECK (char_length(trim(category)) BETWEEN 1 AND 40),
  content text NOT NULL CHECK (char_length(trim(content)) BETWEEN 1 AND 20000),
  attachment_name text CHECK (attachment_name IS NULL OR char_length(trim(attachment_name)) BETWEEN 1 AND 240),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('published', 'draft')),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now(),
  updated_by uuid REFERENCES auth.users (id)
);

COMMENT ON TABLE public.bruno_knowledge_articles IS
  'Help articles Bruno can quote. Only published rows are injected into the assistant prompt.';

CREATE UNIQUE INDEX IF NOT EXISTS bruno_knowledge_articles_title_key
  ON public.bruno_knowledge_articles (title);

CREATE INDEX IF NOT EXISTS bruno_knowledge_articles_status_updated_idx
  ON public.bruno_knowledge_articles (status, updated_at DESC);

DROP TRIGGER IF EXISTS trg_bruno_knowledge_articles_set_updated_at ON public.bruno_knowledge_articles;
CREATE TRIGGER trg_bruno_knowledge_articles_set_updated_at
  BEFORE UPDATE ON public.bruno_knowledge_articles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Question logs
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.bruno_question_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid REFERENCES public.tenants (id) ON DELETE SET NULL,
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  screen_path text CHECK (screen_path IS NULL OR char_length(screen_path) BETWEEN 1 AND 200),
  question text NOT NULL CHECK (char_length(trim(question)) BETWEEN 1 AND 1000),
  answer text NOT NULL CHECK (char_length(answer) BETWEEN 0 AND 8000),
  helpful boolean,
  needs_answer boolean NOT NULL DEFAULT false,
  resolved boolean NOT NULL DEFAULT false,
  cache_hit boolean NOT NULL DEFAULT false,
  input_tokens integer NOT NULL DEFAULT 0 CHECK (input_tokens >= 0),
  output_tokens integer NOT NULL DEFAULT 0 CHECK (output_tokens >= 0),
  estimated_cost_usd numeric(12, 8) NOT NULL DEFAULT 0 CHECK (estimated_cost_usd >= 0),
  created_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

COMMENT ON TABLE public.bruno_question_logs IS
  'One row per Bruno question. needs_answer flags thumbs-down or uncertain replies for the unanswered queue.';

CREATE INDEX IF NOT EXISTS bruno_question_logs_created_idx
  ON public.bruno_question_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS bruno_question_logs_user_created_idx
  ON public.bruno_question_logs (user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS bruno_question_logs_needs_answer_idx
  ON public.bruno_question_logs (needs_answer, resolved, created_at DESC)
  WHERE needs_answer AND NOT resolved;

-- ---------------------------------------------------------------------------
-- Answer cache
-- ---------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.bruno_answer_cache (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  normalized_question text NOT NULL CHECK (char_length(trim(normalized_question)) BETWEEN 1 AND 1000),
  screen_context text NOT NULL DEFAULT '' CHECK (char_length(screen_context) <= 80),
  answer text NOT NULL CHECK (char_length(trim(answer)) BETWEEN 1 AND 8000),
  article_id uuid REFERENCES public.bruno_knowledge_articles (id) ON DELETE SET NULL,
  hit_count integer NOT NULL DEFAULT 0 CHECK (hit_count >= 0),
  updated_at timestamptz NOT NULL DEFAULT pg_catalog.now()
);

COMMENT ON TABLE public.bruno_answer_cache IS
  'Repeat FAQ answers. Matched before calling the model so identical questions cost nothing.';

CREATE UNIQUE INDEX IF NOT EXISTS bruno_answer_cache_question_screen_key
  ON public.bruno_answer_cache (normalized_question, screen_context);

DROP TRIGGER IF EXISTS trg_bruno_answer_cache_set_updated_at ON public.bruno_answer_cache;
CREATE TRIGGER trg_bruno_answer_cache_set_updated_at
  BEFORE UPDATE ON public.bruno_answer_cache
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Seed help articles
-- ---------------------------------------------------------------------------

INSERT INTO public.bruno_knowledge_articles (title, category, content, status)
VALUES
  ('Finding Your Way', 'Settings', 'Finding Your Way

The left sidebar is on every signed-in page.

- Dashboard opens Fleet Overview at the home page.
- Apps: Loads (Loads, Billing, Reports, History), Fuel & IFTA, Maintenance, Settlements, Mailbox, and Chat.
- User: Profile, Settings, and Contacts.
- Settings expands to Account, Costs, Import, Integrations, Company keys, and Security. The Company keys item is the short menu label between Integrations and Security. Call that screen Company keys. Never use an acronym for it.
- The top bar has search, a round blue Quick Add button (+), mail, alerts, and the profile menu.
- Quick Add choices: New Load, Log Fuel, Add Maintenance, Import RateCon.', 'published'),
  ('Dashboard (Fleet Overview)', 'Dashboard', 'Dashboard (Fleet Overview)

The home page is Fleet Overview.

- Trucks in Route shows trucks currently moving out of the fleet size. Total Loads and Delivered sit beside it. Each card has its own period menu.
- The profitability card shows This month with Total Gross, Fuel & Costs, and Net Profit, plus a This week chart of revenue against fuel and cost. Under that is a Fuel and MPG snapshot: Gallons, Avg Price, and MPG.
- Total gross is linehaul plus fuel surcharge plus accessorials. Net profit on this card is the sum of each load''s carrier gross for the month. Fuel & Costs is total gross minus that net profit. If the company has no figures yet, the card stays empty. Do not invent numbers.
- The United States map colors states Strong, Average, Weak, or No loads. It is a visual on the dashboard, not a separate finished report.
- Statistics sits beside the map.
- Latest loads lists recent loads. Open a row to see that load.
- Recent Documents lists files already saved on loads.', 'published'),
  ('Creating & Managing Loads', 'Loads', 'Creating & Managing Loads

Open Loads from the sidebar, or the Loads tab at the top of the loads area.

- + New Load and Import rate confirmation both open the import screen.
- Summary cards: This Week (count and the carrier''s linehaul share), This Month, Delivered (with "Awaiting settlement"), and Settled. The week and month dollars are the carrier share of linehaul only. Fuel surcharge is not included. The share percent is Revenue Share % on the Company tab. When a load has no share saved, Tevu uses 65%.
- Search: "Search Load #, Agency #, Truck #, Trailer #, City, Agent, Driver".
- Date menu: This Week, Last Week, This Month, Last Month, Year to Date, All. The table starts on This Month.
- Status menu: All Statuses, Booked, Picked Up, In Route, Delivered, Settled.
- Filter opens date choices (All, This Week, Last Week, This Month, Last Month, Year to Date, Custom), newest or oldest, and which columns show. Reset Defaults restores the columns.
- Drafts appears only after an import was started and not saved. It returns to the import screen.
- Columns can include Freight Bill #, Status, Agent, Driver, Dispatch, Pickup, Delivery, RPM, POD, and Rate Con. Drivers do not see RPM or other money columns.
- Dispatch toggles between Not Sent and Confirmed.
- The status control on a row changes Booked, Picked Up, In Route, Delivered, or Settled.
- Select a row and use the trash control to delete. Only a company owner sees delete.
- Open a load by choosing its row.', 'published'),
  ('Create a Load', 'Loads', 'Create a Load

1. From Loads, choose + New Load or Import rate confirmation. Quick Add → New Load and Quick Add → Import RateCon open the same screen.
2. The screen is titled Upload a rate confirmation. Tap or drop a PDF. PDF only, up to 10 MB.
3. Try sample rate con fills the practice fields without a file.
4. Review Extracted fields. Edit anything that needs review. Carrier gross and RPM update as you type. Fields include freight bill, pickup and delivery cities and states, dates, miles, linehaul, fuel surcharge, accessorials, revenue share, and the broker or agent.
5. Choose Save load.
6. If this login is not linked to a company, the sample can still be tried, but the load cannot be saved.

Settings → Import also has Rate Confirmation Email Forwarding. When the forwarding address is shown, copy it and forward rate confirmations to that address. The same Import page has CSV & PDF Import Settings. Choosing a CSV or PDF up to 10 MB checks the file, then opens the load import screen. It does not fill the form by itself.

There is no second create-load form. Both header buttons use this import screen.', 'published'),
  ('Load Detail and Status', 'Loads', 'Load Detail and Status

A load page shows a stepper: Booked, Picked Up, En Route, Delivered.

- When the load is Booked, choose Mark Picked Up. Tevu saves the pickup date and time.
- When the truck is moving, set the status to In Route from the status control on the Loads list.
- When the load is In Route, the load page shows Mark Delivered & Scan POD. That saves the delivery date and time, then opens the camera or a file upload for the signed POD.
- When the load is already Delivered or Settled, the page shows that delivery was recorded. There is no second delivery button.
- Documents: Rate Confirmation, BOL, and POD. Rate Confirmation and dollar amounts are visible to company owners and dispatchers. Drivers do not see them. BOL can be uploaded or opened. POD states are POD Pending, POD Uploaded, and POD Missing.
- Settled means the load is paid. It is a status on the list, not a driving button on the load page.', 'published'),
  ('Load Billing & Driver Privacy', 'Billing', 'Load Billing & Driver Privacy

Open Loads → Billing. Drivers do not see this tab and are returned to Loads. Company owners and dispatchers do see it.

- Cards: Year to Date, Outstanding, Paid This Month, Overdue.
- Status chips: Outstanding, Overdue, Paid, Review, All.
- Search: "Search Load #, Agent…".
- Filter limits by payment-due dates and columns.
- + New Invoice: pick the load, the payment due date, and the amount, then Save invoice.
- Import Settlement: enter the load number, the amount, and the date received, then Save settlement.

How a row is classified:

- Billed amount is the saved invoice amount, or the load''s carrier gross when no invoice was saved.
- Amount received is the settlement amount. A Settled load with nothing else entered counts as fully received.
- Open balance is billed minus received, and it never goes below zero.
- Paid: received covers the billed amount and the open balance is zero, or the load is Settled with no open balance.
- Review: some money was received and a balance remains.
- Overdue: the payment due date is before today and a balance remains.
- Otherwise the row is Outstanding.
- A load appears on Billing when it has a due date, an invoice, money received, or the status Delivered or Settled.

Billing does not calculate profit. Profit is the Dashboard profitability card, described above. Do not invent a profit formula on Billing.', 'published'),
  ('Reports and History', 'Loads', 'Reports and History

Loads → Reports says load reports will appear here. Nothing is listed yet.
Loads → History says load activity history will appear here. Nothing is listed yet.
Do not invent report names or a history feed.', 'published'),
  ('Settlements', 'Settlements', 'Settlements

The Settlements item in the sidebar is a placeholder: "No settlements yet." Weekly pay is not listed there. To record money received on a load, use Billing → Import Settlement.', 'published'),
  ('Contacts', 'Settings', 'Contacts

Contacts is in the sidebar under User.

- Search Contacts, and add a contact with name, company, occupation, email, phone, address, and city and state.
- Open a contact for Notes, Previous Conversations, and Loads / Activity.
- Deleting a contact removes that contact''s notes and conversation history.
- Contacts belong to the company. An account with no company does not get a list.', 'published'),
  ('Mailbox and Chat', 'Settings', 'Mailbox and Chat

Mailbox is in the sidebar. Folders include Inbox, Sent, Drafts, Spam, Trash, and Archive. You can compose, reply, reply all, forward, star a message, and attach files.

Chat is in the sidebar. Open it to message people in the company. Do not invent extra chat tools.', 'published'),
  ('Fuel Receipts & IFTA', 'Fuel', 'Fuel Receipts & IFTA

Fuel & IFTA in the sidebar, and Quick Add → Log Fuel, open a placeholder. The page says "No fuel entries yet." Gallons, jurisdiction miles, and quarterly summaries are not listed there yet.

What does exist:

- The Dashboard profitability card includes a Fuel and MPG snapshot when the company already has fuel figures.
- Settings → Costs is the Cost Profile: average fuel price, average truck MPG, other costs per mile, target profit margin, estimated annual miles, monthly insurance, annual permits plates and IFTA, truck and trailer payment, and other fixed monthly costs. Save Cost Profile stores the planning numbers. It is not a receipt list.
- Settings → Integrations shows ELD / Telematics, Fuel Cards, and Accounting. Each card says Coming soon and the button stays disabled.

Do not invent a receipt camera, a fuel table, or a connected fuel card on the Fuel page.', 'published'),
  ('Maintenance', 'Maintenance', 'Maintenance

Maintenance in the sidebar, and Quick Add → Add Maintenance, open a placeholder titled Maintenance & Compliance. It says "No maintenance items yet." Inspections and expirations are not listed yet. Preferences can toggle maintenance reminders, but the list itself is empty.', 'published'),
  ('Sidebar Auto-Close & Settings', 'Settings', 'Sidebar Auto-Close & Settings

Settings opens Account settings.

Account tabs:

- Personal: name and profile details.
- Company: shown to people allowed to manage the company. Fields are company logo, Company Name, Company Address, City, State, ZIP Code, Company Phone, Company Email, MC Number, USDOT Number, Truck / Unit #, and Revenue Share %. Week Period Definition sets which day the week starts. That week drives the This Week cards on Loads.
- Payment details and Subscription: shown to people allowed to manage the company''s plan.
- Preferences: appearance and notifications.

Preferences → Navigation Position:

- Vertical: sidebar stays open on a computer.
- Horizontal: links move to the top.
- Collapsible: sidebar can shrink.
- Auto-Close: the sidebar stays open while you work, then collapses after you are idle. The default wait is 60 seconds. The stepper next to Auto-Close changes the wait in steps of 5 seconds, from 5 seconds up to 10 minutes. Activity in the page restarts the wait while the sidebar is open. It does not open itself just because you scroll.

Other preferences: Full or Box layout, left-to-right or right-to-left, navbar Sticky, Floating, or Static, route animation, language (English, Portuguese, or Spanish), hide the left navigation, email notifications, settlement alerts, compliance reminders, and maintenance reminders.

Settings → Costs is the Cost Profile above.
Settings → Import is rate-confirmation forwarding plus the CSV and PDF handoff to the load import screen.
Settings → Integrations is the Coming soon cards above.
Settings → Security is where you change your password and manage passkeys.
Company keys is where a company owner creates keys for the company. Call it Company keys.

Invite a driver from the launch screen, before Enter Tevu Dashboard. The block is titled Invite your team, and the button is Invite team member. Choose Email or a share link. Roles are Admin, Dispatch, Accounting, and Driver. Pick Driver, then send the email or copy the link. Drivers can open Loads but do not see Billing, RPM, or rate amounts. Admin, Dispatch, and Accounting can see billing. There is no Invite button on the Settings pages after launch. Do not send someone looking for one there.', 'published'),
  ('What Bruno Cannot Do', 'Settings', 'What Bruno Cannot Do

- Reports, History, Fuel & IFTA, Maintenance, and the Settlements sidebar page are empty shells.
- Integrations cannot be connected yet.
- Bruno cannot open a load, save an invoice, or send an invite for the person.
- Bruno cannot see which role the person has. When money, Billing, or rates come up, say that drivers do not see those screens and owners and dispatchers do.', 'published')
ON CONFLICT (title) DO NOTHING;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- Only platform super admins may read or write these tables from a client
-- session. Signed-in company users use server API routes (service role).
-- ---------------------------------------------------------------------------

ALTER TABLE public.bruno_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bruno_settings FORCE ROW LEVEL SECURITY;

ALTER TABLE public.bruno_knowledge_articles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bruno_knowledge_articles FORCE ROW LEVEL SECURITY;

ALTER TABLE public.bruno_question_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bruno_question_logs FORCE ROW LEVEL SECURITY;

ALTER TABLE public.bruno_answer_cache ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bruno_answer_cache FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS bruno_settings_admin_all ON public.bruno_settings;
CREATE POLICY bruno_settings_admin_all
  ON public.bruno_settings
  FOR ALL
  TO authenticated
  USING ((SELECT public.is_platform_super_admin()))
  WITH CHECK ((SELECT public.is_platform_super_admin()));

DROP POLICY IF EXISTS bruno_knowledge_articles_admin_all ON public.bruno_knowledge_articles;
CREATE POLICY bruno_knowledge_articles_admin_all
  ON public.bruno_knowledge_articles
  FOR ALL
  TO authenticated
  USING ((SELECT public.is_platform_super_admin()))
  WITH CHECK ((SELECT public.is_platform_super_admin()));

DROP POLICY IF EXISTS bruno_question_logs_admin_all ON public.bruno_question_logs;
CREATE POLICY bruno_question_logs_admin_all
  ON public.bruno_question_logs
  FOR ALL
  TO authenticated
  USING ((SELECT public.is_platform_super_admin()))
  WITH CHECK ((SELECT public.is_platform_super_admin()));

DROP POLICY IF EXISTS bruno_answer_cache_admin_all ON public.bruno_answer_cache;
CREATE POLICY bruno_answer_cache_admin_all
  ON public.bruno_answer_cache
  FOR ALL
  TO authenticated
  USING ((SELECT public.is_platform_super_admin()))
  WITH CHECK ((SELECT public.is_platform_super_admin()));

REVOKE ALL ON TABLE public.bruno_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT, UPDATE ON TABLE public.bruno_settings TO authenticated;

REVOKE ALL ON TABLE public.bruno_knowledge_articles FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.bruno_knowledge_articles TO authenticated;

REVOKE ALL ON TABLE public.bruno_question_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.bruno_question_logs TO authenticated;

REVOKE ALL ON TABLE public.bruno_answer_cache FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.bruno_answer_cache TO authenticated;

GRANT ALL ON TABLE public.bruno_settings TO service_role;
GRANT ALL ON TABLE public.bruno_knowledge_articles TO service_role;
GRANT ALL ON TABLE public.bruno_question_logs TO service_role;
GRANT ALL ON TABLE public.bruno_answer_cache TO service_role;
