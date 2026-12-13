// Ime seznama; obdobje tedenskega seznama v oklepaju ("December · 1. teden
// (7.–13. 12.)") je izpisano manjše, sivo in desno (brez oklepajev). Na telefonu
// je "December · 1. teden" v eni vrstici, obdobje pa pod njim.
export default function ListName({ name }: { name: string }) {
  const m = name.match(/^(.*?)\s*\(([^()]*)\)$/);
  if (!m) return <>{name}</>;
  return (
    <span className="flex w-full gap-x-3 max-sm:flex-col sm:items-baseline">
      <span className="min-w-0 max-sm:whitespace-nowrap sm:truncate">{m[1]}</span>
      <span className="flex-shrink-0 whitespace-nowrap text-[0.75em] font-normal text-gray-500 sm:ml-auto sm:mr-6 dark:text-gray-400">
        Datum: {m[2].replace(/\s*[–-]\s*/, " – ")}
      </span>
    </span>
  );
}
