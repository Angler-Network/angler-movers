'use client';

import { useState } from 'react';

/** The picture over the letters of an avatar. A picture that fails to load is removed, and the letters stay. */
export function AvatarImage({ src }: { src: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    // biome-ignore lint/performance/noImgElement: a small external picture; the host is the data provider's
    <img
      src={src}
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="absolute inset-0 size-full bg-app-chip object-cover"
    />
  );
}
