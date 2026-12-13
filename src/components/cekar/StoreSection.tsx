"use client";

import { useState, type ComponentProps } from "react";
import { useRouter } from "next/navigation";
import Menu, { MenuItem } from "@/components/ui/Menu";
import {
  IconCheck,
  IconChevronDown,
  IconEye,
  IconEyeOff,
  IconList,
  IconMinus,
  IconPencil,
  IconPlus,
  IconTrash,
  IconX,
} from "@/components/ui/icons";
import AddItemInput from "@/components/cekar/AddItemInput";
import ReceiptButtons from "@/components/cekar/ReceiptButtons";
import SpentButton from "@/components/cekar/SpentButton";
import StoreLogo from "@/components/cekar/StoreLogo";
import {
  VisitDoneButton,
  VisitDoneMenuItem,
  VisitInfoDialog,
  VisitInfoMenuItem,
  VisitTitle,
  type VisitInfo,
} from "@/components/cekar/VisitDone";
import QuantityBadge from "@/components/cekar/QuantityBadge";
import { MAX_QUANTITY, shortDateLabel, visitDayLabel } from "@/lib/cekar/text";
import { isUncheckedStore } from "@/lib/cekar/visits";
import { setShowCategories } from "@/lib/cekar/collapsed";
import { groupByCategory } from "@/lib/cekar/categories";
import clsx from "@/lib/utils/clsx";
import type {
  CekarCategory,
  CekarItem,
  CekarProduct,
  CekarStore,
} from "@/lib/types/database.types";

// Izdelek, ki še čaka na potrditev strežnika (optimistično dodan).
const isTemp = (item: CekarItem) => item.id.startsWith("temp-");

