'use client';

import { useEffect, useState } from 'react';

/** Mirrors Tevu dark mode on `document.body` for nested Mantine `forceColorScheme`. */
export function useBodyDarkMantineScheme(): 'light' | 'dark' {
    const [scheme, setScheme] = useState<'light' | 'dark'>('light');

    useEffect(() => {
        const body = document.body;
        const sync = () => setScheme(body.classList.contains('dark') ? 'dark' : 'light');
        sync();
        const observer = new MutationObserver(sync);
        observer.observe(body, { attributes: true, attributeFilter: ['class'] });
        return () => observer.disconnect();
    }, []);

    return scheme;
}