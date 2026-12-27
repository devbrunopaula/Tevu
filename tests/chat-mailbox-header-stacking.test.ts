import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const root = process.cwd();

function read(rel: string) {
    return readFileSync(path.join(root, rel), 'utf8');
}

function zIndexFromCssBlock(source: string, selector: string) {
    const selectorIndex = source.indexOf(selector);
    assert.ok(selectorIndex >= 0, `missing selector ${selector}`);
    const blockStart = source.indexOf('{', selectorIndex);
    const blockEnd = source.indexOf('}', blockStart);
    const block = source.slice(blockStart, blockEnd);
    const match = block.match(/z-index:\s*(\d+)/) ?? block.match(/\bz-(\d+)\b/);
    assert.ok(match, `z-index not found in ${selector}`);
    return Number(match[1]);
}

function maxClassZInSource(source: string) {
    const withoutComments = source.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    const matches = [...withoutComments.matchAll(/className=(?:\{`[^`]*`\}|"[^"]*"|'[^']*')/g)].flatMap((match) => [
        ...match[0].matchAll(/\bz-(\d+)\b/g),
        ...match[0].matchAll(/z-\[(\d+)\]/g),
    ]);
    return [...matches].reduce((max, match) => Math.max(max, Number(match[1])), 0);
}

test('mailbox stacks below the app header and caps dropdown poppers', () => {
    const css = read('styles/tailwind.css');
    const mailbox = read('components/apps/mailbox/components-apps-mailbox.tsx');
    const header = read('components/layouts/header.tsx');
    const dropdown = read('components/dropdown.tsx');

    const navbarHeaderZ = zIndexFromCssBlock(css, '.navbar-sticky header');
    const mobileChromeZ = zIndexFromCssBlock(css, '.mailbox-mobile-chrome');

    assert.equal(navbarHeaderZ, 40);
    assert.ok(navbarHeaderZ > mobileChromeZ, 'navbar header must sit above mailbox mobile chrome');
    assert.match(css, /\.main-content > header/);
    assert.match(css, /\.main-content > \*:not\(header\)/);
    assert.match(css, /\.mailbox-app/);
    assert.match(mailbox, /className="mailbox-app"/);
    assert.match(mailbox, /MAILBOX_DROPDOWN_POPPER_CLASS = 'z-30'/);
    assert.ok(maxClassZInSource(mailbox) <= 30, `mailbox class z-index must not exceed 30 (saw ${maxClassZInSource(mailbox)})`);
    assert.equal((mailbox.match(/popperClassName=\{MAILBOX_DROPDOWN_POPPER_CLASS\}/g) ?? []).length, 3);
    assert.match(header, /\bz-40\b/);
    assert.match(dropdown, /props\.popperClassName \?\? 'z-50'/);
    assert.match(dropdown, /strategy:\s*'absolute'/);
    assert.match(css, /\.navbar-static header/);
});

test('chat stacks below the app header and caps dropdown poppers', () => {
    const css = read('styles/tailwind.css');
    const chat = read('components/apps/chat/components-apps-chat.tsx');
    const reactionUi = read('components/apps/chat/chat-reaction-ui.tsx');
    const dropdown = read('components/dropdown.tsx');

    assert.match(css, /\.chat-app/);
    assert.match(chat, /className="chat-app"/);
    assert.match(chat, /CHAT_DROPDOWN_POPPER_CLASS = 'z-30'/);
    assert.equal((chat.match(/popperClassName=\{CHAT_DROPDOWN_POPPER_CLASS\}/g) ?? []).length, 2);
    assert.ok(maxClassZInSource(chat) <= 30, `chat class z-index must not exceed 30 (saw ${maxClassZInSource(chat)})`);
    assert.match(dropdown, /strategy:\s*'absolute'/);
    assert.match(reactionUi, /createPortal/);
    assert.match(reactionUi, /document\.body/);
    assert.match(reactionUi, /z-\[60\]/);
    assert.match(reactionUi, /z-\[70\]/);
    assert.match(reactionUi, /data-chat-reaction-picker/);
    assert.ok(maxClassZInSource(reactionUi) <= 70, `reaction UI portal z-index must not exceed 70 (saw ${maxClassZInSource(reactionUi)})`);
    assert.match(chat, /measureReactionPickerMinLeft/);
});