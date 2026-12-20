import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import {
    TIMESTAMP_SWIPE_MAX_PX,
    isLatestOutgoingMessage,
    latestOutgoingMessageId,
    shouldEngageTimestampSwipe,
    swipeOffsetFromDelta,
} from '../lib/chat/timestamp-swipe';

const root = process.cwd();

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

test('timestamp swipe gesture and offset helpers', () => {
    assert.equal(shouldEngageTimestampSwipe(-12, 0), true);
    assert.equal(shouldEngageTimestampSwipe(-12, 11), true);
    assert.equal(shouldEngageTimestampSwipe(-8, 0), false);
    assert.equal(shouldEngageTimestampSwipe(12, 0), false);
    assert.equal(shouldEngageTimestampSwipe(-12, 20), false);

    assert.equal(swipeOffsetFromDelta(0), 0);
    assert.equal(swipeOffsetFromDelta(10), 0);
    assert.equal(swipeOffsetFromDelta(-20), 20);
    assert.equal(swipeOffsetFromDelta(-100), TIMESTAMP_SWIPE_MAX_PX);
});

test('latest outgoing message id for read receipt row', () => {
    const contactUserId = 'ada';
    const messages = [
        { id: 'a', fromUserId: contactUserId },
        { id: 'b', fromUserId: 'me' },
        { id: 'c', fromUserId: contactUserId },
        { id: 'd', fromUserId: 'me' },
        { id: 'e', fromUserId: contactUserId },
    ];
    assert.equal(latestOutgoingMessageId(messages, contactUserId), 'e');
    assert.equal(isLatestOutgoingMessage('c', messages, contactUserId), false);
    assert.equal(isLatestOutgoingMessage('e', messages, contactUserId), true);
    assert.equal(latestOutgoingMessageId([], contactUserId), null);
});

test('chat thread wires swipe helpers and receipt-only-on-latest', () => {
    const chat = read('components/apps/chat/components-apps-chat.tsx');
    assert.match(chat, /isLatestOutgoingMessage/);
    assert.match(chat, /shouldEngageTimestampSwipe/);
    assert.match(chat, /swipeOffsetFromDelta/);
    assert.match(chat, /overflow-x-hidden/);
    assert.match(chat, /touch-pan-y/);
    assert.match(chat, /event\.cancelable/);
    assert.doesNotMatch(chat, /transition-opacity duration-200 sm:hidden/);
    assert.match(chat, /transition-transform duration-200 ease-out/);
    assert.match(chat, /text-\[11px\] text-white-dark tabular-nums whitespace-nowrap/);
    assert.match(chat, /group-hover:opacity-100/);
    assert.doesNotMatch(chat, /mb-3 mt-3/);
    assert.match(chat, /space-y-3/);
});