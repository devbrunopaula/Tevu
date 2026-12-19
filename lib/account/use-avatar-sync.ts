'use client';

import { chooseAvatarUrl, readAvatarUpdatedDetail, readStagedAvatar, stageAvatarOverride, AVATAR_UPDATED_EVENT } from '@/lib/account/avatar-sync';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

/**
 * Server `avatarUrl` is the layout prop. A profile save dispatches
 * `tevu:avatar-updated` so this updates on the same turn, then `router.refresh()`
 * loads a newly signed URL for the next navigation and a full reload.
 */
export function useSyncedAvatarUrl(serverUrl: string | null | undefined): string | null {
    const router = useRouter();
    const [, setRevision] = useState(0);

    useEffect(() => {
        const onAvatarUpdated = (event: Event) => {
            const detail = readAvatarUpdatedDetail((event as CustomEvent<unknown>).detail);
            if (!detail) {
                return;
            }
            stageAvatarOverride(detail);
            setRevision((current) => current + 1);
            router.refresh();
        };
        window.addEventListener(AVATAR_UPDATED_EVENT, onAvatarUpdated);
        return () => window.removeEventListener(AVATAR_UPDATED_EVENT, onAvatarUpdated);
    }, [router]);

    return chooseAvatarUrl(serverUrl, readStagedAvatar());
}
