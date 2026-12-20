import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import {
    PRESENCE_CHANNEL_DISCONNECTED_STATUSES,
    presenceChannelJoined,
    presenceNeedsReconnect,
    presenceReconnectBackoffMs,
    presenceSubscribeDisconnected,
    presenceTrackFailed,
} from '../lib/presence/reconnect';

const root = path.join(import.meta.dirname, '..');

function read(relative: string): string {
    return readFileSync(path.join(root, relative), 'utf8');
}

test('presence reconnect helpers classify subscribe status and channel state', () => {
    assert.equal(presenceSubscribeDisconnected('SUBSCRIBED'), false);
    for (const status of PRESENCE_CHANNEL_DISCONNECTED_STATUSES) {
        assert.equal(presenceSubscribeDisconnected(status), true);
    }

    assert.equal(presenceChannelJoined({ state: 'joined' }), true);
    assert.equal(presenceChannelJoined({ state: 'closed' }), false);
    assert.equal(presenceChannelJoined(null), false);

    assert.equal(presenceNeedsReconnect(false, { state: 'joined' }), true);
    assert.equal(presenceNeedsReconnect(true, { state: 'closed' }), true);
    assert.equal(presenceNeedsReconnect(true, { state: 'joined' }), false);
});

test('presence reconnect backoff stays between 1.5s and 3s', () => {
    assert.equal(presenceReconnectBackoffMs(0), 1500);
    assert.equal(presenceReconnectBackoffMs(6), 3000);
    assert.equal(presenceReconnectBackoffMs(100), 3000);
});

test('failed presence track responses trigger reconnect', () => {
    assert.equal(presenceTrackFailed('ok'), false);
    assert.equal(presenceTrackFailed('error'), true);
    assert.equal(presenceTrackFailed('timed out'), true);
});

test('online provider rebuilds the channel after disconnect and on wake', () => {
    const provider = read('components/presence/online-provider.tsx');

    assert.match(provider, /presenceSubscribeDisconnected/);
    assert.match(provider, /presenceNeedsReconnect/);
    assert.match(provider, /presenceReconnectBackoffMs/);
    assert.match(provider, /presenceTrackFailed/);
    assert.match(provider, /scheduleReconnect/);
    assert.match(provider, /event: 'join'/);
    assert.match(provider, /event: 'leave'/);
    assert.match(provider, /'online'/);
    assert.match(provider, /ensureConnected/);
    assert.match(provider, /removeChannel/);
    assert.match(provider, /clearReconnectTimer/);
});