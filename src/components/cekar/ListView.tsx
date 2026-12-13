"use client";

import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  addItemAction,
  clearCheckedAction,
  deleteItemAction,
  finishListAction,
  deleteListAction,
  moveOpenItemsToNextVisitAction,
  unarchiveListAction,
  removeStoreFromListAction,
  renameListAction,
  toggleItemAction,
  updateItemAction,
} from "@/actions/cekar";
import { createClient } from "@/lib/supabase/client";
import { rememberList } from "@/lib/cekar/preview";
import { makeCategoryOf } from "@/lib/cekar/categories";
import { formatEur, itemsLabel } from "@/lib/cekar/text";
import Menu, { MenuItem } from "@/components/ui/Menu";
import PromptDialog from "@/components/ui/PromptDialog";
import { IconArrowLeft, IconCheck, IconPencil, IconPlus, IconTrash } from "@/components/ui/icons";
import StoreSection from "@/components/cekar/StoreSection";
import StoreGroup from "@/components/cekar/StoreGroup";
import { carriesOpenItems, groupVisits } from "@/lib/cekar/visits";
import SingleItemStore from "@/components/cekar/SingleItemStore";
import AddStoreDialog from "@/components/cekar/AddStoreDialog";
import QuickAddDialog from "@/components/cekar/QuickAddDialog";
import WriteToListDialog from "@/components/cekar/WriteToListDialog";
import Button from "@/components/ui/Button";
import Modal from "@/components/ui/Modal";
import ItemEditDialog from "@/components/cekar/ItemEditDialog";
import StoreLogo from "@/components/cekar/StoreLogo";
import type { CekarItem, CekarListDetail, CekarProduct } from "@/lib/types/database.types";
import ListName from "@/components/cekar/ListName";

type CategoryOp = { productId: string; categoryId: string | null };

function applyCategoryOp(products: CekarProduct[], op: CategoryOp): CekarProduct[] {
  return products.map((p) => (p.id === op.productId ? { ...p, category_id: op.categoryId } : p));
}

type OptimisticOp =
  | { type: "toggle"; id: string; checked: boolean }
  | { type: "add"; item: CekarItem }
  | { type: "delete"; id: string }
  | { type: "edit"; id: string; name: string; quantity: number };

function applyOp(items: CekarItem[], op: OptimisticOp): CekarItem[] {
  switch (op.type) {
    case "toggle":
      return items.map((i) =>
        i.id === op.id
          ? { ...i, checked: op.checked, checked_at: op.checked ? new Date().toISOString() : null }
          : i
      );
    case "add":
      return [...items, op.item];
    case "delete":
      return items.filter((i) => i.id !== op.id);
    case "edit":
      return items.map((i) =>
        i.id === op.id ? { ...i, name: op.name, quantity: op.quantity } : i
      );
  }
}

