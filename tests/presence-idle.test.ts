import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import {
    PRESENCE_ACTIVITY_EVENTS,
    PRESENCE_IDLE_TIMEOUT_MS,
    PRESENCE_MOUSEMOVE_EVENT,
    PRESENCE_MOUSEMOVE_THROTTLE_MS,
    initialPresenceIdleState,
    presenceIdleDelay,
    presenceIsIdle,
    reducePresenceIdle,
    withPresenceTracking,
    type PresenceIdleState,
} from '../lib/presence/idle';

const root = process.cwd();

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

test('presence goes idle after two minutes and mousemove resets are throttled to one second', () => {
    assert.equal(PRESENCE_IDLE_TIMEOUT_MS, 2 * 60 * 1000);
    assert.equal(PRESENCE_IDLE_TIMEOUT_MS, 120_000);
    assert.equal(PRESENCE_MOUSEMOVE_THROTTLE_MS, 1000);
    assert.deepEqual([...PRESENCE_ACTIVITY_EVENTS], ['pointerdown', 'keydown', 'touchstart', 'scroll']);
    assert.equal(PRESENCE_MOUSEMOVE_EVENT, 'mousemove');
});

test('a visible session stays online until the activity clock reaches two minutes', () => {
    const started = initialPresenceIdleState(0);
    assert.equal(started.tracking, 'online');
    assert.equal(started.hiddenAt, null);
    assert.equal(presenceIdleDelay(started, 0), PRESENCE_IDLE_TIMEOUT_MS);

    const early = reducePresenceIdle(started, { type: 'tick', at: PRESENCE_IDLE_TIMEOUT_MS - 1 });
    assert.equal(presenceIsIdle(started, PRESENCE_IDLE_TIMEOUT_MS - 1), false);
    assert.equal(early.effect, 'none');
    assert.equal(early.state.tracking, 'online');
    assert.equal(early.armTimer, true);

    const due = reducePresenceIdle(started, { type: 'tick', at: PRESENCE_IDLE_TIMEOUT_MS });
    assert.equal(presenceIsIdle(started, PRESENCE_IDLE_TIMEOUT_MS), true);
    assert.equal(due.effect, 'untrack');
    assert.equal(due.state.tracking, 'idle');
    assert.equal(due.armTimer, false);
    assert.equal(presenceIdleDelay(due.state, PRESENCE_IDLE_TIMEOUT_MS), null);

    const again = reducePresenceIdle(due.state, { type: 'tick', at: PRESENCE_IDLE_TIMEOUT_MS + 5_000 });
    assert.equal(again.effect, 'none');
    assert.equal(again.state.tracking, 'idle');
    assert.equal(again.armTimer, false);
});

test('activity and a return to the tab track again and restart the two-minute clock', () => {
    const idle = reducePresenceIdle(initialPresenceIdleState(0), { type: 'tick', at: PRESENCE_IDLE_TIMEOUT_MS }).state;

    const typed = reducePresenceIdle(idle, { type: 'activity', at: PRESENCE_IDLE_TIMEOUT_MS + 250 });
    assert.equal(typed.effect, 'track');
    assert.equal(typed.state.tracking, 'online');
    assert.equal(typed.state.hiddenAt, null);
    assert.equal(typed.state.lastActivityAt, PRESENCE_IDLE_TIMEOUT_MS + 250);
    assert.equal(presenceIdleDelay(typed.state, typed.state.lastActivityAt), PRESENCE_IDLE_TIMEOUT_MS);

    const still = reducePresenceIdle(typed.state, { type: 'activity', at: PRESENCE_IDLE_TIMEOUT_MS + 500 });
    assert.equal(still.effect, 'none');
    assert.equal(still.state.tracking, 'online');
    assert.equal(still.state.lastActivityAt, PRESENCE_IDLE_TIMEOUT_MS + 500);

    const away = reducePresenceIdle(still.state, { type: 'tick', at: still.state.lastActivityAt + PRESENCE_IDLE_TIMEOUT_MS }).state;
    const focused = reducePresenceIdle(away, { type: 'return', at: away.lastActivityAt + PRESENCE_IDLE_TIMEOUT_MS + 20 });
    assert.equal(focused.effect, 'track');
    assert.equal(focused.state.tracking, 'online');
    assert.equal(focused.state.hiddenAt, null);
    assert.equal(presenceIdleDelay(focused.state, focused.state.lastActivityAt), PRESENCE_IDLE_TIMEOUT_MS);
});

