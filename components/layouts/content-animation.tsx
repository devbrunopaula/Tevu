'use client';
import { IRootState } from '@/store';
import { usePathname } from 'next/navigation';
import React, { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';

const ContentAnimation = ({ children }: { children: React.ReactNode }) => {
    const pathname = usePathname();
    const themeConfig = useSelector((state: IRootState) => state.themeConfig);
    const [animation, setAnimation] = useState(themeConfig.animation);

    useEffect(() => {
        setAnimation(themeConfig.animation);
    }, [themeConfig.animation]);

    useEffect(() => {
        setAnimation(themeConfig.animation);
        const timeout = setTimeout(() => {
            setAnimation('');
        }, 1100);
        return () => clearTimeout(timeout);
        // Replay the route transition only when the path changes.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pathname]);

    // Canonical page padding from the Loads page: 12px mobile, 16px >=640px, 24px >=1280px; top 20px mobile / 24px >=640px.
    const contentPadding = 'px-3 pb-5 pt-5 sm:px-4 sm:pb-6 sm:pt-6 xl:p-6';


    return (
        <>
            {/* BEGIN CONTENT AREA */}
            <div className={`${animation} animate__animated flex min-w-0 max-w-full flex-1 flex-col ${contentPadding}`}>{children}</div>
            {/* END CONTENT AREA */}
        </>
    );
};

export default ContentAnimation;
