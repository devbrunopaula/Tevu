import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import { clampPickerLeft, pickerLeftFromAnchor, REACTION_PICKER_EDGE_MARGIN } from '../lib/chat/reaction-picker-position';

const root = process.cwd();

function read(rel: string) {
    return readFileSync(path.join(root, rel), 'utf8');
}

test('clampPickerLeft respects viewport edges with default minLeft', () => {
    assert.equal(clampPickerLeft(100, 326, 1200), 100);
    assert.equal(clampPickerLeft(-50, 326, 1200), REACTION_PICKER_EDGE_MARGIN);
    assert.equal(clampPickerLeft(2000, 326, 1200), 1200 - 326 - REACTION_PICKER_EDGE_MARGIN);
});

test('clampPickerLeft shifts picker right of sidebar boundary when minLeft is higher', () => {
    const width = 326;
    const viewportWidth = 1200;
    const sidebarMinLeft = 276;

    const naiveCenter = 40;
    assert.equal(clampPickerLeft(naiveCenter, width, viewportWidth, sidebarMinLeft), sidebarMinLeft);

    const anchoredNearConversationLeft = pickerLeftFromAnchor({ left: 290, width: 80 }, width, viewportWidth, sidebarMinLeft);
    assert.ok(anchoredNearConversationLeft >= sidebarMinLeft);
    assert.equal(anchoredNearConversationLeft, clampPickerLeft(290 + 40 - width / 2, width, viewportWidth, sidebarMinLeft));
});

test('reaction picker measures chat contact sidebar and portals above app chrome', () => {
    const ui = read('components/apps/chat/chat-reaction-ui.tsx');
    const chat = read('components/apps/chat/components-apps-chat.tsx');

    assert.match(ui, /createPortal/);
    assert.match(ui, /document\.body/);
    assert.match(ui, /z-\[60\]/);
    assert.match(ui, /z-\[70\]/);
    assert.match(ui, /pickerLeftFromAnchor/);
    assert.match(chat, /measureReactionPickerMinLeft/);
    assert.match(chat, /data-chat-contact-sidebar/);
    assert.match(chat, /minLeft/);
    assert.match(ui, /orientationchange/);
    assert.match(ui, /measureReactionPickerMinLeft\(document\)/);
    assert.match(ui, /visualViewport/);
});