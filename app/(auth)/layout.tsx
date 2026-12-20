import React from 'react';

const AuthLayout = ({ children }: { children: React.ReactNode }) => {
    return <div className="min-h-screen min-h-dvh w-full max-w-full overflow-x-clip text-black dark:text-white-dark">{children}</div>;
};

export default AuthLayout;
