'use client';
import App from '@/App';
import store from '@/store';
import { Provider } from 'react-redux';
import React, { ReactNode } from 'react';
import type { ProfileLanguage } from '@/lib/account/settings';
import type { ThemePreference } from '@/lib/theme/preference';

interface IProps {
    children?: ReactNode;
    initialProfileTheme: ThemePreference | null;
    initialHideLeftNav: boolean;
    initialLanguage: ProfileLanguage | null;
}

const ProviderComponent = ({ children, initialProfileTheme, initialHideLeftNav, initialLanguage }: IProps) => {
    return (
        <Provider store={store}>
            <App initialProfileTheme={initialProfileTheme} initialHideLeftNav={initialHideLeftNav} initialLanguage={initialLanguage}>
                {children}
            </App>
        </Provider>
    );
};

export default ProviderComponent;
