"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { IconArrowLeft, IconCheck, IconChevronDown } from "@/components/ui/icons";
import { readShowCategories } from "@/lib/cekar/collapsed";
import StoreLogo, { storeColor } from "@/components/cekar/StoreLogo";
import QuantityBadge from "@/components/cekar/QuantityBadge";
import { VisitTitle } from "@/components/cekar/VisitDone";
import { StoreGroupFrame } from "@/components/cekar/StoreGroup";
import { groupVisits } from "@/lib/cekar/visits";
import {
  cachedCatalog,
  cachedList,
  cachedStoreName,
  isCachedSingleStore,
} from "@/lib/cekar/preview";
import { groupByCategory, makeCategoryOf } from "@/lib/cekar/categories";
import { itemsLabel, visitDayLabel } from "@/lib/cekar/text";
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
  const showCategoryIds = readShowCategories();
  const { products, categories } = cachedCatalog();
  const categoryOf = makeCategoryOf(products, categories);

  const renderVisit = (visit: (typeof summary.visits)[number], nested: boolean) => {
      const storeId = visit.storeId;
      const items = summary.items.filter((i) => i.list_store_id === visit.id);
      const visitInfo = {
        id: visit.id,
        doneAt: visit.doneAt,
        repeat: summary.visits.filter((v) => v.storeId === storeId).length > 1,
      };
      if (isCachedSingleStore(storeId)) {
        // enako kot SingleItemStore: ena vrstica z izdelkom
        const item = items.find((i) => !i.checked) ?? items[0];
        const storeName = cachedStoreName(storeId);
        return (
          <section
            key={visit.id}
            className={clsx(
              "flex items-center gap-3 rounded-lg border border-gray-200 bg-white px-3 sm:py-2.5 dark:border-gray-800 dark:bg-gray-900",
              !summary.isTemplate && visitInfo.doneAt ? "py-3" : "py-4"
            )}
          >
            {!summary.isTemplate && item && (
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
            <VisitTitle
              visit={visitInfo}
              show={!summary.isTemplate}
              className={clsx(
                "min-w-0 break-words font-medium",
                item?.checked && "text-gray-400 line-through dark:text-gray-500"
              )}
              after={item && <QuantityBadge quantity={item.quantity} checked={item.checked} />}
            >
              {item?.name ?? storeName}
            </VisitTitle>
          </section>
        );
      }
      // enako kot StoreSection: neodkljukani po kategorijah, odkljukani na dnu
      const groups = groupByCategory(
        items.filter((i) => !i.checked),
        categoryOf,
        categories
      );
      const hideCategories = !showCategoryIds.includes(storeId);
      const showHeaders = !hideCategories && groups.some((g) => g.id !== null);
      const rows = [
        ...(hideCategories
          ? items.filter((i) => !i.checked).map((item) => ({ header: null, item }))
          : groups.flatMap((g) => [
              ...(showHeaders ? [{ header: g.name, item: null }] : []),
              ...g.items.map((item) => ({ header: null, item })),
            ])),
        ...items.filter((i) => i.checked).map((item) => ({ header: null, item })),
      ];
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
              "flex items-center gap-2 border-b border-gray-100 pl-3 pr-12 sm:py-2 dark:border-gray-800",
              nested ? "bg-white dark:bg-gray-900" : "bg-emerald-50/60 dark:bg-emerald-950/20",
              nested || (!summary.isTemplate && visitInfo.doneAt) ? "py-3" : "py-4"
            )}
          >
            <IconChevronDown className="h-4 w-4 flex-shrink-0 text-gray-500 dark:text-gray-400" />
            {nested ? (
              <h3
                className={clsx(
                  "min-w-0 truncate font-semibold",
                  visit.doneAt ? "text-emerald-700 dark:text-emerald-400" : "text-gray-700 dark:text-gray-200"
                )}
              >
                {visit.doneAt ? visitDayLabel(visit.doneAt) : "Nov obisk"}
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
            <>
              {/* kot AddItemInput v StoreSection: vnos na vrhu */}
              <div className="p-2">
                <div
                  className="h-10 rounded-md border"
                  style={{ borderColor: storeColor(cachedStoreName(storeId)) ?? "#10b981" }}
                />
              </div>
              <ul
                className={clsx(
                  "divide-y divide-gray-100 dark:divide-gray-800",
                  rows.length > 0 && "border-t border-gray-100 dark:border-gray-800"
                )}
              >
                {rows.map(({ header, item }, idx) =>
                  !item ? (
                    <li
                      key={idx}
                      className="bg-gray-50/70 px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:bg-gray-950/40 dark:text-gray-400"
                    >
                      {header}
                    </li>
                  ) : (
                  <li key={idx} className="flex items-center gap-3 px-3 py-2.5">
                    {!summary.isTemplate && (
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
                    <span
                      className={clsx(
                        "min-w-0 break-words",
                        item.checked && "text-gray-400 line-through dark:text-gray-500"
                      )}
                    >
                      {item.name}
                    </span>
                    <QuantityBadge quantity={item.quantity} checked={item.checked} />
                  </li>
                  )
                )}
              </ul>
            </>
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
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {summary.isTemplate
              ? `Stalni seznam · ${itemsLabel(summary.total)}`
              : summary.total === 0
              ? "Prazen seznam"
              : `${summary.checked} od ${summary.total} v košarici`}
          </p>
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
