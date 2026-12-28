import { notFound } from "next/navigation";
import ActionLoadingPreview from "@/components/ActionLoadingPreview";

export default function ActionLoadingPreviewPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <main className="flex min-h-dvh items-center justify-center bg-slate-50 p-6 dark:bg-gray-950">
    <ActionLoadingPreview defaultOpen />
  </main>;
}
