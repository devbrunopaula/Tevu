'use client';

import {
    NAV_PROGRESS_COLOR,
    NAV_PROGRESS_HEIGHT_PX,
    NAV_PROGRESS_TIMEOUT_MS,
    isModifiedNavigationClick,
    navigationHrefFromAnchor,
    navigationPhaseAfterClick,
    navigationPhaseAfterLocationChange,
    navigationPhaseAfterTimeout,
    type NavigationAnchor,
    type NavigationPhase,
} from '@/lib/navigation/progress';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

function anchorFromTarget(target: EventTarget | null, origin: string): NavigationAnchor | null {
    if (!target || !(target instanceof Element)) {
        return null;
    }
    const element = target.closest('a');
    if (!element || !(element instanceof HTMLAnchorElement)) {
        return null;
    }
    let url: URL;
    try {
        url = new URL(element.href, origin);
    } catch {
        return null;
    }
    return {
        protocol: url.protocol,
        origin: url.origin,
        pathname: url.pathname,
        search: url.search,
        target: element.getAttribute('target'),
        download: element.hasAttribute('download'),
    };
}

export default function NavigationProgress() {
    const pathname = usePathname() || '/';
    const searchParams = useSearchParams();
    const search = searchParams?.toString() ?? '';
    const locationKey = `${pathname}?${search}`;
    const [phase, setPhase] = useState<NavigationPhase>('idle');
    const seenLocation = useRef(locationKey);

    useEffect(() => {
        const onClick = (event: MouseEvent) => {
            if (event.defaultPrevented || isModifiedNavigationClick(event)) {
                return;
            }
            const anchor = anchorFromTarget(event.target, window.location.origin);
            if (!anchor) {
                return;
            }
            const href = navigationHrefFromAnchor(anchor, {
                origin: window.location.origin,
                pathname: window.location.pathname,
                search: window.location.search,
            });
            setPhase((current) => navigationPhaseAfterClick(current, href));
        };
        document.addEventListener('click', onClick, true);
        return () => document.removeEventListener('click', onClick, true);
    }, []);

    useEffect(() => {
        const locationChanged = seenLocation.current !== locationKey;
        seenLocation.current = locationKey;
        if (!locationChanged) {
            return;
        }
        setPhase((current) => navigationPhaseAfterLocationChange(current, true));
    }, [locationKey]);

    useEffect(() => {
        if (phase !== 'loading') {
            return;
        }
        const timer = window.setTimeout(() => {
            setPhase((current) => navigationPhaseAfterTimeout(current));
        }, NAV_PROGRESS_TIMEOUT_MS);
        return () => window.clearTimeout(timer);
    }, [phase, locationKey]);

    useEffect(() => {
        if (phase !== 'done') {
            return;
        }
        const timer = window.setTimeout(() => setPhase('idle'), 240);
        return () => window.clearTimeout(timer);
    }, [phase]);

    if (phase === 'idle') {
        return null;
    }

    return (
        <div
            className="nav-progress"
            data-navigation-progress={phase}
            data-state={phase}
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Loading page"
            style={{ height: NAV_PROGRESS_HEIGHT_PX, ['--nav-progress' as string]: NAV_PROGRESS_COLOR }}
        >
            <span />
        </div>
    );
}
