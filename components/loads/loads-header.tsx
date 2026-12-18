const LoadsHeader = ({ title, description }: { title: string; description: string }) => {
    return (
        <div className="mb-6">
            <p className="text-xs font-semibold uppercase tracking-wide text-primary">Dashve — built for Landstar BCOs</p>
            <h1 className="mt-1 text-2xl font-bold text-black dark:text-white-light">{title}</h1>
            <p className="mt-2 max-w-3xl text-white-dark">{description}</p>
        </div>
    );
};

export default LoadsHeader;
