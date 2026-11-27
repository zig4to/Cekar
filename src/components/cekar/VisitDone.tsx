"use client";

import { useOptimistic, useTransition } from "react";
import { MenuItem } from "@/components/ui/Menu";
import { IconCheck, IconUndo } from "@/components/ui/icons";
import { setVisitDoneAction } from "@/actions/cekar";
import { visitDayLabel } from "@/lib/cekar/text";

// Obisk trgovine na seznamu (ista trgovina je lahko na seznamu večkrat).
export type VisitInfo = {
  id: string; // cekar_list_stores.id
  doneAt: string | null; // dan obiska (ob računu ali ročno)
  repeat: boolean; // trgovina je na seznamu večkrat
};

// Oznaka ob imenu trgovine: dan opravljenega obiska; neopravljen obisk
// trgovine, ki je na seznamu večkrat, je „nov obisk“.
export function VisitBadge({ visit }: { visit: VisitInfo }) {
  if (visit.doneAt) {
    return (
      <span className="flex-shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200">
        {visitDayLabel(visit.doneAt)}
      </span>
    );
  }
  if (!visit.repeat) return null;
  return (
    <span className="flex-shrink-0 rounded bg-gray-100 px-1.5 py-0.5 text-xs font-medium text-gray-600 dark:bg-gray-800 dark:text-gray-300">
      nov obisk
    </span>
  );
}

// Meni ⋯: obisk opravljen (dobi današnji dan) / vrni med neopravljene.
// Račun obisk označi sam (addReceiptAction).
export function VisitDoneMenuItem({ visit, close }: { visit: VisitInfo; close: () => void }) {
  const [, startTransition] = useTransition();
  const [done, setDone] = useOptimistic(visit.doneAt !== null);
  return (
    <MenuItem
      onClick={() => {
        close();
        startTransition(async () => {
          setDone(!done);
          await setVisitDoneAction(visit.id, !done);
        });
      }}
    >
      {done ? <IconUndo /> : <IconCheck />}
      {done ? "Obisk ni opravljen" : "Obisk opravljen"}
    </MenuItem>
  );
}
