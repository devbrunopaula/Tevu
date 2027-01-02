export default function ComingNext({ title }: { title: string }) {
    return (
        <div className="space-y-[10px]">
            <h1 className="text-2xl font-bold">{title}</h1>
            <div className="panel">
                <p className="text-white-dark">Coming next</p>
            </div>
        </div>
    );
}
