const bone = 'rounded bg-[#e0e6ed] dark:bg-[#1b2e4b]';

function Bone({ className }: { className: string }) {
    return <div className={`${bone} ${className}`} />;
}

export function ContentRouteSkeleton() {
    return (
        <div data-route-skeleton="content" aria-busy="true" className="animate-pulse space-y-6">
            <span className="sr-only">Loading</span>
            <Bone className="h-8 w-48" />
            <div className="grid gap-6 sm:grid-cols-2 xl:grid-cols-4">
                {['loads', 'miles', 'fuel', 'settlements'].map((key) => (
                    <div key={key} className="panel h-28">
                        <Bone className="h-3 w-24" />
                        <Bone className="mt-4 h-6 w-16" />
                    </div>
                ))}
            </div>
            <div className="panel space-y-4">
                {['one', 'two', 'three', 'four', 'five'].map((key) => (
                    <Bone key={key} className="h-10 w-full" />
                ))}
            </div>
        </div>
    );
}

export function ChatThreadRowsSkeleton() {
    return (
        <div data-chat-threads="loading" aria-busy="true" className="animate-pulse space-y-3 py-2">
            <span className="sr-only">Loading conversations</span>
            {['a', 'b', 'c', 'd', 'e', 'f'].map((key) => (
                <div key={key} className="flex items-center gap-3 px-2">
                    <Bone className="h-12 w-12 shrink-0 rounded-full" />
                    <div className="min-w-0 flex-1 space-y-2">
                        <Bone className="h-3 w-28" />
                        <Bone className="h-2 w-full" />
                    </div>
                </div>
            ))}
        </div>
    );
}

export function ChatMessagePaneSkeleton() {
    return (
        <div data-chat-pane="loading" aria-busy="true" className="flex w-full max-w-xl animate-pulse flex-col gap-4 py-8">
            <span className="sr-only">Loading messages</span>
            <Bone className="h-10 w-2/3 rounded-lg" />
            <Bone className="ml-auto h-10 w-1/2 rounded-lg bg-primary/20 dark:bg-[#1b2e4b]" />
            <Bone className="h-10 w-1/2 rounded-lg" />
            <Bone className="h-10 w-3/5 rounded-lg" />
        </div>
    );
}

export function ChatRouteSkeleton() {
    return (
        <div data-route-skeleton="chat" aria-busy="true" className="flex h-[calc(100vh_-_150px)] min-h-[420px] gap-5">
            <span className="sr-only">Loading chat</span>
            <div className="panel hidden h-full w-full max-w-xs shrink-0 flex-col p-4 xl:flex xl:w-80">
                <div className="flex items-center gap-3">
                    <Bone className="h-12 w-12 rounded-full" />
                    <div className="flex-1 space-y-2">
                        <Bone className="h-3 w-24" />
                        <Bone className="h-2 w-16" />
                    </div>
                </div>
                <Bone className="mt-4 h-10 w-full" />
                <div className="mt-4 min-h-0 flex-1">
                    <ChatThreadRowsSkeleton />
                </div>
            </div>
            <div className="panel flex h-full min-w-0 flex-1 items-center justify-center p-4">
                <ChatMessagePaneSkeleton />
            </div>
        </div>
    );
}

export function MailboxRowsSkeleton() {
    return (
        <div data-mailbox-list="loading" aria-busy="true" className="flex-1 animate-pulse space-y-3 p-4">
            <span className="sr-only">Loading mailbox</span>
            {['a', 'b', 'c', 'd', 'e', 'f'].map((key) => (
                <div key={key} className="flex items-center gap-3">
                    <Bone className="h-4 w-4 shrink-0" />
                    <Bone className="h-10 w-10 shrink-0 rounded-full" />
                    <div className="min-w-0 flex-1 space-y-2">
                        <Bone className="h-3 w-40" />
                        <Bone className="h-2 w-full" />
                    </div>
                    <Bone className="h-3 w-12 shrink-0" />
                </div>
            ))}
        </div>
    );
}

export function MailboxRouteSkeleton() {
    return (
        <div data-route-skeleton="mailbox" aria-busy="true" className="flex h-[calc(100dvh-150px)] min-h-[420px] gap-5">
            <span className="sr-only">Loading mailbox</span>
            <div className="panel hidden h-full w-[250px] shrink-0 flex-col gap-3 p-4 xl:flex">
                <Bone className="h-10 w-full bg-primary/30 dark:bg-[#1b2e4b]" />
                {['inbox', 'marked', 'sent', 'drafts', 'trash'].map((key) => (
                    <Bone key={key} className="h-10 w-full" />
                ))}
            </div>
            <div className="panel flex h-full min-w-0 flex-1 flex-col p-0">
                <div className="flex items-center gap-4 border-b border-white-light p-4 dark:border-[#1b2e4b]">
                    <Bone className="h-4 w-4" />
                    <Bone className="h-4 w-4" />
                    <Bone className="h-4 w-24" />
                </div>
                <MailboxRowsSkeleton />
            </div>
        </div>
    );
}
