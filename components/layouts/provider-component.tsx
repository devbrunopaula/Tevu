'use client';
import App from '@/App';
import store from '@/store';
import { Provider } from 'react-redux';
import React, { ReactNode } from 'react';
import type { ThemePreference } from '@/lib/theme/preference';

interface IProps {
    children?: ReactNode;
    initialProfileTheme: ThemePreference | null;
}

const ProviderComponent = ({ children, initialProfileTheme }: IProps) => {
    return (
        <Provider store={store}>
            <App initialProfileTheme={initialProfileTheme}>{children}</App>
        </Provider>
    );
};

export default ProviderComponent;
