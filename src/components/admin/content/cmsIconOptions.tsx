/**
 * The pictures behind the icon names a page list can store (Admin → Pages). An `icon` row field
 * draws each option with its picture, so the admin picks what they see instead of a name.
 */
import {
  Award, Building, Calendar, Camera, Compass, Flame, Handshake, Heart, Lightbulb, Medal,
  Megaphone, Package, Shield, Shirt, Star, Target, Trophy, Users, Zap, type LucideIcon,
} from "lucide-react";

export const CMS_ICON_COMPONENTS: Record<string, LucideIcon> = {
  Award, Building, Calendar, Camera, Compass, Flame, Handshake, Heart, Lightbulb, Medal,
  Megaphone, Package, Shield, Shirt, Star, Target, Trophy, Users, Zap,
};

/** An icon name with its picture, as a select option shows it. */
export function CmsIconOption({ name }: { name: string }) {
  const Icon = CMS_ICON_COMPONENTS[name];
  return (
    <span className="inline-flex items-center gap-2">
      {Icon ? <Icon className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" /> : null}
      {name}
    </span>
  );
}
