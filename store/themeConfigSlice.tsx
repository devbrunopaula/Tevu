import { createSlice } from '@reduxjs/toolkit';
import themeConfig from '@/theme.config';
import { clampSidebarIdleSeconds, writeSidebarIdleSecondsToStorage } from '@/lib/navigation/sidebar-idle';
import { applyDocumentDarkAppearance } from '@/lib/theme/document-appearance';
import { effectiveTheme, isDarkAppearance, isThemePreference } from '@/lib/theme/preference';

const initialState = {
    isDarkMode: false,
    sidebar: false,
    sidebarIdleSeconds: 60,
    hideLeftNav: false,
    theme: themeConfig.theme,
    menu: themeConfig.menu,
    layout: themeConfig.layout,
    rtlClass: themeConfig.rtlClass,
    animation: themeConfig.animation,
    navbar: themeConfig.navbar,
    locale: themeConfig.locale,
    semidark: themeConfig.semidark,
    languageList: [
        { code: 'en', name: 'English' },
        { code: 'pt', name: 'Portuguese' },
        { code: 'es', name: 'Spanish' },
    ],
};

const themeConfigSlice = createSlice({
    name: 'auth',
    initialState: initialState,
    reducers: {
        toggleTheme(state, { payload }) {
            const next = isThemePreference(payload) ? payload : effectiveTheme(state.theme);
            const systemDark = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)').matches : false;
            state.theme = next;
            state.isDarkMode = isDarkAppearance(next, systemDark);
            applyDocumentDarkAppearance(state.isDarkMode);
        },
        toggleMenu(state, { payload }) {
            payload = payload || state.menu; // vertical, collapsible-vertical, horizontal
            localStorage.setItem('menu', payload);
            state.menu = payload;
        },
        toggleLayout(state, { payload }) {
            payload = payload || state.layout; // full, boxed-layout
            localStorage.setItem('layout', payload);
            state.layout = payload;
        },
        toggleRTL(state, { payload }) {
            payload = payload || state.rtlClass; // rtl, ltr
            localStorage.setItem('rtlClass', payload);
            state.rtlClass = payload;
            document.querySelector('html')?.setAttribute('dir', state.rtlClass || 'ltr');
        },
        toggleAnimation(state, { payload }) {
            // An empty string is a real choice: no route transition.
            const next = typeof payload === 'string' ? payload.trim() : state.animation;
            localStorage.setItem('animation', next);
            state.animation = next;
        },
        toggleNavbar(state, { payload }) {
            payload = payload || state.navbar; // navbar-sticky, navbar-floating, navbar-static
            localStorage.setItem('navbar', payload);
            state.navbar = payload;
        },
        toggleSemidark(state, { payload }) {
            payload = payload === true || payload === 'true' ? true : false;
            localStorage.setItem('semidark', payload);
            state.semidark = payload;
        },
        toggleSidebar(state) {
            state.sidebar = !state.sidebar;
        },
        setHideLeftNav(state, { payload }) {
            state.hideLeftNav = payload === true;
        },
        resetToggleSidebar(state) {
            state.sidebar = false;
        },
        openSidebar(state) {
            state.sidebar = true;
        },
        setSidebarIdleSeconds(state, { payload }) {
            const next = clampSidebarIdleSeconds(payload);
            state.sidebarIdleSeconds = next;
            writeSidebarIdleSecondsToStorage(next);
        },
    },
});

export const { toggleTheme, toggleMenu, toggleLayout, toggleRTL, toggleAnimation, toggleNavbar, toggleSemidark, toggleSidebar, setHideLeftNav, resetToggleSidebar, openSidebar, setSidebarIdleSeconds } = themeConfigSlice.actions;

export default themeConfigSlice.reducer;
