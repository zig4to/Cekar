// Ime seznama; obdobje tedenskega seznama v oklepaju ("December · 1. teden
// (7.–13. 12.)") je izpisano manjše, sivo in desno (brez oklepajev). Na telefonu
// je "1. teden" v vrstici pod mesecem.
export default function ListName({ name }: { name: string }) {
  const m = name.match(/^(.*?)\s*\(([^()]*)\)$/);
  if (!m) return <>{name}</>;
  const week = m[1].match(/^(.*?)\s*·\s*(\d+\. teden)$/);
  return (
    <span className="flex w-full items-baseline gap-3">
      <span className="min-w-0 sm:truncate">
        {week ? (
          <>
            {week[1]}
            <span className="max-sm:hidden"> · </span>
            <span className="max-sm:block">{week[2]}</span>
          </>
        ) : (
          m[1]
        )}
      </span>
      <span className="ml-auto mr-6 flex-shrink-0 whitespace-nowrap text-[0.75em] font-normal text-gray-500 dark:text-gray-400">
        {m[2]}
      </span>
    </span>
  );
}
