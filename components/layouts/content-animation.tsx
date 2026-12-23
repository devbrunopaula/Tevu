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

    const loadsPage = Boolean(pathname?.startsWith('/loads'));
    const fuelPage = pathname === '/fuel';
    const contentPadding = loadsPage ? 'px-3 pb-5 pt-5 sm:px-4 sm:pb-6 sm:pt-6 xl:p-6' : fuelPage ? 'px-5 pb-5 pt-4 sm:px-5 sm:pb-6 sm:pt-5 xl:px-6 xl:pb-6 xl:pt-[22px]' : 'p-6';

    return (
        <>
            {/* BEGIN CONTENT AREA */}
            <div className={`${animation} animate__animated min-w-0 max-w-full ${contentPadding}`}>{children}</div>
            {/* END CONTENT AREA */}
        </>
    );
};

export default ContentAnimation;
