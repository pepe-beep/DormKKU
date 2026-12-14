// Registry ของ 6 Tier-1 adapters
import type { DormSourceAdapter, SourceName } from "./types.js";
import { aroundkkuAdapter } from "./aroundkku.js";
import { hongpakAdapter } from "./hongpak.js";
import { renthubAdapter } from "./renthub.js";
import { dormkkuOfficialAdapter } from "./dormkku_official.js";
import { rentkrubAdapter } from "./rentkrub.js";
import { nayooAdapter } from "./nayoo.js";
import { propertyhubAdapter } from "./propertyhub.js";

export const ADAPTERS: Record<SourceName, DormSourceAdapter> = {
  aroundkku: aroundkkuAdapter,
  hongpak: hongpakAdapter,
  renthub: renthubAdapter,
  dormkku_official: dormkkuOfficialAdapter,
  rentkrub: rentkrubAdapter,
  nayoo: nayooAdapter,
  propertyhub: propertyhubAdapter,
};

export const ALL_SOURCE_NAMES: SourceName[] = [
  "aroundkku", "hongpak", "renthub", "dormkku_official", "rentkrub", "nayoo", "propertyhub",
];

export function getAdapter(name: SourceName): DormSourceAdapter {
  return ADAPTERS[name];
}
