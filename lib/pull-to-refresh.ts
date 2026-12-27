export const PTR_DAMPING = 0.45;
export const PTR_MAX_PULL_PX = 120;
export const PTR_THRESHOLD_DAMPED_PX = 68;
/** Raw downward drag that reaches the release threshold at current damping. */
export const PTR_THRESHOLD_RAW_DRAG_PX = PTR_THRESHOLD_DAMPED_PX / PTR_DAMPING;
export const PTR_HORIZONTAL_DEADZONE_PX = 10;

function isDomElement(target: EventTarget | null): target is Element {
    return Boolean(target && typeof (target as Element).closest === 'function');
}

const BLOCKED_TARGET_SELECTOR = [
    '[data-no-pull-refresh]',
    '[role="dialog"]',
    '[aria-modal="true"]',
    'input',
    'textarea',
    'select',
    '[contenteditable="true"]',
].join(', ');

export function dampPullDistance(rawDeltaY: number, maxPull = PTR_MAX_PULL_PX, damping = PTR_DAMPING): number {
    if (rawDeltaY <= 0) {
        return 0;
    }
    return Math.min(maxPull, rawDeltaY * damping);
}

export function pullProgress(dampedDistance: number, threshold = PTR_THRESHOLD_DAMPED_PX): number {
    if (dampedDistance <= 0) {
        return 0;
    }
    return Math.min(1, dampedDistance / threshold);
}

export function isPastPullThreshold(dampedDistance: number, threshold = PTR_THRESHOLD_DAMPED_PX): boolean {
    return dampedDistance >= threshold;
}

export function isWindowAtScrollTop(scrollY: number, documentScrollTop: number): boolean {
    return scrollY <= 0 && documentScrollTop <= 0;
}

/** Cancel when horizontal movement dominates before the user commits to a vertical pull. */
export function isHorizontalDominantSwipe(deltaX: number, deltaY: number, deadzone = PTR_HORIZONTAL_DEADZONE_PX): boolean {
    const absX = Math.abs(deltaX);
    const absY = Math.abs(deltaY);
    if (absX <= deadzone && absY <= deadzone) {
        return false;
    }
    return absX > absY;
}

export function isVerticallyScrollable(element: Element): boolean {
    if (!('scrollHeight' in element) || !('clientHeight' in element)) {
        return false;
    }
    const { overflowY } = getComputedStyle(element as HTMLElement);
    if (overflowY !== 'auto' && overflowY !== 'scroll' && overflowY !== 'overlay') {
        return false;
    }
    return element.scrollHeight > element.clientHeight + 1;
}

export function touchStartsInScrolledContainer(target: EventTarget | null): boolean {
    if (!isDomElement(target)) {
        return false;
    }
    let node: Element | null = target;
    while (node) {
        if (isVerticallyScrollable(node) && node.scrollTop > 0) {
            return true;
        }
        node = node.parentElement;
    }
    return false;
}

export function isPullRefreshBlockedTarget(target: EventTarget | null): boolean {
    if (!isDomElement(target)) {
        return true;
    }
    return Boolean(target.closest(BLOCKED_TARGET_SELECTOR));
}

export function canStartPullGesture(input: {
    touchCount: number;
    scrollY: number;
    documentScrollTop: number;
    target: EventTarget | null;
}): boolean {
    if (input.touchCount !== 1) {
        return false;
    }
    if (!isWindowAtScrollTop(input.scrollY, input.documentScrollTop)) {
        return false;
    }
    if (isPullRefreshBlockedTarget(input.target)) {
        return false;
    }
    if (touchStartsInScrolledContainer(input.target)) {
        return false;
    }
    return true;
}

export type PullTouchPoint = { clientX: number; clientY: number };

export type PullTouchListLike = ArrayLike<PullTouchPoint> & { length: number };

export type PullTouchStartLike = {
    touches: PullTouchListLike;
    target: EventTarget | null;
};

export type PullTouchMoveLike = PullTouchStartLike & {
    preventDefault(): void;
};

function firstTouch(touches: PullTouchListLike): PullTouchPoint | null {
    if (touches.length < 1) {
        return null;
    }
    return touches[0] ?? null;
}

