import Link from "next/link";
import { IconBook, IconChevronRight } from "@/components/ui/icons";
import ListName from "@/components/cekar/ListName";
import { HOME_HEADING } from "@/lib/cekar/home";

// Zadnji opravljeni nakupi pod kartico Aktualno: nizke kartice samo z imenom,
// klik odpre arhiv (/arhiv#nakup-<id>, kartica označena). Uporabljata ListsHome in HomePreview (static =
// brez povezav, enaka višina), da stran ob nalaganju ne skoči.
export default function RecentArchived({
  lists,
  static: isStatic = false,
}: {
  lists: { id: string; name: string }[];
  static?: boolean;
}) {
  const row =
    "flex items-center gap-2 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-700 dark:border-gray-800 dark:bg-gray-900/60 dark:text-gray-300";
  if (!lists.length) return null;
  const heading = (
    <li key="naslov" className={HOME_HEADING}>
      Pretekli nakupi
    </li>
  );
  return [heading, ...lists.map((l) => {
    const content = (
      <>
        <IconBook className="h-4 w-4 flex-shrink-0 text-gray-400" />
        <span className="min-w-0 flex-1 truncate"><ListName name={l.name} /></span>
        <IconChevronRight className="h-4 w-4 flex-shrink-0 text-gray-400" />
      </>
    );
    return (
      <li key={l.id}>
        {isStatic ? (
          <div className={row}>{content}</div>
        ) : (
          <Link
            href={`/arhiv#nakup-${l.id}`}
            className={`${row} hover:border-emerald-400 dark:hover:border-emerald-700`}
          >
            {content}
          </Link>
        )}
      </li>
    );
  })];
}

// Povezava na arhiv pod preteklimi nakupi (static = brez povezave, HomePreview).
export function ArchiveLink({ static: isStatic = false }: { static?: boolean }) {
  const cls =
    "flex items-center justify-center gap-2 rounded-lg py-3 text-sm font-medium text-gray-500 dark:text-gray-400";
  const content = (
    <>
      <IconBook className="h-4 w-4" /> Arhiv nakupov
    </>
  );
  return (
    <li>
      {isStatic ? (
        <div className={cls}>{content}</div>
      ) : (
        <Link
          href="/arhiv"
          className={`${cls} hover:bg-gray-100 hover:text-gray-800 dark:hover:bg-gray-800 dark:hover:text-gray-200`}
        >
          {content}
        </Link>
      )}
    </li>
  );
}

// Črta pod kartico Aktualno — vedno, tudi brez kartic pod njo.
export function HomeDivider() {
  return (
    <li aria-hidden className="py-1">
      <hr className="border-gray-300 dark:border-gray-700" />
    </li>
  );
}
