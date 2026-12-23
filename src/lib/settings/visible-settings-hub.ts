import { SETTINGS_HUB_GROUPS, type SettingsHubGroup } from "@/lib/settings/settings-hub-links";
import { canSeeHubItem } from "@/lib/settings/hub-permissions";

/** Settings hub groups this session may see (permissions, FMCG-only links, platform-only links). */
export function visibleSettingsHubGroups(opts: {
  permissions: string[];
  isPlatformOperator: boolean;
  fmcg: boolean;
  featureFlags?: Partial<Record<string, boolean>>;
  groups?: SettingsHubGroup[];
}): SettingsHubGroup[] {
  const { permissions, isPlatformOperator, fmcg, featureFlags = {}, groups = SETTINGS_HUB_GROUPS } = opts;
  return groups
    .map((g) => ({
      ...g,
      links: g.links.filter((l) => {
        if (l.requiresFmcg && !fmcg) return false;
        if (l.requiresFeatureFlag && featureFlags[l.requiresFeatureFlag] !== true) return false;
        return canSeeHubItem(permissions, l.requiresPermissions, {
          isPlatformOperator,
          requiresPlatformOperator: l.requiresPlatformOperator,
        });
      }),
    }))
    .filter((g) => g.links.length > 0);
}