test('a hidden tab stays tracked until it has been hidden for two minutes, then a visible return tracks immediately', () => {
    const active = reducePresenceIdle(initialPresenceIdleState(0), { type: 'activity', at: 30_000 }).state;
    const hidden = reducePresenceIdle(active, { type: 'visibility', visibility: 'hidden', at: 30_000 });
    assert.equal(hidden.effect, 'none');
    assert.equal(hidden.state.tracking, 'online');
    assert.equal(hidden.state.hiddenAt, 30_000);
    assert.equal(presenceIdleDelay(hidden.state, 30_000), PRESENCE_IDLE_TIMEOUT_MS);

    const duplicate = reducePresenceIdle(hidden.state, { type: 'visibility', visibility: 'hidden', at: 40_000 });
    assert.equal(duplicate.armTimer, false);
    assert.equal(duplicate.state.hiddenAt, 30_000);

    const early = reducePresenceIdle(hidden.state, { type: 'tick', at: 30_000 + PRESENCE_IDLE_TIMEOUT_MS - 1 });
    assert.equal(early.effect, 'none');
    assert.equal(early.state.tracking, 'online');

    const due = reducePresenceIdle(hidden.state, { type: 'tick', at: 30_000 + PRESENCE_IDLE_TIMEOUT_MS });
    assert.equal(due.effect, 'untrack');
    assert.equal(due.state.tracking, 'idle');

    const returned = reducePresenceIdle(due.state, { type: 'visibility', visibility: 'visible', at: 30_000 + PRESENCE_IDLE_TIMEOUT_MS + 5 });
    assert.equal(returned.effect, 'track');
    assert.equal(returned.state.tracking, 'online');
    assert.equal(returned.state.hiddenAt, null);
    assert.equal(returned.state.lastActivityAt, 30_000 + PRESENCE_IDLE_TIMEOUT_MS + 5);
});

test('two minutes hidden goes idle even when the last activity is more recent than the hide', () => {
    const state: PresenceIdleState = {
        tracking: 'online',
        lastActivityAt: 90_000,
        hiddenAt: 0,
        lastMousemoveAt: null,
    };
    assert.equal(presenceIsIdle({ lastActivityAt: 90_000, hiddenAt: null }, 120_000), false);
    assert.equal(presenceIsIdle(state, 119_999), false);
    assert.equal(presenceIsIdle(state, 120_000), true);
    assert.equal(presenceIdleDelay(state, 90_000), 30_000);

    const step = reducePresenceIdle(state, { type: 'tick', at: 120_000 });
    assert.equal(step.effect, 'untrack');
    assert.equal(step.state.tracking, 'idle');
    assert.equal(step.state.hiddenAt, 0);
});

test('a background tab that loads hidden starts the two-minute hide clock without dropping presence yet', () => {
    const hidden = initialPresenceIdleState(5_000, 'hidden');
    assert.equal(hidden.tracking, 'online');
    assert.equal(hidden.hiddenAt, 5_000);
    assert.equal(presenceIdleDelay(hidden, 5_000), PRESENCE_IDLE_TIMEOUT_MS);
    const due = reducePresenceIdle(hidden, { type: 'tick', at: 5_000 + PRESENCE_IDLE_TIMEOUT_MS });
    assert.equal(due.effect, 'untrack');
});