export type PullToRefreshControllerOptions = {
    getScrollY?: () => number;
    getDocumentScrollTop?: () => number;
    onPullDistanceChange: (distance: number) => void;
    onRefresh: () => void;
    onRefreshingChange?: (refreshing: boolean) => void;
};

export type PullToRefreshRelease = 'refresh' | 'snap-back';

export function releasePullGesture(dampedDistance: number, threshold = PTR_THRESHOLD_DAMPED_PX): PullToRefreshRelease {
    return isPastPullThreshold(dampedDistance, threshold) ? 'refresh' : 'snap-back';
}

/** Stateful touch session used by the PWA pull-to-refresh surface. */
export class PullToRefreshController {
    private tracking = false;
    private horizontalCanceled = false;
    private startX = 0;
    private startY = 0;
    private pullDistance = 0;
    private refreshing = false;

    constructor(private readonly options: PullToRefreshControllerOptions) {}

    getPullDistance(): number {
        return this.pullDistance;
    }

    isRefreshing(): boolean {
        return this.refreshing;
    }

    onTouchStart(event: PullTouchStartLike): void {
        if (this.refreshing) {
            return;
        }
        const scrollY = this.options.getScrollY?.() ?? (typeof window !== 'undefined' ? window.scrollY : 0);
        const documentScrollTop =
            this.options.getDocumentScrollTop?.() ?? (typeof document !== 'undefined' ? document.documentElement.scrollTop : 0);
        if (
            !canStartPullGesture({
                touchCount: event.touches.length,
                scrollY,
                documentScrollTop,
                target: event.target,
            })
        ) {
            this.resetSession();
            return;
        }
        const touch = firstTouch(event.touches);
        if (!touch) {
            return;
        }
        this.tracking = true;
        this.horizontalCanceled = false;
        this.startX = touch.clientX;
        this.startY = touch.clientY;
        this.pullDistance = 0;
        this.options.onPullDistanceChange(0);
    }

    onTouchMove(event: PullTouchMoveLike): boolean {
        if (!this.tracking || this.refreshing || event.touches.length !== 1) {
            return false;
        }
        const touch = firstTouch(event.touches);
        if (!touch) {
            return false;
        }
        const deltaX = touch.clientX - this.startX;
        const deltaY = touch.clientY - this.startY;

        if (!this.horizontalCanceled && isHorizontalDominantSwipe(deltaX, deltaY)) {
            this.horizontalCanceled = true;
            this.resetSession();
            return false;
        }

        if (deltaY <= 0) {
            this.pullDistance = 0;
            this.options.onPullDistanceChange(0);
            return false;
        }

        const damped = dampPullDistance(deltaY);
        this.pullDistance = damped;
        this.options.onPullDistanceChange(damped);

        const scrollY = this.options.getScrollY?.() ?? (typeof window !== 'undefined' ? window.scrollY : 0);
        const documentScrollTop =
            this.options.getDocumentScrollTop?.() ?? (typeof document !== 'undefined' ? document.documentElement.scrollTop : 0);
        if (!isWindowAtScrollTop(scrollY, documentScrollTop)) {
            this.resetSession();
            return false;
        }

        event.preventDefault();
        return true;
    }

    onTouchEnd(): void {
        if (!this.tracking || this.refreshing) {
            this.resetSession();
            return;
        }
        const release = releasePullGesture(this.pullDistance);
        if (release === 'refresh') {
            this.refreshing = true;
            this.options.onRefreshingChange?.(true);
            this.options.onPullDistanceChange(PTR_THRESHOLD_DAMPED_PX);
            this.options.onRefresh();
        } else {
            this.resetSession();
        }
    }

    onTouchCancel(): void {
        if (!this.refreshing) {
            this.resetSession();
        }
    }

    /** Test hook: finish refreshing and hide the indicator. */
    finishRefreshingForTests(): void {
        this.refreshing = false;
        this.options.onRefreshingChange?.(false);
        this.resetSession();
    }

    private resetSession(): void {
        this.tracking = false;
        this.horizontalCanceled = false;
        this.startX = 0;
        this.startY = 0;
        this.pullDistance = 0;
        this.options.onPullDistanceChange(0);
    }
}