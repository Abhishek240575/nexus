import { useQuery } from '@tanstack/react-query';
import { reputationService, type Level } from '@/services/reputation.service';

const ORDER: [keyof ReturnType<() => { trust: Level; helpful: Level; creator: Level }>, string][] = [['trust', 'Trust'], ['helpful', 'Helpful'], ['creator', 'Creator']];

/** Shows only the levels people have earned (Established or Top), never numbers. */
export default function ReputationChips({ handle }: { handle: string }) {
  const { data } = useQuery({ queryKey: ['reputation', handle], queryFn: () => reputationService.of(handle), staleTime: 5 * 60_000 });
  if (!data) return null;
  const chips = ORDER.filter(([k]) => data[k] === 'Established' || data[k] === 'Top');
  if (chips.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2 mt-2" aria-label="Reputation">
      {chips.map(([k, label]) => (
        <span key={k} className="text-xs font-medium px-2.5 py-1 rounded-full bg-sky-50 text-sky-700 dark:bg-sky-900/20 dark:text-sky-300">
          {data[k]} {label.toLowerCase()}
        </span>
      ))}
    </div>
  );
}