test('mousemove resets the idle clock at most once per second and still wakes an idle session', () => {
    const started = initialPresenceIdleState(0);
    const first = reducePresenceIdle(started, { type: 'mousemove', at: 500 });
    assert.equal(first.armTimer, true);
    assert.equal(first.effect, 'none');
    assert.equal(first.state.lastActivityAt, 500);
    assert.equal(first.state.lastMousemoveAt, 500);

    const ignored = reducePresenceIdle(first.state, { type: 'mousemove', at: 500 + PRESENCE_MOUSEMOVE_THROTTLE_MS - 1 });
    assert.equal(ignored.armTimer, false);
    assert.equal(ignored.effect, 'none');
    assert.equal(ignored.state, first.state);

    const accepted = reducePresenceIdle(first.state, { type: 'mousemove', at: 500 + PRESENCE_MOUSEMOVE_THROTTLE_MS });
    assert.equal(accepted.armTimer, true);
    assert.equal(accepted.effect, 'none');
    assert.equal(accepted.state.lastActivityAt, 1_500);
    assert.equal(accepted.state.tracking, 'online');

    const idle: PresenceIdleState = {
        tracking: 'idle',
        lastActivityAt: 0,
        hiddenAt: null,
        lastMousemoveAt: 120_000,
    };
    const tooSoon = reducePresenceIdle(idle, { type: 'mousemove', at: 120_500 });
    assert.equal(tooSoon.effect, 'none');
    assert.equal(tooSoon.armTimer, false);
    assert.equal(tooSoon.state.tracking, 'idle');

    const wake = reducePresenceIdle(idle, { type: 'mousemove', at: 121_000 });
    assert.equal(wake.effect, 'track');
    assert.equal(wake.state.tracking, 'online');
    assert.equal(wake.state.lastActivityAt, 121_000);
    assert.equal(wake.state.lastMousemoveAt, 121_000);

    const click = reducePresenceIdle(idle, { type: 'activity', at: 120_001 });
    assert.equal(click.effect, 'track');
    assert.equal(click.state.tracking, 'online');
});

test('returning to a still-tracked tab re-asserts presence and clears the hide clock', () => {
    const hidden = reducePresenceIdle(initialPresenceIdleState(0), { type: 'visibility', visibility: 'hidden', at: 10_000 }).state;
    assert.equal(hidden.tracking, 'online');
    const back = reducePresenceIdle(hidden, { type: 'return', at: 20_000 });
    assert.equal(back.effect, 'track');
    assert.equal(back.state.tracking, 'online');
    assert.equal(back.state.hiddenAt, null);
    assert.equal(back.state.lastActivityAt, 20_000);
    assert.equal(presenceIdleDelay(back.state, 20_000), PRESENCE_IDLE_TIMEOUT_MS);
});

test('an idle sync removes the local user and an active sync puts them back without mutating the source set', () => {
    const ada = '00000000-0000-4000-8000-0000000000a1';
    const bruno = '00000000-0000-4000-8000-0000000000a2';
    const remote = new Set([ada, bruno]);

    const idle = withPresenceTracking(remote, ada, 'idle');
    assert.equal(remote.has(ada), true);
    assert.equal(idle.has(ada), false);
    assert.equal(idle.has(bruno), true);

    const online = withPresenceTracking([bruno], ada, 'online');
    assert.equal(online.has(ada), true);
    assert.equal(online.has(bruno), true);

    const untouched = withPresenceTracking([bruno], '', 'online');
    assert.equal(untouched.has(''), false);
    assert.deepEqual([...untouched], [bruno]);
});

test('the provider wires the idle machine and leaves channel names and avatar dots unchanged', () => {
    const provider = read('components/presence/online-provider.tsx');
    const dot = read('components/presence/online-dot.tsx');
    const channel = read('lib/presence/online.ts');

    assert.match(provider, /PRESENCE_IDLE_TIMEOUT_MS/);
    assert.match(provider, /PRESENCE_ACTIVITY_EVENTS/);
    assert.match(provider, /PRESENCE_MOUSEMOVE_EVENT/);
    assert.match(provider, /visibilitychange/);
    assert.match(provider, /'focus'/);
    assert.match(provider, /pageshow/);
    assert.match(provider, /withPresenceTracking/);
    assert.match(provider, /\.untrack\(\)/);
    assert.match(provider, /\.track\(\{ user_id: userId \}\)/);
    assert.match(provider, /removeEventListener/);
    assert.match(provider, /clearTimeout/);
    assert.match(provider, /removeChannel/);
    assert.match(provider, /presenceChannelName/);
    assert.doesNotMatch(provider, /ids\.add\(userId\)/);

    assert.match(channel, /presence:tenant:\$\{tenantId\}/);
    assert.match(dot, /bg-success bg-emerald-500/);
    assert.match(dot, /bg-gray-400/);
    assert.match(dot, /data-presence=\{online \? 'online' : 'offline'\}/);
    assert.match(read('app/(defaults)/layout.tsx'), /OnlineProvider/);
    assert.match(read('components/layouts/header.tsx'), /userId=\{userId\}/);
    assert.doesNotMatch(read('components/layouts/header.tsx'), /\/apps\/chat/);
});
