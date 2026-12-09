import { z } from "zod";
import { LIST_MAX_ITEMS, LIST_TEXT_MAX_CHARS } from "@/src/lib/constants";

const ListTextSchema = z.string().max(LIST_TEXT_MAX_CHARS);

export const ListValidateSchema = z.object({ text: ListTextSchema });

export const ListItemSchema = z.object({
  term: z.string().trim().min(1).max(120),
  meaning: z.string().trim().min(1).max(160),
  termVariants: z.array(z.string().max(120)).max(10),
  meaningVariants: z.array(z.string().max(160)).max(10),
  hint: z.string().max(200).nullable(),
  raw: z.string().max(LIST_TEXT_MAX_CHARS),
});

export const ListItemsSchema = z.array(ListItemSchema).min(1).max(LIST_MAX_ITEMS);