// Pogled enega nakupovalnega seznama: trgovine (v vrstnem redu seznama),
// pod vsako checklista izdelkov in vnos s predlogi iz kataloga te trgovine.
// Spremembe se prikažejo takoj (useOptimistic), strežnik jih potrdi prek
// revalidatePath; spremembe drugih članov pridejo prek Supabase realtime.
export default function ListView({
  detail,
  showCategoryStoreIds,
  shoppingLists,
  newListName,
  transferName,
}: {
  detail: CekarListDetail;
  showCategoryStoreIds: string[]; // trgovine z vklopljenimi kategorijami (piškotek)
  shoppingLists: { id: string; name: string }[]; // cilji za "Zapiši na seznam"
  newListName: string; // predlog imena novega seznama ("Nakup 27. 11.")
  transferName: string; // kam gredo neodkljukani ob zaključku (npr. "December · 2. teden")
}) {
  const { list, stores, visits, allStores, categories } = detail;
  const router = useRouter();
  const [items, applyOptimistic] = useOptimistic(detail.items, applyOp);
  // Katalog z optimistično spremembo kategorije: izdelek se takoj premakne v
  // novo skupino, še preden strežnik potrdi.
  const [products, applyCategory] = useOptimistic(detail.products, applyCategoryOp);
  const categoryOf = makeCategoryOf(products, categories);
  const [, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [renamingList, setRenamingList] = useState(false);
  const [editingItem, setEditingItem] = useState<CekarItem | null>(null);
  const [addingStore, setAddingStore] = useState(false);
  const [quickAdd, setQuickAdd] = useState(false);
  const [writing, setWriting] = useState(false);
  const [finishStep, setFinishStep] = useState<"ask" | "info" | null>(null);
  const [finishing, startFinishing] = useTransition();
  // po vnosu zneska: neodkljukane izdelke obiska prenesem v naslednji obisk?
  const [moveAsk, setMoveAsk] = useState<{
    visitId: string;
    storeName: string;
    items: CekarItem[];
    askFinish: boolean; // potem še vprašanje o zaključku nakupa
  } | null>(null);
  const [moving, startMoving] = useTransition();
  const isTemplate = list.is_template;
  const archived = list.archived_at !== null;
  const spentTotal = visits.reduce((a, v) => a + (v.spent ?? 0), 0);
  // trgovine, ki so na seznamu večkrat — njihovi obiski v glavi pokažejo dan
  const repeated = new Set(
    visits.filter((v, i) => visits.findIndex((w) => w.store.id === v.store.id) !== i).map((v) => v.store.id)
  );
  const tempSeq = useRef(0);

  // Živo osveževanje: ob katerikoli spremembi izdelkov/trgovin na seznamih
  // gospodinjstva (RLS omeji dogodke) osvežimo strežniške podatke.
  useEffect(() => {
    const supabase = createClient();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 300);
    };
    const channel = supabase
      .channel(`cekar-list-${list.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "cekar_items" }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "cekar_list_stores" }, refresh)
      .subscribe();
    return () => {
      clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [list.id, router]);

  // Povzetek za takojšnji pogled ob naslednjem odprtju (loading.tsx).
  useEffect(() => {
    rememberList(
      {
        id: list.id,
        name: list.name,
        isTemplate: list.is_template,
        weekStart: list.week_start,
        current: false, // rememberList ohrani vrednost z domače strani
        storeNames: stores.map((s) => s.name),
        storeIds: stores.map((s) => s.id),
        visits: visits.map((v) => ({
          id: v.id,
          storeId: v.store.id,
          doneAt: v.doneAt,
          createdAt: v.createdAt,
        })),
        items: detail.items.map(({ id, store_id, list_store_id, product_id, name, checked, quantity }) => ({
          id,
          store_id,
          list_store_id,
          product_id,
          name,
          checked,
          quantity,
        })),
        total: detail.items.length,
        checked: detail.items.filter((i) => i.checked).length,
        spent: visits.reduce((a, v) => a + (v.spent ?? 0), 0),
      },
      allStores,
      detail.products,
      categories
    );
  }, [archived, list.id, list.name, list.is_template, list.week_start, stores, visits, allStores, detail.items, detail.products, categories]);

  const run = (op: OptimisticOp, action: () => Promise<{ error?: string }>) => {
    setError(null);
    startTransition(async () => {
      applyOptimistic(op);
      const res = await action();
      if (res.error) setError(res.error);
    });
  };

  const onToggle = (item: CekarItem) =>
    run({ type: "toggle", id: item.id, checked: !item.checked }, () =>
      toggleItemAction(item.id, !item.checked)
    );

  // visitId: obisk, v katerega gre izdelek; brez njega (Hitro dodaj) zadnji
  // neopravljen obisk trgovine — enako izbere strežnik (addItemAction).
  const onAdd = (storeId: string, name: string, quantity = 1, visitId?: string) => {
    const now = new Date().toISOString();
    const target =
      visitId ?? [...visits].reverse().find((v) => v.store.id === storeId && !v.doneAt)?.id ?? null;
    run(
      {
        type: "add",
        item: {
          id: `temp-${++tempSeq.current}`,
          list_id: list.id,
          store_id: storeId,
          list_store_id: target,
          product_id: null,
          name,
          note: null,
          checked: false,
          checked_at: null,
          position: Number.MAX_SAFE_INTEGER,
          quantity,
          created_at: now,
        },
      },
      () => addItemAction(list.id, storeId, name, quantity, visitId)
    );
  };

  const onSaveEdit = (
    item: CekarItem,
    name: string,
    quantity: number,
    categoryId: string | null
  ) => {
    const categoryChanged = categoryId !== categoryOf(item);
    setError(null);
    startTransition(async () => {
      applyOptimistic({ type: "edit", id: item.id, name, quantity });
      if (categoryChanged && item.product_id) {
        applyCategory({ productId: item.product_id, categoryId });
      }
      // kategorijo vedno zapišemo: tudi ugibana (še neshranjena) se tako potrdi
      const res = await updateItemAction(item.id, name, quantity, categoryId);
      if (res.error) setError(res.error);
    });
  };

  const onQuantity = (item: CekarItem, quantity: number) =>
    run({ type: "edit", id: item.id, name: item.name, quantity }, () =>
      updateItemAction(item.id, item.name, quantity)
    );

  const onDelete = (item: CekarItem) =>
    run({ type: "delete", id: item.id }, () => deleteItemAction(item.id));

  const onRemoveStore = (visitId: string) => {
    setError(null);
    startTransition(async () => {
      const res = await removeStoreFromListAction(visitId);
      if (res.error) setError(res.error);
    });
  };

  // Zaključek nakupa: nekupljeni izdelki gredo na nov seznam (razen obiskov,
  // kjer izdelek šteje kot kupljen — carriesOpenItems, enako kot finishListAction).
  const transferItems = items.filter(
    (i) =>
      !i.checked &&
      !i.id.startsWith("temp-") &&
      visits.some((v) => v.id === i.list_store_id && carriesOpenItems(v.store, v.spent))
  );
  const transferable = transferItems.length;
  // za predogled: po trgovinah v vrstnem redu seznama
  const transferByStore = stores
    .map((store) => ({ store, items: transferItems.filter((i) => i.store_id === store.id) }))
    .filter((g) => g.items.length > 0);
  const startFinish = () => {
    if (transferable > 0) setFinishStep("info");
    else doFinish();
  };
  const doFinish = () => {
    setError(null);
    startFinishing(async () => {
      const res = await finishListAction(list.id);
      if (res?.error) {
        setError(res.error);
        setFinishStep(null);
      }
    });
  };
  // Vpisan zadnji manjkajoči znesek (trgovine z izdelki, ki znesek sploh imajo)
  // → vprašaj, ali zaključimo nakup.
  // Vnesen znesek = obisk opravljen. Ima obisk neodkljukane izdelke → vprašaj,
  // ali gredo v naslednji obisk te trgovine (s predogledom izdelkov).
  const onSpentSaved = (visitId: string, amount: number | null) => {
    const visit = visits.find((v) => v.id === visitId);
    if (amount === null || archived || isTemplate || !visit) return;
    const required = visits.filter(
      (v) => !v.store.single_item && items.some((i) => i.list_store_id === v.id)
    );
    const askFinish =
      visit.spent === null &&
      required.length > 0 &&
      required.every((v) => v.id === visitId || v.spent !== null);
    // vnesen znesek pri spent_means_bought = kupljeno, nič ni za prenesti
    const open = visit.store.spent_means_bought
      ? []
      : items.filter(
          (i) => i.list_store_id === visitId && !i.checked && !i.id.startsWith("temp-")
        );
    if (open.length) {
      setMoveAsk({ visitId, storeName: visit.store.name, items: open, askFinish });
    } else if (askFinish) {
      setFinishStep("ask");
    }
  };
  const answerMove = (move: boolean) => {
    if (!moveAsk) return;
    if (!move) {
      setMoveAsk(null);
      if (moveAsk.askFinish) setFinishStep("ask");
      return;
    }
    setError(null);
    startMoving(async () => {
      const res = await moveOpenItemsToNextVisitAction(moveAsk.visitId);
      if (res.error) setError(res.error);
      // izdelki so v novem obisku brez zneska → nakup še ni zaključen
      setMoveAsk(null);
    });
  };

  const total = items.length;
  const checked = items.filter((i) => i.checked).length;

  // en obisk: SingleItemStore ali StoreSection (nested = znotraj StoreGroup)
  const renderVisit = (visit: (typeof visits)[number], nested: boolean) => {
    const { store } = visit;
      const own = items.filter((i) => i.list_store_id === visit.id);
      const visitInfo = {
        id: visit.id,
        doneAt: visit.doneAt,
        repeat: repeated.has(store.id),
        createdAt: visit.createdAt,
        spent: visit.spent,
      };
      if (store.single_item) {
        return (
          <SingleItemStore
            listId={list.id}
            key={visit.id}
            store={store}
            visit={visitInfo}
            item={own.find((i) => !i.checked) ?? own[0]}
            template={isTemplate}
            onToggle={onToggle}
            onQuantity={onQuantity}
            onAdd={(name) => onAdd(store.id, name, 1, visit.id)}
            onRemoveStore={() => onRemoveStore(visit.id)}
          />
        );
      }
      return (
      <StoreSection
        key={visit.id}
        listId={list.id}
        store={store}
        visit={visitInfo}
        items={own}
        products={products.filter((p) => p.store_id === store.id)}
        onToggle={onToggle}
        onAdd={(name, quantity) => onAdd(store.id, name, quantity, visit.id)}
        onDelete={onDelete}
        onEdit={setEditingItem}
        onQuantity={onQuantity}
        onRemoveStore={() => onRemoveStore(visit.id)}
        initialHideCategories={!showCategoryStoreIds.includes(store.id)}
        categories={categories}
        categoryOf={categoryOf}
        receiptProps={{
          householdId: list.household_id,
          listId: list.id,
          visitId: visit.id,
          receipts: detail.receipts.filter((r) => r.list_store_id === visit.id),
          onError: setError,
        }}
        spent={visit.spent}
        onSpentSaved={(amount) => onSpentSaved(visit.id, amount)}
        template={isTemplate}
        nested={nested}
      />
      );
  };

  return (
    // pb-24: zadnja trgovina ne sme ostati pod plavajočim gumbom
    <div className="space-y-4 pb-24">
      <div className="flex items-center gap-2">
        <Link
          href={archived ? "/arhiv" : "/"}
          aria-label="Nazaj na sezname"
          className="-ml-2 rounded-md p-2 text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-gray-800"
        >
          <IconArrowLeft className="h-5 w-5" />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-xl font-semibold"><ListName name={list.name} /></h1>
          {(isTemplate || total === 0 || spentTotal > 0) && (
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {isTemplate
                ? `Stalni seznam · ${itemsLabel(total)}`
                : total === 0
                  ? "Prazen seznam"
                  : `Zapravljeno: ${formatEur(spentTotal)}`}
            </p>
          )}
        </div>
        <Menu label="Možnosti seznama">
          {(close) => (
            <>
              <MenuItem
                onClick={() => {
                  close();
                  setRenamingList(true);
                }}
              >
                <IconPencil /> Preimenuj
              </MenuItem>
              {/* stalni seznam se ne odkljukuje in ne briše */}
              {!isTemplate && (
                <>
              <MenuItem
                onClick={() => {
                  close();
                  startTransition(async () => {
                    await clearCheckedAction(list.id);
                  });
                }}
              >
                <IconTrash /> Počisti odkljukane
              </MenuItem>
              <MenuItem
                danger
                onClick={() => {
                  close();
                  if (window.confirm(`Izbrišem seznam „${list.name}“?`)) {
                    startTransition(async () => {
                      await deleteListAction(list.id);
                    });
                  }
                }}
              >
                <IconTrash /> Izbriši seznam
              </MenuItem>
                </>
              )}
            </>
          )}
        </Menu>
      </div>

      {isTemplate && (
        <Button
          onClick={() => setWriting(true)}
          disabled={total === 0}
          className="w-full"
        >
          <IconPlus />
          Zapiši na seznam
        </Button>
      )}

      {!isTemplate && total > 0 && (
        <div className="h-1.5 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-800">
          <div
            className="h-full rounded-full bg-emerald-500 transition-all"
            style={{ width: `${(checked / total) * 100}%` }}
          />
        </div>
      )}

      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}

      {stores.length === 0 && (
        <p className="rounded-lg border border-dashed border-gray-300 px-4 py-8 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
          Dodaj trgovino, v kateri boš nakupoval, nato pod njo izdelke.
        </p>
      )}

      {groupVisits(visits, (v) => v.store.id, (id) => !!stores.find((s) => s.id === id)?.single_item).map((group) => {
        if (group.visits.length === 1) return renderVisit(group.visits[0], false);
        const store = group.visits[0].store;
        const withSpent = group.visits.filter((v) => v.spent !== null);
        return (
          <StoreGroup
            key={`skupina-${store.id}`}
            storeName={store.name}
            count={group.visits.length}
            spent={withSpent.length ? withSpent.reduce((a, v) => a + (v.spent ?? 0), 0) : null}
          >
            {group.visits.map((visit) => renderVisit(visit, true))}
          </StoreGroup>
        );
      })}


      <button
        type="button"
        onClick={() => setAddingStore(true)}
        className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-emerald-400 py-3 text-sm font-medium text-emerald-700 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-400 dark:hover:bg-emerald-950/40"
      >
        <IconPlus /> Dodaj trgovino
      </button>

      {/* nakupovanje zaključeno → potrditev v istem mestu → seznam v arhiv */}
      {!isTemplate && !archived && <FinishShopping onConfirm={startFinish} pending={finishing} />}

      <Modal
        open={moveAsk !== null}
        onClose={() => !moving && answerMove(false)}
        title="Prenesem neodkljukane?"
      >
        {moveAsk && (
          <>
            <p className="text-sm text-gray-600 dark:text-gray-300">
              V trgovini {moveAsk.storeName} ostajajo neodkljukani izdelki ({moveAsk.items.length}).
              Prenesem jih na naslednji obisk te trgovine?
            </p>
            <ul className="mt-3 max-h-64 space-y-1 overflow-y-auto rounded-md border border-gray-200 p-3 dark:border-gray-800">
              <li className="mb-1 flex items-center gap-1.5 text-xs font-medium text-gray-500 dark:text-gray-400">
                <StoreLogo name={moveAsk.storeName} className="h-4 w-4" /> {moveAsk.storeName} · nov obisk
              </li>
              {moveAsk.items.map((item) => (
                <li
                  key={item.id}
                  className="flex items-baseline gap-1.5 text-sm text-gray-800 dark:text-gray-100"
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
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="secondary" onClick={() => answerMove(false)} disabled={moving}>
                Ne
              </Button>
              <Button autoFocus onClick={() => answerMove(true)} disabled={moving}>
                {moving ? "Prenašam …" : "Da, prenesi"}
              </Button>
            </div>
          </>
        )}
      </Modal>

      <Modal
        open={finishStep === "ask"}
        onClose={() => setFinishStep(null)}
        title="Zaključim nakup?"
      >
        <p className="text-sm text-gray-600 dark:text-gray-300">
          Vpisani so zneski za vse trgovine. Nakup se premakne v arhiv.
        </p>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setFinishStep(null)} disabled={finishing}>
            Ne
          </Button>
          <Button autoFocus onClick={startFinish} disabled={finishing}>
            Da, zaključi
          </Button>
        </div>
      </Modal>

      <Modal
        open={finishStep === "info"}
        onClose={() => !finishing && setFinishStep(null)}
        title="Naslednji nakup"
      >
        <p className="text-sm text-gray-700 dark:text-gray-200">
          Nekupljeni izdelki ({transferable}) gredo na „{transferName}“:
        </p>
        <div className="mt-3 max-h-[50vh] space-y-3 overflow-y-auto rounded-md border border-gray-200 p-3 dark:border-gray-800">
          {transferByStore.map(({ store, items: storeItems }) => (
            <div key={store.id}>
              <p className="mb-1 flex items-center gap-1.5 text-xs font-medium text-gray-500 dark:text-gray-400">
                <StoreLogo name={store.name} className="h-4 w-4" /> {store.name} ({storeItems.length})
              </p>
              <ul className="space-y-1">
                {storeItems.map((item) => (
                  <li
                    key={item.id}
                    className="flex items-baseline gap-1.5 text-sm text-gray-800 dark:text-gray-100"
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
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="secondary" onClick={() => setFinishStep(null)} disabled={finishing}>
            Prekliči
          </Button>
          <Button autoFocus onClick={doFinish} disabled={finishing}>
            {finishing ? "Zaključujem …" : "Zaključi in prenesi"}
          </Button>
        </div>
      </Modal>

      {/* arhiviran seznam: pas na dnu strani (kjer je bil „Nakupovanje zaključeno“) */}
      {archived && (
        <div className="flex items-center gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm dark:border-amber-900 dark:bg-amber-950/40">
          <p className="min-w-0 flex-1 text-amber-900 dark:text-amber-200">
            Nakupovanje zaključeno{" "}
            {new Date(list.archived_at!).toLocaleDateString("sl-SI", {
              day: "numeric",
              month: "long",
              year: "numeric",
            })}{" "}
            · seznam je v arhivu.
          </p>
          <Button
            variant="secondary"
            className="flex-shrink-0"
            onClick={() =>
              startTransition(async () => {
                const res = await unarchiveListAction(list.id);
                if (res.error) setError(res.error);
              })
            }
          >
            Vrni med sezname
          </Button>
        </div>
      )}

      <button
        type="button"
        onClick={() => setQuickAdd(true)}
        className="fixed bottom-5 right-5 z-40 flex items-center gap-2 rounded-full bg-emerald-600 px-5 py-3.5 font-medium text-white shadow-lg shadow-emerald-900/30 hover:bg-emerald-700"
      >
        <IconPlus className="h-5 w-5" />
        Hitro dodaj
      </button>

      <QuickAddDialog
        open={quickAdd}
        onClose={() => setQuickAdd(false)}
        listStores={stores}
        allStores={allStores}
        products={products}
        items={items}
        onAdd={onAdd}
      />
      {isTemplate && (
        <WriteToListDialog
          open={writing}
          onClose={() => setWriting(false)}
          items={items.filter((i) => !i.id.startsWith("temp-"))}
          stores={stores}
          lists={shoppingLists}
          newListName={newListName}
        />
      )}
      <AddStoreDialog
        open={addingStore}
        onClose={() => setAddingStore(false)}
        listId={list.id}
        stores={allStores}
        onListIds={stores.map((s) => s.id)}
      />
      <PromptDialog
        open={renamingList}
        onClose={() => setRenamingList(false)}
        title="Preimenuj seznam"
        label="Ime seznama"
        initialValue={list.name}
        onSubmit={(name) => renameListAction(list.id, name)}
      />
      <ItemEditDialog
        item={editingItem}
        onClose={() => setEditingItem(null)}
        categories={categories}
        categoryOf={categoryOf}
        onSave={onSaveEdit}
      />
    </div>
  );
}

// "Nakupovanje zaključeno" pod "Dodaj trgovino": prvi klik odpre majhno potrditev
// na istem mestu (ne okna čez zaslon), potrditev zaključi nakup (onConfirm:
// ob nekupljenih izdelkih še okno o novem nakupu).
function FinishShopping({ onConfirm, pending }: { onConfirm: () => void; pending: boolean }) {
  const [confirming, setConfirming] = useState(false);

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="flex w-full items-center justify-center gap-2 rounded-lg border border-gray-200 bg-white py-2.5 text-sm font-medium text-gray-600 hover:border-emerald-300 hover:text-emerald-700 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-400 dark:hover:border-emerald-800 dark:hover:text-emerald-400"
      >
        <IconCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" /> Nakupovanje zaključeno
      </button>
    );
  }

  return (
    <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-3 dark:border-emerald-900 dark:bg-emerald-950/40">
      <p className="text-sm font-medium text-emerald-900 dark:text-emerald-100">
        Ali ste prepričani?
      </p>
      <p className="mt-0.5 text-xs text-emerald-800/80 dark:text-emerald-200/70">
        Seznam se premakne v arhiv nakupov. Od tam ga lahko kadar koli vrnete.
      </p>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="secondary" onClick={() => setConfirming(false)} disabled={pending}>
          Prekliči
        </Button>
        <Button autoFocus disabled={pending} onClick={onConfirm}>
          Da, v arhiv
        </Button>
      </div>
    </div>
  );
}
