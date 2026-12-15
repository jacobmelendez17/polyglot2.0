import { Skeleton } from "@/components/ui/skeleton";

/** Mirrors the lesson's study screen — a title, a few paragraphs, the chart — so nothing shifts when the lesson arrives. */
export default function ConjugationSessionLoading() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-6 sm:px-6">
      <Skeleton className="size-9 rounded-md" />
      <div className="flex flex-col gap-3">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-9 w-80 max-w-full" />
      </div>
      <Skeleton className="h-24 rounded-xl" />
      <Skeleton className="h-48 rounded-xl" />
      <Skeleton className="h-32 rounded-xl" />
    </div>
  );
}
