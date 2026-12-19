import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

const header = readFileSync(path.join(process.cwd(), 'components/layouts/header.tsx'), 'utf8');
const notices = readFileSync(path.join(process.cwd(), 'components/layouts/topbar-notices.tsx'), 'utf8');
const topbar = `${header}\n${notices}`;

const missingDemoRoutes = ['/apps/calendar', '/apps/todolist', '/apps/chat', '/apps/mailbox', '/auth/boxed-lockscreen', '/auth/boxed-signin'];

test('the top bar does not link to Vristo demo pages that Tevu does not have', () => {
    for (const route of missingDemoRoutes) {
        assert.equal(header.includes(`'${route}'`) || header.includes(`"${route}"`) || header.includes(`\`${route}\``), false, route);
        assert.equal(header.includes(route), false, route);
    }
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
    assert.match(header, /data-topbar-item="profile"/);
    assert.doesNotMatch(header, /max-w-\[9rem\]/);
    assert.match(header, /SignOutButton/);
    assert.match(header, /text-danger/);
    assert.match(header, /languageList/);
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
