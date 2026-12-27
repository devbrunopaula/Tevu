import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const mailboxPath = 'components/apps/mailbox/components-apps-mailbox.tsx';

function readMailbox() {
    return readFileSync(path.join(process.cwd(), mailboxPath), 'utf8');
}

/** Mobile chrome block that contains the hamburger menu and folder tabs. */
function mobileChromeBlock(source: string) {
    const start = source.indexOf('mailbox-mobile-chrome');
    assert.ok(start > 0, 'mailbox-mobile-chrome section');
    const end = source.indexOf('data-mailbox-rows="compact"', start);
    assert.ok(end > start, 'compact rows after mobile chrome');
    return source.slice(start, end);
}

test('mailbox hamburger dropdown uses Vristo .dropdown surface classes', () => {
    const chrome = mobileChromeBlock(readMailbox());
    assert.match(
        chrome,
        /<div className="dropdown">[\s\S]*button=\{<IconMenu \/>\}[\s\S]*<ul className="[^"]*\brounded\b[^"]*\bbg-white\b[^"]*\bshadow-md\b[^"]*\bdark:bg-\[#1b2e4b\][\s\S]*showFolder\('archive'\)[\s\S]*New Meeting[\s\S]*Join a Meeting/,
    );
});

test('every Dropdown in mailbox is inside div.dropdown', () => {
    const mailbox = readMailbox();
    const dropdownTag = /<Dropdown\b/g;
    let match: RegExpExecArray | null;
    const positions: number[] = [];
    while ((match = dropdownTag.exec(mailbox)) !== null) {
        positions.push(match.index);
    }
    assert.equal(positions.length, 3, 'expected three Dropdown instances in mailbox');
    for (const index of positions) {
        const before = mailbox.slice(Math.max(0, index - 400), index);
        assert.match(before, /<div className="dropdown"[^>]*>\s*$/m, `Dropdown at ${index} missing div.dropdown wrapper`);
    }
});