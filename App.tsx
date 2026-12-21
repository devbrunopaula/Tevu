'use client';
import { PropsWithChildren, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { usePathname } from 'next/navigation';
import { IRootState } from '@/store';
import { shellMenuClass } from '@/lib/navigation/sidebar-shell';
import { writeSidebarIdleSecondsToStorage } from '@/lib/navigation/sidebar-idle';
import { toggleRTL, toggleTheme, toggleMenu, toggleLayout, toggleAnimation, toggleNavbar, toggleSemidark, setHideLeftNav, setSidebarIdleSeconds } from '@/store/themeConfigSlice';
import Loading from '@/components/layouts/loading';
import { getTranslation } from '@/i18n';
import { setLocale } from '@/i18n';
import type { ProfileLanguage } from '@/lib/account/settings';
import { takeSignedInShell } from '@/lib/theme/profile-theme';
import type { LayoutPreferences } from '@/lib/theme/layout';
import { usesDeviceTheme, type ThemePreference } from '@/lib/theme/preference';
import { nextAccountShell } from '@/lib/theme/shell';

function App({
    children,
    initialProfileTheme,
    initialHideLeftNav,
    initialLanguage,
    initialLayout,
}: PropsWithChildren<{ initialProfileTheme: ThemePreference | null; initialHideLeftNav: boolean; initialLanguage: ProfileLanguage | null; initialLayout: LayoutPreferences }>) {
    const themeConfig = useSelector((state: IRootState) => state.themeConfig);
    const dispatch = useDispatch();
    const pathname = usePathname() || '/';
    const [isLoading, setIsLoading] = useState(initialProfileTheme !== null);
    const [navReady, setNavReady] = useState(false);
    const settingsReady = useRef(false);
    const appliedServerKey = useRef<string | null>(null);
    const initialConfig = useRef(themeConfig);
    const deviceTheme = usesDeviceTheme(pathname);

    useLayoutEffect(() => {
        if (!settingsReady.current) {
            settingsReady.current = true;
            const config = initialConfig.current;
            dispatch(toggleMenu(localStorage.getItem('menu') || config.menu));
            dispatch(toggleLayout(localStorage.getItem('layout') || config.layout));
            dispatch(toggleRTL(localStorage.getItem('rtlClass') || config.rtlClass));
            dispatch(toggleAnimation(localStorage.getItem('animation') || config.animation));
            dispatch(toggleNavbar(localStorage.getItem('navbar') || config.navbar));
            dispatch(toggleSemidark(localStorage.getItem('semidark') || config.semidark));
            getTranslation().initLocale(config.locale);
            try {
                localStorage.removeItem('theme');
            } catch {
                // A private browsing mode can reject storage. The class still follows the device or profile.
            }
        }

        if (deviceTheme) {
            dispatch(toggleTheme('system'));
            setNavReady(true);
            setIsLoading(false);
            return;
        }

        const decision = nextAccountShell({
            staged: takeSignedInShell(),
            server: { theme: initialProfileTheme, hideLeftNav: initialHideLeftNav, language: initialLanguage, layout: initialLayout },
            appliedServerKey: appliedServerKey.current,
        });
        if (decision) {
            appliedServerKey.current = decision.rememberServerKey;
            dispatch(setHideLeftNav(decision.shell.hideLeftNav));
            dispatch(toggleTheme(decision.shell.theme));
            dispatch(toggleMenu(decision.shell.layout.navigationPosition));
            dispatch(toggleLayout(decision.shell.layout.layoutStyle));
            dispatch(toggleRTL(decision.shell.layout.direction));
            dispatch(toggleAnimation(decision.shell.layout.routerTransition));
            dispatch(toggleNavbar(decision.shell.layout.navbarType));
            dispatch(setSidebarIdleSeconds(decision.shell.layout.sidebarIdleSeconds));
            writeSidebarIdleSecondsToStorage(decision.shell.layout.sidebarIdleSeconds);
            setLocale(decision.shell.language);
        }
        setNavReady(true);
        setIsLoading(false);
    }, [deviceTheme, dispatch, initialHideLeftNav, initialLanguage, initialLayout, initialProfileTheme]);

    useEffect(() => {
        const followSystem = deviceTheme || themeConfig.theme === 'system';
        if (!followSystem || typeof window === 'undefined' || !window.matchMedia) {
            return;
        }
        const media = window.matchMedia('(prefers-color-scheme: dark)');
        const onChange = () => dispatch(toggleTheme('system'));
        media.addEventListener('change', onChange);
        return () => media.removeEventListener('change', onChange);
    }, [deviceTheme, dispatch, themeConfig.theme]);

    const shellMenu = shellMenuClass(navReady ? themeConfig.menu : initialLayout.navigationPosition);

    return (
        <div
            className={`${(themeConfig.sidebar && 'toggle-sidebar') || ''} ${(navReady ? themeConfig.hideLeftNav : initialHideLeftNav) ? 'hide-left-nav' : ''} ${shellMenu} ${themeConfig.layout} ${
                themeConfig.rtlClass
            } main-section relative w-full max-w-full overflow-x-clip font-nunito text-sm font-normal antialiased`}
        >
            {isLoading ? <Loading /> : children}
        </div>
    );
}

export default App;
