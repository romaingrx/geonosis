import type { ComponentType } from "react";

/**
 * Shape accepted by every place in the app that renders an icon.
 * Matches Lucide's `LucideIcon` type as well as any plain React icon
 * component that takes an optional `className` prop. Pair it with the
 * `no-restricted-imports` rule in the web app's oxlint config so feature
 * code always pulls icons through `@geonosis/ui/icons` rather than
 * `lucide-react` directly — this keeps the icon vocabulary owned by
 * the design system.
 */
export type IconLike = ComponentType<{ className?: string }>;
