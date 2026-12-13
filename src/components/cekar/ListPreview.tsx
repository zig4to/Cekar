"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { IconArrowLeft, IconCheck, IconChevronDown } from "@/components/ui/icons";
import StoreLogo from "@/components/cekar/StoreLogo";
import QuantityBadge from "@/components/cekar/QuantityBadge";
import { VisitBadge, VisitTitle } from "@/components/cekar/VisitDone";
import { StoreGroupFrame } from "@/components/cekar/StoreGroup";
import { groupVisits } from "@/lib/cekar/visits";
import {
  cachedList,
  cachedStoreName,
  isCachedSingleStore,
  isCachedUncheckedStore,
} from "@/lib/cekar/preview";
import { formatEur, itemsLabel, shortDateLabel, visitDayLabel } from "@/lib/cekar/text";
import clsx from "@/lib/utils/clsx";
import ListName from "@/components/cekar/ListName";

// Takojšnji pogled seznama med nalaganjem (loading.tsx): iz povzetka, ki ga
// je domača stran že imela, nariše glavo, trgovine in izdelke v enaki
// postavitvi kot ListView. Ko strežnik vrne sveže podatke, ga ListView
// zamenja. Brez povzetka (neposreden obisk URL-ja) pokaže okostje.
export default function ListPreview() {
  const { id } = useParams<{ id: string }>();
  const summary = cachedList(id);

  if (!summary) return <ListSkeleton />;

  const renderVisit = (visit: (typeof summary.visits)[number], nested: boolean) => {
      const storeId = visit.storeId;
      const items = summary.items.filter((i) => i.list_store_id === visit.id);
      const visitInfo = {
        id: visit.id,
        doneAt: visit.doneAt,
        repeat: summary.visits.filter((v) => v.storeId === storeId).length > 1,
        createdAt: visit.createdAt,
      };
      if (isCachedSingleStore(storeId)) {
        // enako kot SingleItemStore: ena vrstica z izdelkom
        const item = items.find((i) => !i.checked) ?? items[0];
        const storeName = cachedStoreName(storeId);
        const hasMeta =
          (item !== undefined && item.quantity > 1) ||
          (!summary.isTemplate && (visitInfo.doneAt !== null || visitInfo.repeat));
        return (
          <section
            key={visit.id}
            className={clsx(
              "flex items-center gap-3 rounded-lg border border-gray-200 bg-white px-3 sm:py-2.5 dark:border-gray-800 dark:bg-gray-900",
              hasMeta ? "py-3" : "py-4"
            )}
          >
            {!summary.isTemplate && item && !isCachedUncheckedStore(storeId) && (
              <span
                className={clsx(
                  "flex h-5 w-5 flex-shrink-0 items-center justify-center rounded border-2",
                  item.checked
                    ? "border-emerald-500 bg-emerald-500 text-white"
                    : "border-gray-300 dark:border-gray-600"
                )}
              >
                {item.checked && <IconCheck className="h-3.5 w-3.5" strokeWidth={3} />}
              </span>
            )}
            <StoreLogo name={storeName} className="h-7 w-7 sm:h-5 sm:w-5" />
            <span className="flex min-w-0 flex-1 gap-x-2 max-sm:flex-col max-sm:gap-y-1 sm:items-center">
              <span
                className={clsx(
                  "min-w-0 break-words font-medium sm:text-base",
                  hasMeta ? "max-sm:text-base max-sm:leading-tight" : "text-lg",
                  item?.checked && "text-gray-400 line-through dark:text-gray-500"
                )}
              >
                {item?.name ?? storeName}
              </span>
              {hasMeta && (
                <span className="flex min-w-0 flex-wrap items-center gap-2">
                  {item && <QuantityBadge quantity={item.quantity} checked={item.checked} />}
                  {!summary.isTemplate && <VisitBadge visit={visitInfo} stacked />}
                </span>
              )}
            </span>
          </section>
        );
      }
      // enako kot StoreSection: ob odprtju seznama je trgovina zložena (samo glava)
      return (
        <section
          key={visit.id}
          className={clsx(
            "overflow-hidden border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900",
            nested ? "rounded-md" : "rounded-lg"
          )}
        >
          <header
            className={clsx(
              "flex items-center gap-2 pl-3 pr-12 sm:py-2",
              nested ? "bg-white dark:bg-gray-900" : "bg-emerald-50/60 dark:bg-emerald-950/20",
              nested || (!summary.isTemplate && visitInfo.doneAt) ? "py-3" : "py-4"
            )}
          >
            <IconChevronDown className="h-4 w-4 flex-shrink-0 -rotate-90 text-gray-500 dark:text-gray-400" />
            {nested ? (
              <h3
                className={clsx(
                  "min-w-0 truncate font-semibold",
                  visit.doneAt ? "text-emerald-700 dark:text-emerald-400" : "text-gray-700 dark:text-gray-200"
                )}
              >
                {visit.doneAt
                  ? visitDayLabel(visit.doneAt)
                  : visit.createdAt
                    ? `Dodano ${shortDateLabel(visit.createdAt)}`
                    : "Nov obisk"}
              </h3>
            ) : (
              <>
                <StoreLogo name={cachedStoreName(storeId)} className="h-7 w-7 sm:h-5 sm:w-5" />
                <VisitTitle
                  visit={visitInfo}
                  show={!summary.isTemplate}
                  as="h2"
                  className="min-w-0 truncate font-semibold"
                >
                  {cachedStoreName(storeId)}
                </VisitTitle>
              </>
            )}
            <span className="flex-1" />
          </header>
        </section>
      );
  };

  return (
    <div className="space-y-4 pb-24">
      <div className="flex items-center gap-2">
        <Link
          href="/"
          aria-label="Nazaj na sezname"
          className="-ml-2 rounded-md p-2 text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800"
        >
          <IconArrowLeft className="h-5 w-5" />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-semibold"><ListName name={summary.name} /></h1>
          {(summary.isTemplate || summary.total === 0 || (summary.spent ?? 0) > 0) && (
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {summary.isTemplate
                ? `Stalni seznam · ${itemsLabel(summary.total)}`
                : summary.total === 0
                ? "Prazen seznam"
                : `Zapravljeno: ${formatEur(summary.spent ?? 0)}`}
            </p>
          )}
        </div>
        {/* prostor za meni, da se glava ob zamenjavi ne premakne */}
        <span className="h-9 w-9" />
      </div>

      {!summary.isTemplate && summary.total > 0 && (
        <div className="h-1.5 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-800">
          <div
            className="h-full rounded-full bg-emerald-500"
            style={{ width: `${(summary.checked / summary.total) * 100}%` }}
          />
        </div>
      )}

      {groupVisits(summary.visits, (v) => v.storeId, isCachedSingleStore).map((group) =>
        group.visits.length === 1 ? (
          renderVisit(group.visits[0], false)
        ) : (
          <StoreGroupFrame
            key={`skupina-${group.storeId}`}
            storeName={cachedStoreName(group.storeId)}
            count={group.visits.length}
            spent={null}
            collapsed
          >
            {group.visits.map((visit) => renderVisit(visit, true))}
          </StoreGroupFrame>
        )
      )}
    </div>
  );
}

function Bar({ className }: { className: string }) {
  return <div className={clsx("animate-pulse rounded bg-gray-200 dark:bg-gray-800", className)} />;
}

export function ListSkeleton() {
  return (
    <div className="space-y-4">
      <div className="space-y-2 py-1">
        <Bar className="h-6 w-1/2" />
        <Bar className="h-4 w-1/3" />
      </div>
      {[0, 1].map((n) => (
        <div
          key={n}
          className="space-y-3 rounded-lg border border-gray-200 p-3 dark:border-gray-800"
        >
          <Bar className="h-5 w-1/3" />
          <Bar className="h-4 w-3/4" />
          <Bar className="h-4 w-2/3" />
        </div>
      ))}
    </div>
  );
}
