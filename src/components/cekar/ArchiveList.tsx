"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { IconArrowLeft, IconChevronRight, IconRepeat } from "@/components/ui/icons";
import { moveOpenItemsToNewListAction } from "@/actions/cekar";
import StoreLogo from "@/components/cekar/StoreLogo";
import SpentButton from "@/components/cekar/SpentButton";
import ReceiptButtons from "@/components/cekar/ReceiptButtons";
import { formatEur, itemsLabel, visitDayLabel } from "@/lib/cekar/text";
import { carriesOpenItems } from "@/lib/cekar/visits";
import clsx from "@/lib/utils/clsx";
import type { CekarArchivedList, CekarStore } from "@/lib/types/database.types";
import ListName from "@/components/cekar/ListName";

const dateLabel = (iso: string) =>
  new Date(iso).toLocaleDateString("sl-SI", {
    weekday: "short",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Europe/Ljubljana",
  });

// Seznam opravljenih nakupov (najnovejši najprej). Na kartici so trgovine
// nakupa z gumboma za znesek (€) in račun (kamera) — tudi po nakupu, brez
// odpiranja seznama. Klik na glavo odpre seznam (tam "Vrni med sezname").
export default function ArchiveList({ lists }: { lists: CekarArchivedList[] }) {
  // Odprt z domače strani (/arhiv#nakup-<id>): nakup označi in ga pokaži.
  // :target ob navigaciji v Next.js (pushState) ne deluje, zato prek hash.
  const [focused, setFocused] = useState<string | null>(null);
  useEffect(() => {
    const id = window.location.hash.replace(/^#nakup-/, "");
    if (!id || id === window.location.hash) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- hash je znan šele v brskalniku
    setFocused(id);
    document.getElementById(`nakup-${id}`)?.scrollIntoView({ block: "start" });
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Link
          href="/"
          aria-label="Nazaj na sezname"
          className="rounded p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100"
        >
          <IconArrowLeft />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-semibold">Arhiv nakupov</h1>
          <p className="text-xs text-gray-500 dark:text-gray-400">
            {lists.length === 0
              ? "Še ni opravljenih nakupov"
              : `${lists.length} opravljenih nakupov`}
          </p>
        </div>
      </div>

      {lists.length === 0 ? (
        <p className="rounded-lg border border-dashed border-gray-300 px-4 py-10 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
          Ko na seznamu klikneš „Nakupovanje zaključeno“, se seznam premakne sem.
        </p>
      ) : (
        <ul className="space-y-3">
          {lists.map((l) => (
            <ArchiveCard key={l.id} list={l} focused={focused === l.id} />
          ))}
        </ul>
      )}
    </div>
  );
}

function ArchiveCard({ list: l, focused }: { list: CekarArchivedList; focused: boolean }) {
  const [error, setError] = useState<string | null>(null);
  const movable = l.stores.filter(
    (s) => s.openItems.length > 0 && carriesOpenItems(s.store, s.spent)
  );
  const openStores = movable.length;
  const openTotal = movable.reduce((sum, s) => sum + s.openItems.length, 0);

  return (
    <li
      id={`nakup-${l.id}`}
      // odprt z domače strani (/arhiv#nakup-<id>): označen in ne pod zgornjo vrstico
      className={clsx(
        "scroll-mt-20 overflow-hidden rounded-lg border bg-white dark:bg-gray-900",
        focused
          ? "border-emerald-400 ring-2 ring-emerald-400 dark:border-emerald-700 dark:ring-emerald-700"
          : "border-gray-200 dark:border-gray-800"
      )}
    >
      <Link
        href={`/seznam/${l.id}`}
        className="flex items-center gap-3 p-4 hover:bg-gray-50 dark:hover:bg-gray-800/50"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <p className="min-w-0 flex-1 break-words font-medium"><ListName name={l.name} /></p>
            {l.spent > 0 && (
              <span className="flex-shrink-0 text-sm font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                {formatEur(l.spent)}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
            {dateLabel(l.archivedAt)} · {itemsLabel(l.itemCount)}
          </p>
        </div>
        <IconChevronRight className="h-4 w-4 flex-shrink-0 text-gray-400" />
      </Link>
      {openStores > 1 && (
        <div className="-mt-2 px-4 pb-2">
          <MoveOpenItems
            listId={l.id}
            visitId={null}
            label={`Prenesi vse neodkljukane (${openTotal}) na naslednji nakup`}
            groups={movable.map((s) => ({
              key: s.visitId,
              store: s.store,
              items: s.openItems,
            }))}
            onError={setError}
          />
        </div>
      )}

      {l.stores.length > 0 && (
        <ul className="divide-y divide-gray-100 border-t border-gray-100 bg-emerald-50/40 dark:divide-gray-800 dark:border-gray-800 dark:bg-emerald-950/10">
          {l.stores.map(({ visitId, store, doneAt, repeat, spent, openItems, receipts }) => (
            <li key={visitId} className="py-1 pl-4 pr-2">
              <div className="flex items-center gap-1">
                <StoreLogo name={store.name} />
                <span className="ml-1 min-w-0 flex-1 truncate text-sm">
                  {store.name}
                  {/* trgovina je na nakupu večkrat: kateri obisk */}
                  {repeat && doneAt && (
                    <span className="text-gray-500 dark:text-gray-400"> · {visitDayLabel(doneAt)}</span>
                  )}
                </span>
                <SpentButton
                  visitId={visitId}
                  storeName={store.name}
                  spent={spent}
                />
                <ReceiptButtons
                  householdId={l.householdId}
                  listId={l.id}
                  visitId={visitId}
                  store={store}
                  receipts={receipts}
                  onError={setError}
                />
              </div>
              {/* cena za kos ali znesek pri spent_means_bought: izdelek šteje kot kupljen */}
              {openItems.length > 0 && carriesOpenItems(store, spent) && (
                <div className="ml-7">
                  <MoveOpenItems
                    listId={l.id}
                    visitId={visitId}
                    label={`Prenesi neodkljukane (${openItems.length}) na naslednji nakup`}
                    groups={[{ key: visitId, store, items: openItems }]}
                    onError={setError}
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {error && <p className="px-4 pb-3 text-sm text-red-600 dark:text-red-400">{error}</p>}
    </li>
  );
}

// Neodkljukane (nekupljene) izdelke obiska trgovine (visitId null = vseh)
// prenese na nov seznam s trgovinami vred; potrditev na mestu, nato
// preusmeritev na nov seznam.
function MoveOpenItems({
  listId,
  visitId,
  label,
  groups,
  onError,
}: {
  listId: string;
  visitId: string | null;
  label: string;
  // predogled: kaj gre na nov seznam (po trgovinah)
  groups: {
    key: string;
    store: CekarStore;
    items: { id: string; name: string; quantity: number }[];
  }[];
  onError: (error: string | null) => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className={
          visitId === null
            ? // "vse" pod datumom: poln gumb z obrobo
              "my-1 flex items-center gap-1.5 rounded-md border border-emerald-300 bg-emerald-100 px-2.5 py-1.5 text-xs font-medium text-emerald-800 hover:border-emerald-400 hover:bg-emerald-200 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 dark:hover:border-emerald-700 dark:hover:bg-emerald-900"
            : "mb-1 flex items-center gap-1.5 rounded px-1.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100 dark:text-emerald-400 dark:hover:bg-emerald-950"
        }
      >
        <IconRepeat className="h-3.5 w-3.5" /> {label}
      </button>
    );
  }

  return (
    <div className="my-1 rounded-md border border-emerald-200 bg-white p-2.5 text-xs dark:border-emerald-900 dark:bg-gray-900">
      <div className="space-y-2">
        {groups.map(({ key, store, items }) => (
          <div key={key}>
            {groups.length > 1 && (
              <p className="mb-1 flex items-center gap-1.5 font-medium text-gray-700 dark:text-gray-200">
                <StoreLogo name={store.name} className="h-4 w-4" /> {store.name}
              </p>
            )}
            <ul className="space-y-0.5">
              {items.map((item) => (
                <li
                  key={item.id}
                  className={clsx(
                    "flex items-baseline gap-1.5 text-sm text-gray-800 dark:text-gray-100",
                    groups.length > 1 && "pl-5.5"
                  )}
                >
                  <span className="text-gray-400">•</span>
                  <span className="min-w-0 break-words">{item.name}</span>
                  {item.quantity > 1 && (
                    <span className="text-xs font-semibold text-gray-500 dark:text-gray-400">
                      {item.quantity}×
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <p className="mt-2.5 text-gray-600 dark:text-gray-300">
        Izdelki gredo z arhiva na seznam tega tedna (ali nov seznam).
      </p>
      <div className="mt-2 flex gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              onError(null);
              const res = await moveOpenItemsToNewListAction(listId, visitId);
              if (res?.error) onError(res.error);
            })
          }
          className="rounded bg-emerald-600 px-2 py-1 font-medium text-white hover:bg-emerald-700 disabled:opacity-60"
        >
          {pending ? "Prenašam …" : "Prenesi"}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => setConfirming(false)}
          className="rounded px-2 py-1 text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800"
        >
          Prekliči
        </button>
      </div>
    </div>
  );
}
