import { useQuery } from '@tanstack/react-query';
import { orgsService } from '@/services/orgs.service';

/** "Post as" picker. Appears only for people who own or administer an organization. */
export default function PostAs({ value, onChange }: { value: string; onChange: (handle: string) => void }) {
  const { data } = useQuery({ queryKey: ['my-orgs'], queryFn: orgsService.mine, staleTime: 5 * 60_000, retry: false });
  const orgs = (data ?? []).filter((o) => o.role === 'owner' || o.role === 'admin');
  if (orgs.length === 0) return null;
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label="Post as"
      className="text-xs rounded-full border border-gray-300 dark:border-gray-700 bg-transparent text-gray-700 dark:text-gray-300 px-2 py-1 max-w-[9rem]">
      <option value="">As me</option>
      {orgs.map((o) => <option key={o.id} value={o.handle}>As {o.name}</option>)}
    </select>
  );
}
