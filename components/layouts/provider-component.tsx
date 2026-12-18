'use client';
import App from '@/App';
import Loading from '@/components/layouts/loading';
import store from '@/store';
import { Provider } from 'react-redux';
import React, { ReactNode, Suspense } from 'react';

interface IProps {
    children?: ReactNode;
}

const ProviderComponent = ({ children }: IProps) => {
    return (
        <Provider store={store}>
            <Suspense fallback={<Loading />}>
                <App>{children}</App>
            </Suspense>
        </Provider>
    );
};

export default ProviderComponent;
