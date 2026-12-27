import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const header = readFileSync(path.join(process.cwd(), 'components/layouts/header.tsx'), 'utf8');
const notices = readFileSync(path.join(process.cwd(), 'components/layouts/topbar-notices.tsx'), 'utf8');
const quickAddSource = readFileSync(path.join(process.cwd(), 'components/layouts/header-quick-add.tsx'), 'utf8');
const topbar = `${header}\n${notices}`;

const missingDemoRoutes = ['/apps/calendar', '/apps/todolist', '/apps/chat', '/auth/boxed-lockscreen', '/auth/boxed-signin'];

test('the top bar does not link to Vristo demo pages that Tevu does not have', () => {
    for (const route of missingDemoRoutes) {
        assert.equal(header.includes(`'${route}'`) || header.includes(`"${route}"`) || header.includes(`\`${route}\``), false, route);
        assert.equal(header.includes(route), false, route);
    }
});

test('header navbar shows the T-mark below md and the horizontal lockup only from md up', () => {
    assert.match(header, /<TevuIcon className="[^"]*\bmd:hidden\b/);
    assert.doesNotMatch(header, /<TevuHorizontalLockup className="[^"]*\bmd:inline\b/);
    assert.match(header, /<span className="hidden shrink-0 md:inline-flex">\s*\n\s*<TevuHorizontalLockup/);
});

test('mobile top nav keeps the logo and menu on the left and pins utility icons to the right', () => {
    const row = header.match(/className="(relative flex w-full min-w-0 max-w-full items-center justify-between bg-white[^"]*)"/);
    assert.ok(row, 'top row uses justify-between so the two clusters sit on opposite sides');

    const logo = header.match(/className="(horizontal-logo flex shrink-0 items-center justify-between[^"]*)"/);
    assert.ok(logo, 'logo and hamburger stay a shrink-0 group');
    assert.match(logo[1], /\blg:hidden\b/);
    assert.match(header, /collapse-icon flex flex-none shrink-0 /);

    const utilities = header.match(/className="(flex min-w-0 flex-none items-center justify-end gap-1\.5[^"]*)"/);
    assert.ok(utilities, 'utility cluster is right-aligned on mobile');
    assert.match(utilities[1], /\bitems-center\b/);
    assert.match(utilities[1], /\bltr:ml-auto\b/);
    assert.match(utilities[1], /\brtl:mr-auto\b/);
    assert.match(utilities[1], /\bsm:flex-1\b/);
    assert.match(utilities[1], /\bsm:justify-start\b/);
    assert.match(utilities[1], /\bsm:ltr:ml-0\b/);
    assert.match(utilities[1], /\bsm:rtl:mr-0\b/);
    assert.match(utilities[1], /\bsm:gap-2\b/);
    assert.equal((utilities[1].match(/flex-1/g) || []).length, 1, 'flex-1 only returns at the sm breakpoint so mobile ml-auto can push the icons right');
    assert.match(header, /ltr:mr-auto rtl:ml-auto/);
    assert.doesNotMatch(header, /sm:ltr:mr-auto/);
    assert.doesNotMatch(header, /md:ltr:mr-0/);
    assert.doesNotMatch(header, /md:rtl:ml-0/);
    assert.match(header, /absolute inset-x-0 top-1\/2 z-30/);
    assert.match(header, /sm:z-auto/);
    assert.doesNotMatch(header, /top-1\/2 z-10 mx-4/);
    assert.match(header, /dark:bg-\[#121e32\]/);
});

test('the top bar keeps the Vristo shortcut, mail, bell, and photo-only profile trigger', () => {
    assert.match(header, /IconCalendar/);
    assert.match(header, /IconEdit/);
    assert.match(header, /IconChatNotification/);
    assert.match(notices, /data-topbar-item="messages"[\s\S]*IconMailDot/);
    assert.match(notices, /data-topbar-item="alerts"[\s\S]*IconBellBing/);
    assert.match(notices, /tone="primary"/);
    assert.match(topbar, /bg-success/);
    assert.match(header, /AccountAvatar/);
    assert.match(header, /href="\/users\/profile"/);
    assert.match(header, /data-topbar-item="settings"/);
    assert.match(header, /IconSettings/);
    assert.match(header, /<Link href="\/apps\/mailbox" className="dark:hover:text-white" data-topbar-item="inbox">/);
    const inbox = header.indexOf('data-topbar-item="inbox"');
    const settings = header.indexOf('data-topbar-item="settings"');
    const lockScreen = header.indexOf('data-topbar-item="lock-screen"');
    assert.ok(inbox !== -1 && settings > inbox && lockScreen > settings, 'Inbox, then Settings, then Lock Screen');
    assert.doesNotMatch(header, /max-w-\[9rem\]/);
    assert.match(header, /SignOutButton/);
    assert.match(header, /text-danger/);
    assert.match(header, /languageList/);
});

test('the theme, flag, mail, bell, and avatar keep the Vristo icon spacing', () => {
    assert.match(header, /gap-1\.5/);
    assert.match(header, /sm:gap-2/);
    assert.match(header, /inline-flex shrink-0 items-center justify-center rounded-full bg-white-light\/40 p-2/);
    assert.match(notices, /flex shrink-0 items-center gap-1\.5 sm:gap-2/);
    assert.match(notices, /rounded-full bg-white-light\/40 p-2/);
    assert.doesNotMatch(notices, /className="contents"/);
    const quickAdd = header.indexOf('<HeaderQuickAdd');
    const theme = header.indexOf('data-topbar-item="theme"');
    const language = header.indexOf('languageList');
    const noticesTag = header.indexOf('<TopbarNotices');
    const avatar = header.indexOf('btnClassName="group relative block"');
    assert.ok(quickAdd > -1 && quickAdd < theme && theme < language && language < noticesTag && noticesTag < avatar, 'Quick Add, theme, flag, mail, bell, then avatar');
    assert.doesNotMatch(quickAddSource, /@tippyjs\/react|<Tippy/);
    assert.match(quickAddSource, /!w-max !min-w-\[200px\]/);
    assert.match(quickAddSource, /whitespace-nowrap/);
    const messages = notices.indexOf('data-topbar-item="messages"');
    const alerts = notices.indexOf('data-topbar-item="alerts"');
    assert.ok(messages > -1 && messages < alerts, 'mail stays before the bell');
});

test('both top-bar menus drop the Vristo sample pills and count badges', () => {
    assert.doesNotMatch(topbar, /sample_notice/);
    assert.doesNotMatch(topbar, /SAMPLE_/);
    assert.doesNotMatch(notices, /t\('sample'\)/);
    assert.doesNotMatch(notices, /badge/);
    assert.doesNotMatch(notices, /\d+New/);
    assert.match(notices, /mark_all_read/);
    assert.match(notices, /showPulsingUnreadDot/);
    assert.match(notices, /IconSettings/);
    assert.match(notices, /IconClock/);
    assert.match(notices, /IconInfoTriangle/);
});
