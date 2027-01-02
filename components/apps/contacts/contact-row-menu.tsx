'use client';

import Dropdown from '@/components/dropdown';
import IconHorizontalDots from '@/components/icon/icon-horizontal-dots';

export function ContactRowMenu({
    canManage,
    onEdit,
    onDelete,
}: {
    canManage: boolean;
    onEdit: () => void;
    onDelete: () => void;
}) {
    if (!canManage) {
        return <span className="text-white-dark">—</span>;
    }
    return (
        <div className="dropdown flex justify-center" onClick={(event) => event.stopPropagation()}>
            <Dropdown
                offset={[0, 5]}
                placement="bottom-end"
                btnClassName="hover:text-primary"
                button={
                    <span className="grid h-8 w-8 place-content-center rounded-md hover:bg-white-dark/10" aria-label="Contact actions">
                        <IconHorizontalDots className="h-4 w-4 opacity-70" />
                    </span>
                }
            >
                <ul className="!min-w-[10rem] text-sm">
                    <li>
                        <button
                            type="button"
                            onClick={(event) => {
                                event.stopPropagation();
                                onEdit();
                            }}
                        >
                            Edit
                        </button>
                    </li>
                    <li>
                        <button
                            type="button"
                            className="text-danger"
                            onClick={(event) => {
                                event.stopPropagation();
                                onDelete();
                            }}
                        >
                            Delete
                        </button>
                    </li>
                </ul>
            </Dropdown>
        </div>
    );
}