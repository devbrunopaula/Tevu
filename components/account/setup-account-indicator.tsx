'use client';

import { useEffect, useState } from 'react';

/** Orange dot on account avatar when optional setup checklist items remain. */
export function SetupAccountIndicator() {
    const [visible, setVisible] = useState(false);

    useEffect(() => {
        let cancelled = false;
        void (async () => {
            const response = await fetch('/api/setup/checklist', { cache: 'no-store' });
            if (!response.ok || cancelled) {
                return;
            }
            const payload = (await response.json()) as { showSetupDot?: boolean };
            if (!cancelled) {
                setVisible(Boolean(payload.showSetupDot));
            }
        })();
        return () => {
            cancelled = true;
        };
    }, []);

    if (!visible) {
        return null;
    }

    return (
        <span
            className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-white bg-warning dark:border-[#0e1726]"
            data-setup-account-dot
            aria-hidden
        />
    );
}