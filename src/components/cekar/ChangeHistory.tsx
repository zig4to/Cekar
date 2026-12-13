import Link from "next/link";
import { IconArrowLeft } from "@/components/ui/icons";
import { describeChange, type HistoryNames } from "@/lib/cekar/history";
import { shortDateLabel, timeLabel, visitDayLabel } from "@/lib/cekar/text";
import type { CekarChange } from "@/lib/types/database.types";

// Nastavitve → Zgodovina sprememb: vse spremembe gospodinjstva po tednih
// (zložljivo, odprt je samo zadnji teden), znotraj tedna po dnevih; ob vsaki
// ura, kdo jo je naredil in kaj.
export default function ChangeHistory({
  weeks,
  names,
  people,
  truncated,
}: {
  weeks: { week: string; changes: CekarChange[] }[];
  names: HistoryNames;
  people: Map<string, string>;
  truncated: boolean;
}) {
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Link
          href="/nastavitve"
          aria-label="Nazaj"
          className="rounded p-1.5 text-gray-500 hover:bg-gray-100 hover:text-gray-800 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-100"
        >
          <IconArrowLeft />
        </Link>
        <h1 className="text-xl font-semibold">Zgodovina sprememb</h1>
      </div>

      {weeks.length === 0 && (
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Zaenkrat ni sprememb. Od zdaj naprej se tu beleži vsak vnos in sprememba.
        </p>
      )}

      {weeks.map(({ week, changes }, i) => {
        const days: { day: string; changes: CekarChange[] }[] = [];
        for (const c of changes) {
          const day = visitDayLabel(c.at);
          const last = days[days.length - 1];
          if (last?.day === day) last.changes.push(c);
          else days.push({ day, changes: [c] });
        }
        return (
          <details
            key={week}
            open={i === 0}
            className="group rounded-lg border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900"
          >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 font-semibold">
              <span>Teden {weekRange(week)}</span>
              <span className="text-sm font-normal text-gray-500 dark:text-gray-400">
                {changes.length} {changes.length === 1 ? "sprememba" : changes.length === 2 ? "spremembi" : changes.length < 5 ? "spremembe" : "sprememb"}
              </span>
            </summary>
            <div className="border-t border-gray-100 dark:border-gray-800">
              {days.map(({ day, changes: dayChanges }) => (
                <div key={day}>
                  <p className="bg-gray-50/70 px-4 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:bg-gray-950/40 dark:text-gray-400">
                    {day}
                  </p>
                  <ul className="divide-y divide-gray-100 dark:divide-gray-800">
                    {dayChanges.map((c) => {
                      const line = describeChange(c, names);
                      if (!line) return null;
                      const who = c.user_id ? people.get(c.user_id) ?? "Neznan član" : "Sistem";
                      return (
                        <li key={c.id} className="flex gap-3 px-4 py-2 text-sm">
                          <span className="w-11 flex-shrink-0 tabular-nums text-gray-400 dark:text-gray-500">
                            {timeLabel(c.at)}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="break-words">{line.title}</span>
                            <span className="block text-xs text-gray-500 dark:text-gray-400">
                              <span className="font-medium text-emerald-700 dark:text-emerald-400">{who}</span>
                              {line.detail && ` · ${line.detail}`}
                            </span>
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          </details>
        );
      })}

      {truncated && (
        <p className="text-center text-xs text-gray-500 dark:text-gray-400">
          Prikazane so samo zadnje spremembe.
        </p>
      )}
    </div>
  );
}

// "2026-12-07" → "7. 12. – 13. 12."
function weekRange(monday: string) {
  const start = new Date(`${monday}T12:00:00Z`);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 6);
  return `${shortDateLabel(start.toISOString())} – ${shortDateLabel(end.toISOString())}`;
}
