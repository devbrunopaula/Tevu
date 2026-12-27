import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import {
    COMPOSER_EMOJI_CATEGORIES,
    insertEmojiAtCursor,
} from '../lib/chat/composer-emoji';
import {
    COMPOSER_EMOJI_PICKER_HEIGHT,
    COMPOSER_EMOJI_PICKER_WIDTH,
    composerEmojiPickerLeft,
    composerEmojiPickerTop,
} from '../lib/chat/composer-emoji-picker-position';
import { REACTION_PICKER_EDGE_MARGIN } from '../lib/chat/reaction-picker-position';

const root = process.cwd();

function read(rel: string) {
    return readFileSync(path.join(root, rel), 'utf8');
}

test('insertEmojiAtCursor inserts at start, middle, end, and replaces selection', () => {
    const atStart = insertEmojiAtCursor('hello', '😀', 0, 0);
    assert.equal(atStart.value, '😀hello');
    assert.equal(atStart.selectionStart, '😀'.length);
    assert.equal(atStart.selectionEnd, atStart.selectionStart);

    const middle = insertEmojiAtCursor('hello', '👍', 2, 2);
    assert.equal(middle.value, 'he👍llo');
    assert.equal(middle.selectionStart, 'he'.length + '👍'.length);
    assert.equal(middle.selectionEnd, middle.selectionStart);

    const atEnd = insertEmojiAtCursor('hello', '🚛', 5, 5);
    assert.equal(atEnd.value, 'hello🚛');
    assert.equal(atEnd.selectionStart, 'hello🚛'.length);
    assert.equal(atEnd.selectionEnd, atEnd.selectionStart);

    const replaced = insertEmojiAtCursor('hello world', '✅', 0, 5);
    assert.equal(replaced.value, '✅ world');
    assert.equal(replaced.selectionStart, '✅'.length);
    assert.equal(replaced.selectionEnd, replaced.selectionStart);

    const clamped = insertEmojiAtCursor('ab', '📦', 10, 12);
    assert.equal(clamped.value, 'ab📦');
    assert.equal(clamped.selectionStart, 'ab📦'.length);
    assert.equal(clamped.selectionEnd, clamped.selectionStart);
});

test('composer emoji picker position clamps above anchor and inside viewport', () => {
    const anchorTop = 400;
    const top = composerEmojiPickerTop(anchorTop);
    assert.equal(top, anchorTop - COMPOSER_EMOJI_PICKER_HEIGHT - 8);

    assert.equal(composerEmojiPickerTop(40), REACTION_PICKER_EDGE_MARGIN);

    const viewport = 1200;
    const minLeft = 276;
    const left = composerEmojiPickerLeft(40, COMPOSER_EMOJI_PICKER_WIDTH, viewport, minLeft);
    assert.equal(left, minLeft);
    assert.ok(left + COMPOSER_EMOJI_PICKER_WIDTH <= viewport - REACTION_PICKER_EDGE_MARGIN);
});

test('composer emoji categories include trucking and everyday glyphs', () => {
    const all = COMPOSER_EMOJI_CATEGORIES.flatMap((c) => c.emojis);
    for (const emoji of ['😊', '👍', '✅', '🚛', '📦', '⛽', '🔧', '📅', '🔥', '💯']) {
        assert.ok(all.includes(emoji), emoji);
    }
});

test('chat composer bar v2 wires emoji picker, inline mic/send, and iMessage bubbles', () => {
    const chat = read('components/apps/chat/components-apps-chat.tsx');
    const picker = read('components/apps/chat/chat-composer-emoji-picker.tsx');

    assert.match(chat, /data-chat-composer=""/);
    assert.match(chat, /h-14 min-h-\[56px\]/);
    assert.match(chat, /rounded-\[18px\]/);
    assert.match(chat, /text-base/);
    assert.match(chat, /px-3 py-3 pb-\[max\(0\.75rem,env\(safe-area-inset-bottom\)\)\]/);
    assert.match(chat, /composerHasText/);
    assert.match(chat, /textMessage\.trim\(\)\.length/);
    assert.match(chat, /data-chat-composer-mic=""/);
    assert.match(chat, /data-chat-composer-send=""/);
    assert.match(chat, /h-9 w-9[\s\S]*rounded-\[11px\][\s\S]*bg-primary/);
    assert.match(chat, /strokeWidth="2\.25"/);
    assert.match(chat, /ChatComposerSendArrowIcon/);
    assert.match(chat, /ChatComposerMicIcon/);
    assert.doesNotMatch(chat, /IconSend/);
    assert.doesNotMatch(chat, /IconMicrophoneOff/);
    assert.doesNotMatch(chat, /sm:flex[\s\S]*IconHorizontalDots/);
    assert.doesNotMatch(chat, /flex h-12 w-12 shrink-0[\s\S]*data-chat-composer-send/);
    assert.match(chat, /data-chat-composer-emoji-toggle=""/);
    assert.match(chat, /setComposerEmojiOpen\(\(open\) => !open\)/);
    assert.match(chat, /setComposerEmojiOpen\(false\)/);
    assert.match(chat, /insertEmojiAtCursor/);
    assert.match(chat, /ChatComposerEmojiPicker/);
    for (const icon of ['IconDownload', 'IconCamera']) {
        assert.match(chat, new RegExp(icon));
    }
    assert.match(chat, /hidden shrink-0 items-center space-x-3[\s\S]*sm:flex/);
    assert.match(chat, /rounded-\[20px\]/);
    assert.match(chat, /data-chat-message-bubble-tail="outgoing"/);
    assert.match(chat, /data-chat-message-bubble-tail="incoming"/);
    assert.match(chat, /ChatMessageBubbleTail/);

    assert.match(picker, /data-chat-composer-emoji-picker=""/);
    assert.match(picker, /createPortal/);
    assert.match(picker, /z-\[70\]/);
    assert.match(picker, /data-chat-composer-emoji-backdrop=""/);
    assert.match(picker, /measureReactionPickerMinLeft/);
    assert.match(picker, /composerEmojiPickerTop/);
    assert.match(picker, /data-chat-composer-emoji-tab=/);
});