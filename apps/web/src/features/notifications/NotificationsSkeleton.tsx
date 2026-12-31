import { Skeleton, SkeletonScreen } from '../../components/ui/skeleton';

/** The list's own shape: a title, two lines of text and a time, four times. */
export function NotificationsSkeleton() {
  return (
    <SkeletonScreen label="Loading your notifications…" testId="notifications-skeleton" className="flex flex-col gap-3">
      {[0, 1, 2, 3].map((row) => (
        <div key={row} className="surface-solid rounded-card p-[18px]">
          <Skeleton className="h-4 w-1/2" />
          <Skeleton className="mt-2.5 h-3 w-full" delay={1} />
          <Skeleton className="mt-2 h-3 w-3/4" delay={2} />
          <Skeleton className="mt-3 h-2.5 w-1/4" delay={3} />
        </div>
      ))}
    </SkeletonScreen>
  );
}
