import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { usePagination } from "@/hooks/use-pagination";
import { ListPagination } from "./ListPagination";

const numbers = (length: number) => Array.from({ length }, (_, i) => i + 1);

function List({ name, total, param, resetKey }: { name: string; total?: number; param?: string; resetKey?: string }) {
  const pagination = usePagination({ total, pageSize: 10, param, resetKey });
  return (
    <div ref={pagination.listRef}>
      <output data-testid={name}>{pagination.page}: {pagination.slice(numbers(total ?? 0)).join(",")}</output>
      <ListPagination pagination={pagination} label={name} />
    </div>
  );
}
const Url = () => <output data-testid="url">{useLocation().search}</output>;
const at = (url: string, ui: React.ReactNode) => <MemoryRouter initialEntries={[url]}>{ui}<Url /></MemoryRouter>;

const text = (id: string) => screen.getByTestId(id).textContent;
const button = (name: string) => screen.getByRole("button", { name });
const slots = () => screen.getAllByRole("listitem").slice(1, -1).map((li) => li.textContent!.replace("More pages", "…")).join(" ");

it("recorre las páginas, indica el rango y sube al inicio de la lista", () => {
  const scroll = vi.fn();
  Element.prototype.scrollIntoView = scroll;
  render(at("/", <List name="pagos" total={25} param="page" />));
  expect(screen.getByRole("navigation", { name: "Paginación de pagos" })).toBeInTheDocument();
  expect(screen.getByText("Mostrando 1–10 de 25 pagos")).toBeInTheDocument();
  expect(button("Página anterior")).toHaveAttribute("aria-disabled", "true");
  fireEvent.click(button("Página anterior"));
  expect(scroll).not.toHaveBeenCalled();

  fireEvent.click(button("Página siguiente"));
  expect(text("url")).toBe("?page=2");
  expect(button("Página 2")).toHaveAttribute("aria-current", "page");
  expect(scroll).toHaveBeenCalledOnce();

  fireEvent.click(button("Página 3"));
  expect(text("pagos")).toBe("3: 21,22,23,24,25");
  expect(screen.getByText("Mostrando 21–25 de 25 pagos")).toBeInTheDocument();
  expect(button("Página siguiente")).toHaveAttribute("aria-disabled", "true");

  fireEvent.click(button("Página 1"));
  expect(text("url")).toBe("");
});

it.each([0, 1, 10])("no muestra controles con %i elementos", (total) => {
  render(at("/", <List name="pagos" total={total} />));
  expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
});

it.each([
  [70, 4, "1 2 3 4 5 6 7"],
  [200, 1, "1 2 3 4 5 … 20"],
  [200, 4, "1 2 3 4 5 … 20"],
  [200, 5, "1 … 4 5 6 … 20"],
  [200, 17, "1 … 16 17 18 19 20"],
])("con %i elementos en la página %i muestra %s", (total, page, expected) => {
  render(at(`/?page=${page}`, <List name="pagos" total={total} param="page" />));
  expect(slots()).toBe(expected);
});

it.each(["abc", "-2", "0", "1.5", "", "99999999999999999999"])("?page=%s abre la primera página", (value) => {
  render(at(`/?page=${value}`, <List name="pagos" total={25} param="page" />));
  expect(text("pagos")).toBe("1: 1,2,3,4,5,6,7,8,9,10");
});

it("conserva la página de la URL mientras carga y la ajusta si ya no existe", () => {
  const { rerender } = render(at("/?page=3", <List name="pagos" param="page" />));
  expect(text("pagos")).toBe("3: ");
  rerender(at("/", <List name="pagos" total={25} param="page" />));
  expect(text("pagos")).toMatch(/^3:/);
  rerender(at("/", <List name="pagos" total={20} param="page" />));
  expect(text("pagos")).toMatch(/^2:/);
});

it("varias listas conviven en la URL y pueden reiniciarse a la vez", () => {
  const lists = (key: string) => (
    <><List name="pagos" total={50} param="pagos" resetKey={key} /><List name="cobros" total={50} param="cobros" resetKey={key} /></>
  );
  const { rerender } = render(at("/?tab=x&pagos=2&cobros=3", lists("a")));
  expect([text("pagos"), text("cobros")].map((t) => t![0])).toEqual(["2", "3"]);
  rerender(at("/", lists("b")));
  expect([text("pagos"), text("cobros")].map((t) => t![0])).toEqual(["1", "1"]);
  expect(text("url")).toBe("?tab=x");
});

it("sin parámetro guarda la página fuera de la URL", () => {
  const { rerender } = render(at("/", <List name="pagos" total={25} resetKey="a" />));
  fireEvent.click(button("Página 2"));
  expect(text("pagos")).toMatch(/^2:/);
  expect(text("url")).toBe("");
  rerender(at("/", <List name="pagos" total={25} resetKey="b" />));
  expect(text("pagos")).toMatch(/^1:/);
});
