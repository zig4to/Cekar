"use client";

import { useOptimistic, useTransition, type ReactNode } from "react";
import { MenuItem } from "@/components/ui/Menu";
import Modal from "@/components/ui/Modal";
import Button from "@/components/ui/Button";
import { IconCheck, IconInfo, IconUndo } from "@/components/ui/icons";
import { setVisitDoneAction } from "@/actions/cekar";
import { dateTimeLabel, formatEur, shortDateLabel, visitDayLabel } from "@/lib/cekar/text";
import clsx from "@/lib/utils/clsx";

// Obisk trgovine na seznamu (ista trgovina je lahko na seznamu večkrat).
export type VisitInfo = {
  id: string; // cekar_list_stores.id
  doneAt: string | null; // dan obiska (ob računu ali ročno)
  repeat: boolean; // trgovina je na seznamu večkrat
  createdAt?: string; // obisk dodan na seznam
  spent?: number | null; // zapravljeno na tem obisku (za Informacije)
};

// Meni ⋯ (na dnu): odpre okno z informacijami o obisku.
export function VisitInfoMenuItem({ onOpen, close }: { onOpen: () => void; close: () => void }) {
  return (
    <MenuItem
      onClick={() => {
        close();
        onOpen();
      }}
    >
      <IconInfo /> Informacije
    </MenuItem>
  );
}

// Okno z informacijami o obisku: kdaj je bil dodan, kdaj opravljen, znesek
// in dodatne vrstice (izdelki, cena …), ki jih poda klicatelj.
export function VisitInfoDialog({
  open,
  onClose,
  title,
  visit,
  extra = [],
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  visit: VisitInfo;
  extra?: [string, ReactNode][];
}) {
  const rows: [string, ReactNode][] = [
    ["Dodano na seznam", visit.createdAt ? dateTimeLabel(visit.createdAt) : "—"],
    [
      "Nabava",
      visit.doneAt ? (
        <span className="text-emerald-700 dark:text-emerald-400">{dateTimeLabel(visit.doneAt)}</span>
      ) : (
        "še ni opravljena"
      ),
    ],
    ["Zapravljeno", visit.spent != null ? formatEur(visit.spent) : "—"],
    ...extra,
  ];
  return (
    <Modal open={open} onClose={onClose} title={title}>
      <dl className="divide-y divide-gray-100 text-sm dark:divide-gray-800">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 py-2.5">
            <dt className="text-gray-500 dark:text-gray-400">{label}</dt>
            <dd className="text-right font-medium tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 flex justify-end">
        <Button type="button" variant="secondary" onClick={onClose}>
          Zapri
        </Button>
      </div>
    </Modal>
  );
}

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

// Isto kot VisitDoneMenuItem, a kot gumb s kljukico levo od menija ⋯ (mleko,
// jajca, meso): klik = nabavljeno (zelena), ponovni klik obisk spet odpre.
export function VisitDoneButton({ visit, label }: { visit: VisitInfo; label: string }) {
  const [, startTransition] = useTransition();
  const [done, setDone] = useOptimistic(visit.doneAt !== null);
  return (
    <button
      type="button"
      aria-label={done ? `${label}: obisk ni opravljen` : `${label}: nabavljeno`}
      aria-pressed={done}
      title={done ? "Obisk ni opravljen" : "Nabavljeno"}
      onClick={() =>
        startTransition(async () => {
          setDone(!done);
          await setVisitDoneAction(visit.id, !done);
        })
      }
      className={clsx(
        "flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium",
        done
          ? "border-emerald-500 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-600 dark:bg-emerald-950 dark:text-emerald-300 dark:hover:bg-emerald-900"
          : "border-gray-300 text-gray-500 hover:border-emerald-500 hover:text-emerald-700 dark:border-gray-600 dark:text-gray-400 dark:hover:text-emerald-300"
      )}
    >
      <IconCheck className="h-3.5 w-3.5" strokeWidth={done ? 3 : 2} />
      Kupljeno
    </button>
  );
}
