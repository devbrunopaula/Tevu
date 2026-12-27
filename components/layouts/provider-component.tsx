'use client';
import App from '@/App';
import store from '@/store';
import { Provider } from 'react-redux';
import React, { ReactNode } from 'react';
import type { ProfileLanguage } from '@/lib/account/settings';
import type { LayoutPreferences } from '@/lib/theme/layout';
import { TevuToastHost } from '@/components/elements/tevu-toast';
import type { ThemePreference } from '@/lib/theme/preference';

interface IProps {
    children?: ReactNode;
    initialProfileTheme: ThemePreference | null;
    initialHideLeftNav: boolean;
    initialLanguage: ProfileLanguage | null;
    initialLayout: LayoutPreferences;
}

const ProviderComponent = ({ children, initialProfileTheme, initialHideLeftNav, initialLanguage, initialLayout }: IProps) => {
    return (
        <Provider store={store}>
            <TevuToastHost />
            <App initialProfileTheme={initialProfileTheme} initialHideLeftNav={initialHideLeftNav} initialLanguage={initialLanguage} initialLayout={initialLayout}>
                {children}
            </App>
        </Provider>
    );
};

export default ProviderComponent;
