import { afterEach, describe, expect, it, vi } from "vitest";
import type { Client } from "@libsql/client/web";
import { suggestCategories } from "./categorize";

afterEach(() => vi.restoreAllMocks());

const item = (id: number) => ({ id: `item-${id}`, name: `Item ${id}`, url: "https://instagram.com/p/a", image_url: null, favicon_url: null, observation: null, system_category: "integrations", created_at: "2026-12-01", updated_at: "2026-12-01", category_id: null, category_name: null, category_color: null });

function database(items: number, categories: Array<{ name: string; count?: number }>) {
  return { execute: vi.fn(async ({ sql, args }: { sql: string; args: unknown[] }) => {
    expect(args).toContain("user-1");
    if (sql.includes("LEFT JOIN categories c")) return { rows: Array.from({ length: items }, (_, index) => item(index + 1)) };
    if (sql.includes("LEFT JOIN items i")) return { rows: categories.map(({ name, count = 0 }) => ({ id: `id-${name}`, name, color: "#38BDF8", item_count: count })) };
    if (sql.includes("COUNT(*)")) return { rows: [{ item_count: 0 }] };
    return { rows: [] };
  }) } as unknown as Client;
}

const model = (content: string) => ({ run: vi.fn(async () => ({ choices: [{ message: { content } }] })) }) as unknown as Ai;
const answer = (...names: Array<string | null>) => model(JSON.stringify(Object.fromEntries(names.map((name, index) => [String(index + 1), name]))));

describe("categorização automática", () => {
  it("reconhece categoria existente e agrupa a nova sem diferenciar caixa e acento", async () => {
    const result = await suggestCategories(database(4, [{ name: "Vídeo" }]), "user-1", answer("VIDEO", "Receitas", "receítas", null));

    expect(result.suggestions).toEqual([
      { itemId: "item-1", categoryId: "id-Vídeo", categoryName: "Vídeo" },
      { itemId: "item-2", categoryId: null, categoryName: "Receitas" },
      { itemId: "item-3", categoryId: null, categoryName: "Receitas" }
    ]);
  });

  it("descarta nome longo, reservado, número inexistente e categoria cheia", async () => {
    const ai = model(JSON.stringify({ 1: "Um nome longo demais", 2: "Vazio", 3: "Integrações", 4: "Cheia", 9: "Extra" }));

    await expect(suggestCategories(database(4, [{ name: "Cheia", count: 500 }]), "user-1", ai)).resolves.toEqual({ suggestions: [] });
  });

  it("não propõe categorias além do limite de 15", async () => {
    const categories = Array.from({ length: 14 }, (_, index) => ({ name: `C${index}` }));

    const result = await suggestCategories(database(2, categories), "user-1", answer("Nova", "Outra"));

    expect(result.suggestions.map((suggestion) => suggestion.categoryName)).toEqual(["Nova"]);
  });

  it("responde ai_unavailable quando o modelo falha e não o chama sem itens", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(suggestCategories(database(1, []), "user-1", model("não é JSON"))).rejects.toMatchObject({ status: 503, message: "ai_unavailable" });

    const ai = answer("X");
    await expect(suggestCategories(database(0, []), "user-1", ai)).resolves.toEqual({ suggestions: [] });
    expect(ai.run).not.toHaveBeenCalled();
  });
});
