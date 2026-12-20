import React from 'react';

/** Edge-to-edge Sign In / Sign Up decorative cover (gradient, map, and shapes). */
export function AuthCoverBackdrop() {
    return (
        <div className="pointer-events-none fixed inset-0 -z-10 h-[100lvh] w-full overflow-hidden" aria-hidden>
            <img src="/assets/images/auth/bg-gradient.png" alt="" className="h-full w-full object-cover" />
            <div className="absolute inset-0 bg-[url(/assets/images/auth/map.png)] bg-cover bg-center bg-no-repeat dark:bg-[#060818]">
                <img src="/assets/images/auth/coming-soon-object1.png" alt="" className="absolute left-0 top-1/2 h-full max-h-[893px] w-auto max-w-[40vw] -translate-y-1/2" />
                <img src="/assets/images/auth/coming-soon-object2.png" alt="" className="absolute left-24 top-0 h-40 w-auto max-w-[30vw] md:left-[30%]" />
                <img src="/assets/images/auth/coming-soon-object3.png" alt="" className="absolute right-0 top-0 h-[300px] w-auto max-w-[45vw]" />
                <img src="/assets/images/auth/polygon-object.svg" alt="" className="absolute bottom-0 end-[28%] max-w-[40vw]" />
            </div>
        </div>
    );
}