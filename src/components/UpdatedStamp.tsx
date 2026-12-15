import React from 'react';
import { formatUpdated } from '../services/time';

export { formatUpdated };

// "Updated Dec 2, 9:41 a.m." in Toronto time. `at` is when the data was last loaded or, where the source
// says, when it was issued. Renders nothing until there is a time.
export const UpdatedStamp: React.FC<{ at: Date | string | null | undefined; label?: string; className?: string }> = ({
  at,
  label = 'Updated',
  className = '',
}) => {
  if (!at) return null;
  const text = formatUpdated(at);
  if (!text) return null;
  const iso = (typeof at === 'string' ? new Date(at) : at).toISOString();
  return (
    <p className={`text-[11px] text-slate-400 font-mono ${className}`}>
      {label} <time dateTime={iso}>{text}</time>
    </p>
  );
};
