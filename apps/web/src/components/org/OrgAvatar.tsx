export default function OrgAvatar({ name, url, size = 48 }: { name: string; url?: string | null; size?: number }) {
  if (url) return <img src={url} alt="" width={size} height={size} className="rounded-xl object-cover shrink-0" style={{ width: size, height: size }} />;
  return (
    <span aria-hidden="true" className="rounded-xl bg-brand/15 text-brand font-bold flex items-center justify-center shrink-0" style={{ width: size, height: size, fontSize: size * 0.42 }}>
      {name.trim().charAt(0).toUpperCase() || '?'}
    </span>
  );
}
