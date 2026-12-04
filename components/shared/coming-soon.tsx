import type { LucideIcon } from "lucide-react";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";

interface ComingSoonProps {
  title: string;
  description: string;
  phase: 3 | 4;
  icon: LucideIcon;
  cta: { label: string; href: string };
}

/** Route stub used until the screen's phase is installed. Replace the page file when you add that phase. */
export function ComingSoon({ title, description, phase, icon, cta }: ComingSoonProps) {
  return (
    <>
      <PageHeader title={title} description={description} />
      <EmptyState
        icon={icon}
        title={`This screen arrives in Phase ${phase}`}
        description={`The route, navigation and access rules already work. The full ${title.toLowerCase()} screen is added in Phase ${phase}.`}
        action={cta}
      />
    </>
  );
}
