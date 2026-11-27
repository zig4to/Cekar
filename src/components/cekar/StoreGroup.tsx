"use client";

import { useState, type ReactNode } from "react";
import { IconChevronDown } from "@/components/ui/icons";
import StoreLogo from "@/components/cekar/StoreLogo";
import { formatEur } from "@/lib/cekar/text";
import clsx from "@/lib/utils/clsx";

// Trgovina, ki je na seznamu večkrat: ena glava (logo, ime, skupni znesek vseh
// obiskov), pod njo obiski kot vgnezdene sekcije (StoreSection nested). Ob
// odprtju je razprta, zloženost se ne shranjuje.
export default function StoreGroup({
  storeName,
  spent,
  count,
  children,
}: {
  storeName: string;
  spent: number | null; // vsota zneskov obiskov (null = brez zneska)
  count: number;
  children: ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  return <StoreGroupFrame storeName={storeName} spent={spent} count={count} collapsed={collapsed} onToggle={() => setCollapsed((c) => !c)}>{children}</StoreGroupFrame>;
}

// Videz skupine (tudi za ListPreview med nalaganjem).
export function StoreGroupFrame({
  storeName,
  spent,
  count,
  collapsed = false,
  onToggle,
  children,
}: {
  storeName: string;
  spent: number | null;
  count: number;
  collapsed?: boolean;
  onToggle?: () => void;
  children: ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-lg border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={!collapsed}
        className={clsx(
          "flex w-full min-w-0 items-center gap-2 bg-emerald-50/60 py-4 pl-3 pr-4 text-left sm:py-2 dark:bg-emerald-950/20",
          !collapsed && "border-b border-gray-100 dark:border-gray-800"
        )}
      >
        <IconChevronDown
          className={clsx(
            "h-4 w-4 flex-shrink-0 text-gray-500 transition-transform dark:text-gray-400",
            collapsed && "-rotate-90"
          )}
        />
        <StoreLogo name={storeName} className="h-7 w-7 sm:h-5 sm:w-5" />
        <h2 className="min-w-0 truncate text-lg font-semibold sm:text-base">{storeName}</h2>
        <span className="flex-shrink-0 text-xs text-gray-500 dark:text-gray-400">
          {count} {count === 2 ? "obiska" : count === 3 || count === 4 ? "obiski" : "obiskov"}
        </span>
        <span className="flex-1" />
        {spent !== null && (
          <span className="whitespace-nowrap text-sm font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
            {formatEur(spent)}
          </span>
        )}
      </button>
      {!collapsed && <div className="space-y-2 bg-gray-50/60 p-2 dark:bg-gray-950/30">{children}</div>}
    </section>
  );
}
