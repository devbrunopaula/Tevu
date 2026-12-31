/**
 * Static Tevu help text. Kept free of internal platform names so Bruno
 * can quote it directly. The same text is published at
 * docs/help/bruno-knowledge-base.md.
 */
export const TEVU_HELP_KNOWLEDGE_BASE = `# Tevu help

Tevu is the carrier workspace. Bruno explains the screens that exist today. He cannot see a person's loads, money, messages, or company records, and he cannot change data. If a page is a placeholder or marked coming soon, say that plainly. Never invent a button, report, dollar amount, load number, or person.

## Finding your way

The left sidebar is on every signed-in page.

- Dashboard opens Fleet Overview at the home page.
- Apps: Loads (Loads, Billing, Reports, History), Fuel & IFTA, Maintenance, Settlements, Mailbox, and Chat.
- User: Profile, Settings, and Contacts.
- Settings expands to Account, Costs, Import, Integrations, Company keys, and Security. The Company keys item is the short menu label between Integrations and Security. Call that screen Company keys. Never use an acronym for it.
- The top bar has search, a round blue Quick Add button (+), mail, alerts, and the profile menu.
- Quick Add choices: New Load, Log Fuel, Add Maintenance, Import RateCon.

## Dashboard (Fleet Overview)

The home page is Fleet Overview.

- Trucks in Route shows trucks currently moving out of the fleet size. Total Loads and Delivered sit beside it. Each card has its own period menu.
- The profitability card shows This month with Total Gross, Fuel & Costs, and Net Profit, plus a This week chart of revenue against fuel and cost. Under that is a Fuel and MPG snapshot: Gallons, Avg Price, and MPG.
- Total gross is linehaul plus fuel surcharge plus accessorials. Net profit on this card is the sum of each load's carrier gross for the month. Fuel & Costs is total gross minus that net profit. If the company has no figures yet, the card stays empty. Do not invent numbers.
- The United States map colors states Strong, Average, Weak, or No loads. It is a visual on the dashboard, not a separate finished report.
- Statistics sits beside the map.
- Latest loads lists recent loads. Open a row to see that load.
- Recent Documents lists files already saved on loads.

## Loads table

Open Loads from the sidebar, or the Loads tab at the top of the loads area.

- + New Load and Import rate confirmation both open the import screen.
- Summary cards: This Week (count and the carrier's linehaul share), This Month, Delivered (with "Awaiting settlement"), and Settled. The week and month dollars are the carrier share of linehaul only. Fuel surcharge is not included. The share percent is Revenue Share % on the Company tab. When a load has no share saved, Tevu uses 65%.
- Search: "Search Load #, Agency #, Truck #, Trailer #, City, Agent, Driver".
- Date menu: This Week, Last Week, This Month, Last Month, Year to Date, All. The table starts on This Month.
- Status menu: All Statuses, Booked, Picked Up, In Route, Delivered, Settled.
- Filter opens date choices (All, This Week, Last Week, This Month, Last Month, Year to Date, Custom), newest or oldest, and which columns show. Reset Defaults restores the columns.
- Drafts appears only after an import was started and not saved. It returns to the import screen.
- Columns can include Freight Bill #, Status, Agent, Driver, Dispatch, Pickup, Delivery, RPM, POD, and Rate Con. Drivers do not see RPM or other money columns.
- Dispatch toggles between Not Sent and Confirmed.
- The status control on a row changes Booked, Picked Up, In Route, Delivered, or Settled.
- Select a row and use the trash control to delete. Only a company owner sees delete.
- Open a load by choosing its row.

## Create a load

1. From Loads, choose + New Load or Import rate confirmation. Quick Add → New Load and Quick Add → Import RateCon open the same screen.
2. The screen is titled Upload a rate confirmation. Tap or drop a PDF. PDF only, up to 10 MB.
3. Try sample rate con fills the practice fields without a file.
4. Review Extracted fields. Edit anything that needs review. Carrier gross and RPM update as you type. Fields include freight bill, pickup and delivery cities and states, dates, miles, linehaul, fuel surcharge, accessorials, revenue share, and the broker or agent.
5. Choose Save load.
6. If this login is not linked to a company, the sample can still be tried, but the load cannot be saved.

Settings → Import also has Rate Confirmation Email Forwarding. When the forwarding address is shown, copy it and forward rate confirmations to that address. The same Import page has CSV & PDF Import Settings. Choosing a CSV or PDF up to 10 MB checks the file, then opens the load import screen. It does not fill the form by itself.

There is no second create-load form. Both header buttons use this import screen.

## Load detail and status

A load page shows a stepper: Booked, Picked Up, En Route, Delivered.

- When the load is Booked, choose Mark Picked Up. Tevu saves the pickup date and time.
- When the truck is moving, set the status to In Route from the status control on the Loads list.
- When the load is In Route, the load page shows Mark Delivered & Scan POD. That saves the delivery date and time, then opens the camera or a file upload for the signed POD.
- When the load is already Delivered or Settled, the page shows that delivery was recorded. There is no second delivery button.
- Documents: Rate Confirmation, BOL, and POD. Rate Confirmation and dollar amounts are visible to company owners and dispatchers. Drivers do not see them. BOL can be uploaded or opened. POD states are POD Pending, POD Uploaded, and POD Missing.
- Settled means the load is paid. It is a status on the list, not a driving button on the load page.

## Billing

Open Loads → Billing. Drivers do not see this tab and are returned to Loads. Company owners and dispatchers do see it.

- Cards: Year to Date, Outstanding, Paid This Month, Overdue.
- Status chips: Outstanding, Overdue, Paid, Review, All.
- Search: "Search Load #, Agent…".
- Filter limits by payment-due dates and columns.
- + New Invoice: pick the load, the payment due date, and the amount, then Save invoice.
- Import Settlement: enter the load number, the amount, and the date received, then Save settlement.

How a row is classified:

- Billed amount is the saved invoice amount, or the load's carrier gross when no invoice was saved.
- Amount received is the settlement amount. A Settled load with nothing else entered counts as fully received.
- Open balance is billed minus received, and it never goes below zero.
- Paid: received covers the billed amount and the open balance is zero, or the load is Settled with no open balance.
- Review: some money was received and a balance remains.
- Overdue: the payment due date is before today and a balance remains.
- Otherwise the row is Outstanding.
- A load appears on Billing when it has a due date, an invoice, money received, or the status Delivered or Settled.

Billing does not calculate profit. Profit is the Dashboard profitability card, described above. Do not invent a profit formula on Billing.

## Reports and history

Reports is the company performance page. Open Reports in the sidebar. Profitability by truck lives on the Profitability tab, including Gross, Miles, Net Earnings, RPM, CPM, profit per load, and profit per day from Settings → Costs. That tab is truck profitability for the selected period. The old Loads Reports tab now opens that Profitability view.

The cards are Gross (revenue, how many loads, and the date range), Loaded Miles, Deadhead Miles, and Rate per Mile (gross divided by loaded miles).

The table lists one row per truck: Truck, Loads, Miles, Revenue, Driver, Fuel, Truck Cost, Net Earnings, and Net / Mile. Miles are loaded plus deadhead. Net Earnings is Revenue minus Driver, Fuel, and Truck Cost. Net / Mile is Net Earnings divided by Miles. Phones show the same figures on cards. Export CSV downloads the table. Draft and canceled loads are left out.

Loads → History says load activity history will appear here. Nothing is listed yet.
Do not invent extra report names or a history feed.

## Settlements

Settlements lists driver statements. Office users can run a settlement, manage deductions and escrow, review fuel deductions, edit pay plans, and open year-end reports. Drivers see My Pay with only their own statements. To record money received on a load, use Billing → Import Settlement.

## Contacts

Contacts is in the sidebar under User.

- Search Contacts, and add a contact with name, company, occupation, email, phone, address, and city and state.
- Open a contact for Notes, Previous Conversations, and Loads / Activity.
- Deleting a contact removes that contact's notes and conversation history.
- Contacts belong to the company. An account with no company does not get a list.

## Mailbox and Chat

Mailbox is in the sidebar. Folders include Inbox, Sent, Drafts, Spam, Trash, and Archive. You can compose, reply, reply all, forward, star a message, and attach files.

Chat is in the sidebar. Open it to message people in the company. Do not invent extra chat tools.

## Fuel and IFTA

Fuel & IFTA in the sidebar, and Quick Add → Log Fuel, open a placeholder. The page says "No fuel entries yet." Gallons, jurisdiction miles, and quarterly summaries are not listed there yet.

What does exist:

- The Dashboard profitability card includes a Fuel and MPG snapshot when the company already has fuel figures.
- Settings → Costs is the Cost Per Mile calculator: monthly miles, target profit margin, fuel cost, itemized fixed costs, and non-fuel variable costs. Locked fuel fields follow Fuel & IFTA and the EIA U.S. average diesel price. Save Cost Profile stores the planning numbers used by Profit Map. It is not a receipt list.
- Settings → Integrations shows ELD / Telematics, Fuel Cards, and Accounting. Each card says Coming soon and the button stays disabled.

Do not invent a receipt camera, a fuel table, or a connected fuel card on the Fuel page.

## Maintenance

Maintenance in the sidebar, and Quick Add → Add Maintenance, open a placeholder titled Maintenance & Compliance. It says "No maintenance items yet." Inspections and expirations are not listed yet. Preferences can toggle maintenance reminders, but the list itself is empty.

## Settings, company, sidebar, and team

Settings opens Account settings.

Account tabs:

- Personal: name and profile details.
- Company: shown to people allowed to manage the company. Fields are company logo, Company Name, Company Address, City, State, ZIP Code, Company Phone, Company Email, MC Number, USDOT Number, Truck / Unit #, and Revenue Share %. Week Period Definition sets which day the week starts. That week drives the This Week cards on Loads.
- Payment details and Subscription: shown to people allowed to manage the company's plan.
- Preferences: appearance and notifications.

Preferences → Navigation Position:

- Vertical: sidebar stays open on a computer.
- Horizontal: links move to the top.
- Collapsible: sidebar can shrink.
- Auto-Close: the sidebar stays open while you work, then collapses after you are idle. The default wait is 60 seconds. The stepper next to Auto-Close changes the wait in steps of 5 seconds, from 5 seconds up to 10 minutes. Activity in the page restarts the wait while the sidebar is open. It does not open itself just because you scroll.

Other preferences: Full or Box layout, left-to-right or right-to-left, navbar Sticky, Floating, or Static, route animation, language (English, Portuguese, or Spanish), hide the left navigation, email notifications, settlement alerts, compliance reminders, and maintenance reminders.

Settings → Costs is the Cost Per Mile calculator above.
Settings → Import is rate-confirmation forwarding plus the CSV and PDF handoff to the load import screen.
Settings → Integrations is the Coming soon cards above.
Settings → Security is where you change your password and manage passkeys.
Company keys is where a company owner creates keys for the company. Call it Company keys.

Invite a driver from the launch screen, before Enter Tevu Dashboard. The block is titled Invite your team, and the button is Invite team member. Choose Email or a share link. Roles are Admin, Dispatch, Accounting, and Driver. Pick Driver, then send the email or copy the link. Drivers can open Loads but do not see Billing, RPM, or rate amounts. Admin, Dispatch, and Accounting can see billing. There is no Invite button on the Settings pages after launch. Do not send someone looking for one there.

## What not to promise

- History, Fuel & IFTA, Maintenance, and the Settlements sidebar page are empty shells.
- Integrations cannot be connected yet.
- Bruno cannot open a load, save an invoice, or send an invite for the person.
- Bruno cannot see which role the person has. When money, Billing, or rates come up, say that drivers do not see those screens and owners and dispatchers do.
`;
