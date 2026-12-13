"use client";

import { useOptimistic, useTransition, type ReactNode } from "react";
import { MenuItem } from "@/components/ui/Menu";
import { IconCheck, IconUndo } from "@/components/ui/icons";
import { setVisitDoneAction } from "@/actions/cekar";
import { shortDateLabel, visitDayLabel } from "@/lib/cekar/text";
import clsx from "@/lib/utils/clsx";

// Obisk trgovine na seznamu (ista trgovina je lahko na seznamu večkrat).
export type VisitInfo = {
  id: string; // cekar_list_stores.id
  doneAt: string | null; // dan obiska (ob računu ali ročno)
  repeat: boolean; // trgovina je na seznamu večkrat
  createdAt?: string; // obisk dodan na seznam
};

// Oznaka ob imenu trgovine: dan opravljenega obiska (zeleno); neopravljen obisk
// trgovine, ki je na seznamu večkrat, je „dodano 13. 12.“ (sivo).
export function VisitBadge({ visit, stacked }: { visit: VisitInfo; stacked?: boolean }) {
  if (visit.doneAt) {
    return (
      <span
        className={clsx(
          "flex-shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200",
          // na telefonu pod imenom: brez ozadja, manjše
          stacked &&
            "max-sm:bg-transparent max-sm:p-0 max-sm:text-[0.8125rem] max-sm:leading-tight max-sm:text-emerald-700 max-sm:dark:bg-transparent max-sm:dark:text-emerald-400"
        )}
      >
        {visitDayLabel(visit.doneAt)}
      </span>
    );
  }
  if (!visit.repeat) return null;
  return (
    <span className="flex-shrink-0 rounded bg-gray-100 px-1.5 py-0.5 text-xs font-medium text-gray-600 dark:bg-gray-800 dark:text-gray-300">
      {visit.createdAt ? `dodano ${shortDateLabel(visit.createdAt)}` : "nov obisk"}
    </span>
  );
}

// Ime trgovine (ali izdelka) z oznako obiska. Opravljen obisk: na telefonu je
// ime zgoraj (manjše kot sicer) in dan spodaj; na računalniku v eni vrstici.
export function VisitTitle({
  visit,
  show = true,
  as: Tag = "span",
  className,
  after,
  children,
}: {
  visit: VisitInfo;
  show?: boolean; // stalni seznam nima obiskov
  as?: "span" | "h2";
  className?: string; // brez velikosti pisave (text-lg / sm:text-base doda sam)
  after?: ReactNode; // ob imenu (npr. količina)
  children: ReactNode;
}) {
  const stacked = show && visit.doneAt !== null;
  return (
    <span
      className={clsx(
        "flex min-w-0 gap-x-2",
        stacked ? "max-sm:flex-col max-sm:gap-y-0.5 sm:items-center" : "items-center"
      )}
    >
      <span className="flex min-w-0 items-center gap-2">
        <Tag
          className={clsx(
            className,
            "sm:text-base",
            stacked ? "max-sm:text-base max-sm:leading-tight" : "text-lg"
          )}
        >
          {children}
        </Tag>
        {after}
      </span>
      {show && <VisitBadge visit={visit} stacked={stacked} />}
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
