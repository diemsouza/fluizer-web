import type { GeneratedContentItem } from "./content-item";

export type ListItemInput = GeneratedContentItem & { raw: string };

export type DiscardedListLine = { raw: string; reason: string };

export type ListReview = {
  items: ListItemInput[];
  discarded: DiscardedListLine[];
  canCreate: boolean;
};
