import { useEffect, useState } from 'react';
import { api } from '../lib/api';

/** The photo needs a signed-in request, so it is fetched rather than linked. */
export function ExtraPhoto({ path, title, className }: { path: string; title: string; className: string }) {
  const [src, setSrc] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let current = true;
    setFailed(false);
    api<{ photo: string }>(path).then(
      (res) => { if (current) setSrc(res.photo); },
      () => { if (current) setFailed(true); },
    );
    return () => { current = false; };
  }, [path]);
  if (failed) return <p className="text-sm text-ink2">This photo isn’t loading. Refresh the page to try again.</p>;
  return (
    <div className={`overflow-hidden rounded-[16px] bg-track ${className}`}>
      {src && <img src={src} alt={`Photo from the garage: ${title}`} className="pop size-full object-cover" />}
    </div>
  );
}
