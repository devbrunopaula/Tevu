'use client';
import { PropsWithChildren, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { usePathname } from 'next/navigation';
import { IRootState } from '@/store';
import { toggleRTL, toggleTheme, toggleMenu, toggleLayout, toggleAnimation, toggleNavbar, toggleSemidark, setHideLeftNav } from '@/store/themeConfigSlice';
import Loading from '@/components/layouts/loading';
import { getTranslation } from '@/i18n';
import { setLocale } from '@/i18n';
import type { ProfileLanguage } from '@/lib/account/settings';
import { loadProfileTheme, takeStagedProfileTheme } from '@/lib/theme/profile-theme';
import { isThemePreference, usesDeviceTheme, type ThemePreference } from '@/lib/theme/preference';

function App({ children, initialProfileTheme, initialHideLeftNav, initialLanguage }: PropsWithChildren<{ initialProfileTheme: ThemePreference | null; initialHideLeftNav: boolean; initialLanguage: ProfileLanguage | null }>) {
    const themeConfig = useSelector((state: IRootState) => state.themeConfig);
    const dispatch = useDispatch();
    const pathname = usePathname() || '/';
    const [isLoading, setIsLoading] = useState(initialProfileTheme !== null);
    const [navReady, setNavReady] = useState(false);
    const settingsReady = useRef(false);
    const profileApplied = useRef(false);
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

        dispatch(setHideLeftNav(initialHideLeftNav));
        setNavReady(true);
        if (initialLanguage) {
            setLocale(initialLanguage);
        }

        if (deviceTheme) {
            profileApplied.current = false;
            dispatch(toggleTheme('system'));
            setIsLoading(false);
            return;
        }

        if (profileApplied.current) {
            setIsLoading(false);
            return;
        }

        const staged = takeStagedProfileTheme();
        if (staged) {
            profileApplied.current = true;
            dispatch(toggleTheme(staged));
            setIsLoading(false);
            return;
        }

        if (initialProfileTheme && isThemePreference(initialProfileTheme)) {
            profileApplied.current = true;
            dispatch(toggleTheme(initialProfileTheme));
            setIsLoading(false);
            return;
        }

        let cancelled = false;
        void loadProfileTheme().then((preference) => {
            if (cancelled) {
                return;
            }
            profileApplied.current = true;
            dispatch(toggleTheme(preference));
            setIsLoading(false);
        });
        return () => {
            cancelled = true;
        };
    }, [deviceTheme, dispatch, initialHideLeftNav, initialLanguage, initialProfileTheme]);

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

    return (
        <div
            className={`${(themeConfig.sidebar && 'toggle-sidebar') || ''} ${(navReady ? themeConfig.hideLeftNav : initialHideLeftNav) ? 'hide-left-nav' : ''} ${themeConfig.menu} ${themeConfig.layout} ${
                themeConfig.rtlClass
            } main-section relative w-full max-w-full overflow-x-clip font-nunito text-sm font-normal antialiased`}
        >
            {isLoading ? <Loading /> : children}
        </div>
    );
}

export default App;
