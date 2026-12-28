import { memo } from 'react';

export const Skeleton = ({ className = '' }: { className?: string }) => (
  <span
    aria-hidden
    className={`block rounded-lg bg-white/[0.08] motion-safe:animate-pulse ${className}`}
  />
);

const PageSkeleton = memo(({ className = '' }: { className?: string }) => (
  <div
    role="status"
    aria-busy="true"
    aria-label="Loading"
    className={`flex w-full flex-col gap-4 pt-4 ${className}`}
  >
    <Skeleton className="h-7 w-40" />
    <Skeleton className="h-4 w-56 max-w-full" />
    <Skeleton className="h-36 w-full rounded-2xl" />
    <div className="grid grid-cols-2 gap-2">
      <Skeleton className="h-16 rounded-xl" />
      <Skeleton className="h-16 rounded-xl" />
    </div>
    <div className="flex flex-col gap-2">
      {[0, 1, 2, 3].map((row) => (
        <div key={row} className="flex items-center gap-3 py-2">
          <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
          <div className="flex flex-1 flex-col gap-2">
            <Skeleton className="h-3.5 w-2/3" />
            <Skeleton className="h-3 w-1/3" />
          </div>
          <Skeleton className="h-4 w-16" />
        </div>
      ))}
    </div>
  </div>
));

PageSkeleton.displayName = 'PageSkeleton';

export default PageSkeleton;
