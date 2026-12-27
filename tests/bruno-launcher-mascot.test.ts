import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { BrunoLauncherMascot } from '../components/assistant/bruno-launcher-mascot';

const root = process.cwd();

function readLauncherMascotSource() {
    return readFileSync(path.join(root, 'components/assistant/bruno-launcher-mascot.tsx'), 'utf8');
}

test('launcher mascot keeps pose and blink timers when reduced motion is preferred', () => {
    const source = readLauncherMascotSource();
    assert.match(source, /schedulePose\(\)/);
    assert.match(source, /scheduleBlink\(\)/);
    assert.match(source, /if \(!reducedMotion\) \{\s*scheduleGesture\(\)/);
    assert.doesNotMatch(source, /if \(reducedMotion\) \{\s*return;/);
    assert.doesNotMatch(source, /showBlink = blinking && !reducedMotion/);
    assert.match(source, /const showBlink = blinking/);
    assert.match(source, /microGesture && !reducedMotion/);
    assert.match(source, /prefers-reduced-motion: reduce/);
});

test('launcher mascot static markup exposes pose stack and blink overlay', () => {
    const html = renderToStaticMarkup(createElement(BrunoLauncherMascot));
    assert.match(html, /data-testid="bruno-launcher-poses"/);
    assert.match(html, /data-testid="bruno-launcher-blink"/);
    assert.match(html, /data-bruno-launcher-pose="idle"/);
    assert.match(html, /bruno-launcher-pose-wrap is-active/);
    assert.match(html, /bruno-blink-lid/);
});