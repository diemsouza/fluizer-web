// Item do conteudo da atividade (Doc.contentData). Nao confundir com DocItem,
// que e cada pedaco de material enviado antes da extracao.
export type ContentItem = {
  id: string;
  order: number;
  term: string;
  meaning: string;
  termVariants: string[];
  meaningVariants: string[];
  hint: string | null;
  // Trecho de origem real: material enviado ou linha antiga do backfill.
  // Null em conteudo gerado, onde nao existe original.
  raw: string | null;
  // Ausente conta como ativo. Item inativo sai da rotacao, mas segue no Doc
  // para preservar o historico de revisao e de respostas.
  isActive?: boolean;
};

export type GeneratedContentItem = Pick<
  ContentItem,
  "term" | "meaning" | "termVariants" | "meaningVariants" | "hint"
> & { raw?: string | null };
