import { ContentSkeleton } from "@/components/shared/skeletons";

/** Next shows this inside the app frame immediately on navigation, so the sidebar and top bar never blink. */
export default function Loading() {
  return <ContentSkeleton />;
}
