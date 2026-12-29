import type { IconLike } from "@geonosis/ui/icons";

export function IconBullet({ icon: Icon }: { icon: IconLike }) {
	return <Icon className="size-4 text-muted-foreground" />;
}
