import React from 'react';

const AuthLayout = ({ children }: { children: React.ReactNode }) => {
    return <div className="min-h-screen w-full max-w-full overflow-x-clip text-black dark:text-white-dark">{children}</div>;
};

export default AuthLayout;
