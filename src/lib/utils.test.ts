import { describe, expect, it } from "vitest";
import { sanitizeText } from "./utils";

describe("sanitizeText", () => {
  it("converte negrito de markdown para o do WhatsApp", () => {
    expect(
      sanitizeText('Sim, **"He has a strong attack"** está correto. A forma com **strong** é natural.'),
    ).toBe('Sim, *"He has a strong attack"* está correto. A forma com *strong* é natural.');
  });

  it("remove token de outro alfabeto vazado no fim", () => {
    expect(sanitizeText("Fica natural dizer aumento de poder.서울")).toBe(
      "Fica natural dizer aumento de poder.",
    );
    expect(sanitizeText("Fica natural dizer aumento 서울 de poder 東京.")).toBe(
      "Fica natural dizer aumento de poder.",
    );
  });

  it("mantém travessão, aspas simples e contrações como antes", () => {
    expect(sanitizeText("Use 'get ready' — it's common.")).toBe(
      'Use "get ready" , it\'s common.',
    );
    expect(sanitizeText("Mantém *strong* e _strong_.")).toBe("Mantém *strong* e _strong_.");
  });
});
