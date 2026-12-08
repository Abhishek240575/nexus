import { useParams, Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import Feed from '@/components/feed/Feed';

export default function Hashtag() {
  const { tag = '' } = useParams();
  return (
    <div>
      <div className="sticky top-0 z-10 flex items-center gap-3 px-4 py-3 bg-white/90 dark:bg-black/90 backdrop-blur-sm border-b border-gray-100 dark:border-gray-800">
        <Link to="/explore" aria-label="Back to Explore" className="text-gray-500 hover:text-gray-900 dark:hover:text-white"><ArrowLeft size={18} /></Link>
        <h1 className="font-bold text-gray-900 dark:text-white">#{tag}</h1>
      </div>
      <Feed key={tag} type="hashtag" hashtag={tag} />
    </div>
  );
}
