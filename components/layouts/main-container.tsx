'use client';
import { IRootState } from '@/store';
import React from 'react';
import { useSelector } from 'react-redux';

const MainContainer = ({ children }: { children: React.ReactNode }) => {
    const themeConfig = useSelector((state: IRootState) => state.themeConfig);
    return <div className={`${themeConfig.navbar} main-container min-h-screen w-full min-w-0 max-w-full overflow-x-clip text-black dark:text-white-dark`}> {children}</div>;
};

export default MainContainer;