// Ena trgovina na seznamu: glava, checklista (neodkljukani po kategorijah,
// znotraj po vrstnem redu dodajanja; odkljukani na dnu) in vnos s predlogi.
export default function StoreSection({
  listId,
  store,
  visit,
  items,
  products,
  onToggle,
  onAdd,
  onDelete,
  onEdit,
  onQuantity,
  onRemoveStore,
  initialHideCategories = true,
  categories,
  categoryOf,
  template = false,
  receiptProps,
  spent = null,
  onSpentSaved,
  nested = false,
}: {
  listId: string;
  store: CekarStore;
  visit: VisitInfo;
  items: CekarItem[];
  products: CekarProduct[];
  onToggle: (item: CekarItem) => void;
  onAdd: (name: string, quantity: number) => void;
  onDelete: (item: CekarItem) => void;
  onEdit: (item: CekarItem) => void;
  onQuantity: (item: CekarItem, quantity: number) => void;
  onRemoveStore: () => void;
  initialHideCategories?: boolean; // brez skupin po kategorijah (privzeto; piškotek hrani vklopljene)
  categories: CekarCategory[];
  categoryOf: (item: CekarItem) => string | null;
  template?: boolean; // stalni seznam: brez odkljukanja
  receiptProps?: Omit<ComponentProps<typeof ReceiptButtons>, "store">;
  spent?: number | null; // zapravljeno v tej trgovini
  onSpentSaved?: (amount: number | null) => void;
  nested?: boolean; // obisk v StoreGroup: glava z dnevom namesto logotipa in imena
}) {
  const router = useRouter();
  const open = items
    .filter((i) => !i.checked)
    .sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at));
  const checked = items
    .filter((i) => i.checked)
    .sort((a, b) => (a.checked_at ?? "").localeCompare(b.checked_at ?? ""));
  const openNames = open.map((i) => i.name);

  // Neodkljukani v skupinah po kategorijah (vrstni red kategorij = pot skozi
  // trgovino), odkljukani na dnu brez skupin. Naslovov ni, če je vse "Ostalo"
  // ali če so kategorije skrite z očesom (potem vrstni red dodajanja).
  const [hideCategories, setHideCategories] = useState(initialHideCategories);
  const groups = groupByCategory(open, categoryOf, categories);
  const showHeaders = !hideCategories && groups.some((g) => g.id !== null);
  type Row =
    | { type: "header"; id: string | null; name: string }
    | { type: "item"; item: CekarItem };
  const rows: Row[] = [
    ...(showHeaders
      ? groups.flatMap((g): Row[] => [
          { type: "header", id: g.id, name: g.name },
          ...g.items.map((item): Row => ({ type: "item", item })),
        ])
      : open.map((item): Row => ({ type: "item", item }))),
    ...checked.map((item): Row => ({ type: "item", item })),
  ];

  // Ob vsakem odprtju seznama so trgovine zložene; zloženost se ne shranjuje.
  const [collapsed, setCollapsedState] = useState(true);
  const [infoOpen, setInfoOpen] = useState(false);
  // Domače meso: izdelki brez kljukic (nabavljeno se označi s kljukico ob ⋯)
  const noCheck = template || isUncheckedStore(store);
  const toggleCollapsed = () => setCollapsedState((c) => !c);

  return (
    <section
      className={clsx(
        "overflow-hidden border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900",
        nested ? "rounded-md" : "rounded-lg"
      )}
    >
      <header
        className={clsx(
          "flex items-center gap-1 pr-2",
          nested ? "bg-white dark:bg-gray-900" : "bg-emerald-50/60 dark:bg-emerald-950/20",
          !collapsed && "border-b border-gray-100 dark:border-gray-800"
        )}
      >
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-expanded={!collapsed}
          className={clsx(
            "flex min-w-0 flex-1 items-center gap-2 pl-3 text-left sm:py-2",
            nested ? "py-3" : !template && visit.doneAt ? "py-3" : "py-4"
          )}
        >
          <IconChevronDown
            className={clsx(
              "h-4 w-4 flex-shrink-0 text-gray-500 transition-transform dark:text-gray-400",
              collapsed && "-rotate-90"
            )}
          />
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
              <StoreLogo name={store.name} className="h-7 w-7 sm:h-5 sm:w-5" />
              <VisitTitle visit={visit} show={!template} as="h2" className="min-w-0 truncate font-semibold">
                {store.name}
              </VisitTitle>
            </>
          )}
          <span className="flex-1" />
        </button>
        {/* znesek in račun ob nakupu — stalni seznam ju nima */}
        {!template && (
          <SpentButton
            visitId={visit.id}
            storeName={store.name}
            spent={spent}
            onSaved={onSpentSaved}
          />
        )}
        {!template && receiptProps && (
          <ReceiptButtons store={store} {...receiptProps} />
        )}
        {/* meso (znesek = kupljeno): kljukica nabavljeno ob meniju namesto v njem */}
        {!template && store.spent_means_bought && <VisitDoneButton visit={visit} label={store.name} />}
        <Menu label={`Možnosti za ${store.name}`}>
          {(close) => (
            <>
              <MenuItem
                onClick={() => {
                  close();
                  router.push(
                    `/nastavitve/trgovina/${store.id}?nazaj=${encodeURIComponent(`/seznam/${listId}`)}`
                  );
                }}
              >
                <IconList /> Uredi izdelke trgovine
              </MenuItem>
              {!template && !store.spent_means_bought && <VisitDoneMenuItem visit={visit} close={close} />}
              <RemoveStoreItems
                itemCount={items.length}
                onRemove={() => {
                  close();
                  onRemoveStore();
                }}
              />
              {/* skupine po kategorijah (piškotek, velja na vseh seznamih) */}
              <MenuItem
                onClick={() => {
                  close();
                  const next = !hideCategories;
                  setHideCategories(next);
                  setShowCategories(store.id, !next);
                }}
              >
                {hideCategories ? <IconEye /> : <IconEyeOff />}
                {hideCategories ? "Pokaži kategorije" : "Skrij kategorije"}
              </MenuItem>
              {!template && <VisitInfoMenuItem close={close} onOpen={() => setInfoOpen(true)} />}
            </>
          )}
        </Menu>
        {!template && (
          <VisitInfoDialog
            open={infoOpen}
            onClose={() => setInfoOpen(false)}
            title={store.name}
            visit={visit}
            extra={[
              ["Izdelki", `${items.filter((i) => i.checked).length} od ${items.length} odkljukanih`],
              ["Računi", String(receiptProps?.receipts.length ?? 0)],
            ]}
          />
        )}
      </header>

      {!collapsed && (
        <>
          {/* vnos je vedno na vrhu, takoj pod imenom trgovine */}
          <AddItemInput
            storeName={store.name}
            products={products}
            exclude={openNames}
            onAdd={onAdd}
          />

          <ul
            className={clsx(
              "divide-y divide-gray-100 dark:divide-gray-800",
              rows.length > 0 && "border-t border-gray-100 dark:border-gray-800"
            )}
          >
            {rows.map((row) => {
              if (row.type === "header") {
                return (
                  <li
                    key={`kategorija-${row.id ?? "ostalo"}`}
                    className="bg-gray-50/70 px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:bg-gray-950/40 dark:text-gray-400"
                  >
                    {row.name}
                  </li>
                );
              }
              const item = row.item;
              return (
              <li
                key={item.id}
                className={clsx("flex items-center gap-1 pr-1", isTemp(item) && "opacity-60")}
              >
                <button
                  type="button"
                  disabled={isTemp(item) || noCheck}
                  onClick={() => onToggle(item)}
                  className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5 text-left"
                >
                  {!noCheck && (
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
                </button>
                {!isTemp(item) && (
                  <>
                    {/* hitra sprememba količine — oznaka "3×" ob imenu se posodobi takoj (optimistično) */}
                    {!item.checked && (
                      <>
                        <button
                          type="button"
                          aria-label={`Manj: ${item.name}`}
                          disabled={item.quantity <= 1}
                          onClick={() => onQuantity(item, item.quantity - 1)}
                          className="rounded p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700 disabled:opacity-30 disabled:hover:bg-transparent dark:hover:bg-gray-800 dark:hover:text-gray-200"
                        >
                          <IconMinus />
                        </button>
                        <button
                          type="button"
                          aria-label={`Več: ${item.name}`}
                          disabled={item.quantity >= MAX_QUANTITY}
                          onClick={() => onQuantity(item, item.quantity + 1)}
                          className="rounded p-1.5 text-gray-400 hover:bg-emerald-50 hover:text-emerald-700 disabled:opacity-30 dark:hover:bg-emerald-950 dark:hover:text-emerald-300"
                        >
                          <IconPlus />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      aria-label={`Uredi ${item.name}`}
                      onClick={() => onEdit(item)}
                      className="rounded p-1.5 text-gray-400 hover:bg-gray-100 hover:text-gray-700 dark:hover:bg-gray-800 dark:hover:text-gray-200"
                    >
                      <IconPencil />
                    </button>
                    <button
                      type="button"
                      aria-label={`Odstrani ${item.name}`}
                      onClick={() => onDelete(item)}
                      className="rounded p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950 dark:hover:text-red-400"
                    >
                      <IconX />
                    </button>
                  </>
                )}
              </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

// Odstranitev trgovine s potrditvijo v istem meniju (namesto okna čez zaslon):
// prvi klik pod postavko odpre gumb "Potrdi izbris". Prazna trgovina gre takoj.
function RemoveStoreItems({
  itemCount,
  onRemove,
}: {
  itemCount: number;
  onRemove: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  return (
    <>
      <MenuItem
        danger
        onClick={() => (itemCount === 0 ? onRemove() : setConfirming((v) => !v))}
      >
        <IconTrash /> Odstrani s seznama
      </MenuItem>
      {confirming && (
        <div className="mt-1 border-t border-gray-200 px-1 pb-1 pt-2 dark:border-gray-700">
          <p className="mb-2 px-1 text-xs text-gray-500 dark:text-gray-400">
            Odstranijo se tudi izdelki ({itemCount}).
          </p>
          <button
            type="button"
            autoFocus
            onClick={(e) => {
              e.stopPropagation();
              onRemove();
            }}
            className="w-full rounded bg-red-600 px-2 py-1.5 text-sm font-semibold text-white hover:bg-red-700 dark:bg-red-500 dark:hover:bg-red-600"
          >
            Potrdi izbris
          </button>
        </div>
      )}
    </>
  );
}
