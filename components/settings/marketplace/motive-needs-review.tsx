'use client';

import { confirmMotiveVehicleMove } from '@/app/(defaults)/settings/marketplace/actions';
import { toast } from '@/lib/ui/toast';

export type MotiveReviewRow = {
    id: string;
    kind: string;
    label: string;
    reason: string;
    candidates: Array<{ id?: string; unitNumber?: string; email?: string }>;
};

export function MotiveNeedsReview({ rows, canManage }: { rows: MotiveReviewRow[]; canManage: boolean }) {
    if (rows.length === 0) {
        return null;
    }
    return (
        <section className="mt-4 rounded-[14px] border border-[#e6eaf2] bg-white px-5 py-[18px] dark:border-[#253b5c] dark:bg-[#0e1726]" data-motive-needs-review>
            <h2 className="text-[16px] font-bold text-[#0e1726] dark:text-white-light">Needs review</h2>
            <p className="mt-1 text-[12px] text-[#888ea8]">Motive matches with more than one Tevu record stay here until you choose.</p>
            <ul className="mt-3 space-y-3">
                {rows.map((row) => (
                    <li key={row.id} className="text-sm text-[#515365] dark:text-white-dark">
                        <p className="font-semibold text-[#0e1726] dark:text-white-light">
                            {row.kind === 'truck' ? 'Truck' : 'Driver'} · {row.label}
                        </p>
                        <p className="text-[12px] text-[#888ea8]">{row.reason === 'move' ? 'This Motive ID is already on another truck.' : 'Several Tevu records match.'}</p>
                        {row.kind === 'truck' && canManage
                            ? row.candidates.map((candidate) =>
                                  candidate.id ? (
                                      <button
                                          key={candidate.id}
                                          type="button"
                                          className="btn btn-outline-primary btn-sm mt-2 mr-2"
                                          onClick={() => {
                                              if (!window.confirm(`Move Motive vehicle ${row.label} to truck ${candidate.unitNumber ?? ''}?`)) {
                                                  return;
                                              }
                                              void confirmMotiveVehicleMove(row.id, candidate.id!).then((result) => {
                                                  if (!result.ok) {
                                                      toast.error(result.error);
                                                      return;
                                                  }
                                                  toast.success('Motive vehicle moved');
                                              });
                                          }}
                                      >
                                          Use {candidate.unitNumber ?? 'truck'}
                                      </button>
                                  ) : null,
                              )
                            : null}
                    </li>
                ))}
            </ul>
        </section>
    );
}
