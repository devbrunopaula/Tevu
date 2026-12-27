import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import PullToRefresh from '../components/layouts/pull-to-refresh';
import {
    PTR_DAMPING,
    PTR_HORIZONTAL_DEADZONE_PX,
    PTR_THRESHOLD_DAMPED_PX,
    PTR_THRESHOLD_RAW_DRAG_PX,
    PullToRefreshController,
    canStartPullGesture,
    dampPullDistance,
    isHorizontalDominantSwipe,
    isPastPullThreshold,
    isPullRefreshBlockedTarget,
    isWindowAtScrollTop,
    releasePullGesture,
    touchStartsInScrolledContainer,
} from '../lib/pull-to-refresh';

const root = process.cwd();

function read(relativePath: string) {
    return readFileSync(path.join(root, relativePath), 'utf8');
}

function touchEvent(target: EventTarget, x: number, y: number, touchCount = 1): {
    touches: Array<{ clientX: number; clientY: number }>;
    target: EventTarget;
    preventDefault(): void;
    defaultPrevented: boolean;
} {
    const touches = Array.from({ length: touchCount }, () => ({ clientX: x, clientY: y }));
    let defaultPrevented = false;
    return {
        touches,
        target,
        defaultPrevented: false,
        preventDefault() {
            defaultPrevented = true;
            this.defaultPrevented = true;
        },
    };
}

test('damping, threshold, and horizontal swipe rejection', () => {
    assert.equal(dampPullDistance(0), 0);
    assert.equal(dampPullDistance(-20), 0);
    assert.equal(dampPullDistance(100), 45);
    assert.equal(dampPullDistance(150), 67.5);
    assert.equal(dampPullDistance(400), 120);
    assert.equal(Math.round(PTR_THRESHOLD_RAW_DRAG_PX), 151);
    assert.equal(isPastPullThreshold(67.9), false);
    assert.equal(isPastPullThreshold(68), true);
    assert.equal(releasePullGesture(70), 'refresh');
    assert.equal(releasePullGesture(12), 'snap-back');
    assert.equal(isWindowAtScrollTop(0, 0), true);
    assert.equal(isWindowAtScrollTop(1, 0), false);
    assert.equal(isWindowAtScrollTop(0, 2), false);
    assert.equal(isHorizontalDominantSwipe(0, 0), false);
    assert.equal(isHorizontalDominantSwipe(8, 6), false);
    assert.equal(isHorizontalDominantSwipe(11, 4), true);
    assert.equal(isHorizontalDominantSwipe(20, 5), true);
    assert.equal(isHorizontalDominantSwipe(5, 40), false);
    assert.equal(PTR_HORIZONTAL_DEADZONE_PX, 10);
    assert.equal(PTR_DAMPING, 0.45);
});

test('activation guards block modals, inputs, scrolled panes, and multi-touch', () => {
    const modal = { closest: (selector: string) => (selector.includes('dialog') || selector.includes('modal') ? modal : null) };
    const input = { closest: (selector: string) => (selector.startsWith('input') || selector.includes(', input') ? input : null) };
    const plain = { closest: () => null, parentElement: null };

    assert.equal(isPullRefreshBlockedTarget(modal), true);
    assert.equal(isPullRefreshBlockedTarget(input), true);
    assert.equal(isPullRefreshBlockedTarget(plain), false);

    assert.equal(
        canStartPullGesture({ touchCount: 2, scrollY: 0, documentScrollTop: 0, target: plain }),
        false,
    );
    assert.equal(
        canStartPullGesture({ touchCount: 1, scrollY: 8, documentScrollTop: 0, target: plain }),
        false,
    );

    const scrollParent = {
        scrollTop: 24,
        scrollHeight: 400,
        clientHeight: 200,
        parentElement: null,
        closest: () => null,
    } as unknown as HTMLElement;
    const child = { closest: () => null, parentElement: scrollParent } as unknown as Element;
    scrollParent.parentElement = null;

    const originalGCS = globalThis.getComputedStyle;
    globalThis.getComputedStyle = () => ({ overflowY: 'auto' }) as CSSStyleDeclaration;
    try {
        assert.equal(touchStartsInScrolledContainer(child), true);
        scrollParent.scrollTop = 0;
        assert.equal(touchStartsInScrolledContainer(child), false);
    } finally {
        globalThis.getComputedStyle = originalGCS;
    }
});

test('PullToRefreshController triggers refresh only past threshold', () => {
    const refreshCalls: number[] = [];
    const distances: number[] = [];
    const controller = new PullToRefreshController({
        getScrollY: () => 0,
        getDocumentScrollTop: () => 0,
        onPullDistanceChange: (d) => distances.push(d),
        onRefresh: () => refreshCalls.push(1),
    });

    const target = { closest: () => null, parentElement: null };

    controller.onTouchStart(touchEvent(target, 100, 40));
    let move = touchEvent(target, 100, 90);
    assert.equal(controller.onTouchMove(move), true);
    assert.equal(move.defaultPrevented, true);
    assert.ok(distances.at(-1)! > 0 && distances.at(-1)! < PTR_THRESHOLD_DAMPED_PX);

    controller.onTouchEnd();
    assert.deepEqual(refreshCalls, []);

    controller.onTouchStart(touchEvent(target, 50, 30));
    move = touchEvent(target, 50, 200);
    controller.onTouchMove(move);
    assert.ok(distances.at(-1)! >= PTR_THRESHOLD_DAMPED_PX);
    controller.onTouchEnd();
    assert.deepEqual(refreshCalls, [1]);

    controller.finishRefreshingForTests();
    refreshCalls.length = 0;

    controller.onTouchStart(touchEvent(target, 10, 10));
    move = touchEvent(target, 80, 15);
    controller.onTouchMove(move);
    controller.onTouchEnd();
    assert.deepEqual(refreshCalls, []);
});

test('horizontal mailbox-style swipes cancel before pull engages', () => {
    const distances: number[] = [];
    const refreshCalls: number[] = [];
    const controller = new PullToRefreshController({
        getScrollY: () => 0,
        getDocumentScrollTop: () => 0,
        onPullDistanceChange: (d) => distances.push(d),
        onRefresh: () => refreshCalls.push(1),
    });
    const target = { closest: () => null, parentElement: null };
    controller.onTouchStart(touchEvent(target, 40, 100));
    const move = touchEvent(target, 120, 108);
    assert.equal(controller.onTouchMove(move), false);
    controller.onTouchEnd();
    assert.deepEqual(refreshCalls, []);
    assert.ok(distances.every((d) => d === 0));
});

test('pull-to-refresh mounts in the signed-in shell and wires touch listeners', () => {
    const layout = read('app/(defaults)/layout.tsx');
    assert.match(layout, /import PullToRefresh from '@\/components\/layouts\/pull-to-refresh'/);
    assert.match(layout, /<PullToRefresh \/>/);
    const component = read('components/layouts/pull-to-refresh.tsx');
    assert.match(component, /addEventListener\('touchstart'/);
    assert.match(component, /passive: true/);
    assert.match(component, /addEventListener\('touchmove'/);
    assert.match(component, /passive: false/);
    assert.match(component, /window\.location\.reload/);
    assert.match(component, /data-pull-to-refresh/);
    assert.match(component, /#2889FE/);
    assert.match(read('styles/tailwind.css'), /\.pull-to-refresh-pill/);
});

test('PullToRefresh hides until pull or refresh is active', () => {
    const idle = renderToStaticMarkup(createElement(PullToRefresh, { onRefresh: () => undefined }));
    assert.equal(idle, '');
});