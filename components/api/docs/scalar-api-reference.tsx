'use client';

import { ApiReferenceReact } from '@scalar/api-reference-react';
import '@scalar/api-reference-react/style.css';
import { useEffect, useState } from 'react';

export default function ScalarApiReference() {
    const [dark, setDark] = useState(false);

    useEffect(() => {
        const body = document.body;
        const sync = () => setDark(body.classList.contains('dark'));
        sync();
        const observer = new MutationObserver(sync);
        observer.observe(body, { attributes: true, attributeFilter: ['class'] });
        return () => observer.disconnect();
    }, []);

    return (
        <div
            className={
                dark
                    ? 'border-t border-slate-800 bg-[#060818] text-[#e0e6ed]'
                    : 'border-t border-slate-200 bg-white'
            }
        >
            <ApiReferenceReact
                configuration={{
                    url: '/api/v1/openapi.json',
                    theme: dark ? 'kepler' : 'default',
                    hideModels: false,
                    authentication: {
                        preferredSecurityScheme: 'bearerAuth',
                    },
                }}
            />
        </div>
    );
}