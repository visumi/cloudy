import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiRequest } from "../../lib/api";
import type { CloudyItem } from "../../types/api";
import { CategorizeDialog } from "./CategorizeDialog";

vi.mock("../../lib/api", () => ({ apiRequest: vi.fn(), ApiError: class extends Error { code = ""; } }));
const request = vi.mocked(apiRequest);

afterEach(cleanup);
beforeEach(() => request.mockReset());

const item = (id: string, name: string) => ({ id, name, url: null, imageUrl: null, faviconUrl: null, observation: null, category: null, createdAt: "", updatedAt: "" }) as CloudyItem;
const items = [item("1", "Kebab"), item("2", "Fontes"), item("3", "Tipografia")];
const categories = [{ id: "food", name: "Comida", color: "#38BDF8", itemCount: 0, recentItems: [] }];
const suggestions = [
  { itemId: "1", categoryId: "food", categoryName: "Comida" },
  { itemId: "2", categoryId: null, categoryName: "Design" },
  { itemId: "3", categoryId: null, categoryName: "Design" }
];
const calls = (path: string) => request.mock.calls.filter(([value]) => value === path).map(([, init]) => init?.body ? JSON.parse(String(init.body)) : null);
const renderDialog = (onMoved = vi.fn()) => render(<CategorizeDialog open items={items} categories={categories} onClose={vi.fn()} onMoved={onMoved} />);

describe("CategorizeDialog", () => {
  it("move só os marcados e não cria categoria nova sem itens", async () => {
    request.mockImplementation((path) => Promise.resolve(path === "/items/categorize" ? { suggestions } : {}));
    const onMoved = vi.fn();
    renderDialog(onMoved);

    fireEvent.click(await screen.findByRole("checkbox", { name: "Fontes" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Tipografia" }));
    fireEvent.click(screen.getByRole("button", { name: "Mover 1 item" }));

    await waitFor(() => expect(onMoved).toHaveBeenCalledWith(1));
    expect(calls("/categories")).toEqual([]);
    expect(calls("/items/bulk-actions")).toEqual([{ action: "move", itemIds: ["1"], sourceCategoryId: "__integrations__", categoryId: "food" }]);
  });

  it("numa falha mantém os restantes e não recria a categoria", async () => {
    let fail = true;
    request.mockImplementation((path, init) => {
      if (path === "/items/categorize") return Promise.resolve({ suggestions });
      if (path === "/categories") return Promise.resolve({ id: "design" });
      if (fail && String(init?.body).includes('"design"')) { fail = false; return Promise.reject(new Error("falhou")); }
      return Promise.resolve({});
    });
    const onMoved = vi.fn();
    renderDialog(onMoved);

    fireEvent.click(await screen.findByRole("button", { name: "Mover 3 itens" }));
    await screen.findByRole("alert");
    // O que já foi movido continua na lista, travado.
    expect((screen.getByRole("checkbox", { name: "Kebab" }) as HTMLInputElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Mover 2 itens" }));

    await waitFor(() => expect(onMoved).toHaveBeenLastCalledWith(2));
    expect(screen.getByRole("button", { name: "Tudo movido" })).toBeTruthy();
    expect(screen.getAllByRole("checkbox")).toHaveLength(3);
    expect(calls("/categories")).toEqual([{ name: "Design", color: "#A78BFA" }]);
  });

  it("deixa as categorias novas por último", async () => {
    request.mockResolvedValue({ suggestions: [...suggestions].reverse() });
    renderDialog();

    await screen.findByRole("checkbox", { name: "Kebab" });

    expect(screen.getAllByRole("group").map((group) => group.getAttribute("aria-label"))).toEqual(["Comida", "Design"]);
  });

  it("oferece nova tentativa quando a análise falha", async () => {
    request.mockRejectedValueOnce(new Error("503")).mockResolvedValue({ suggestions: [] });
    renderDialog();

    fireEvent.click(await screen.findByRole("button", { name: "Tentar novamente" }));

    expect(await screen.findByText("Não encontramos sugestões para estes itens.")).toBeTruthy();
  });
});
