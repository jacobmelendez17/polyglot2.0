import { Skeleton } from "@/components/ui/skeleton";

/** Mirrors the setup page's real shape (header, overview pair, mode pills, verb rows, preview) so nothing shifts when data arrives. */
export default function ConjugationSetupLoading() {
  return (
    <>
      <div className="px-4 pt-6 pb-6 sm:px-7 sm:pt-8">
        <div className="mx-auto max-w-[1240px]">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="mt-3 h-10 w-72 max-w-full" />
          <Skeleton className="mt-3 h-4 w-full max-w-xl" />
        </div>
      </div>
      <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-6 px-3 py-6 sm:px-7">
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
          <Skeleton className="h-36 rounded-xl" />
          <Skeleton className="h-52 rounded-xl" />
        </div>
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap gap-2">
              {[0, 1, 2, 3, 4].map((pill) => (
                <Skeleton key={pill} className="h-9 w-28 rounded-lg" />
              ))}
            </div>
            {[0, 1, 2, 3].map((row) => (
              <Skeleton key={row} className="h-20 rounded-xl" />
            ))}
          </div>
          <Skeleton className="h-52 rounded-xl" />
        </div>
      </div>
    </>
  );
}
