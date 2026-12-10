import { expect, it } from "vitest";
import { emailNavigation, emailQueryKey } from "./email-navigation";

const tickets = [{ id: "newest" }, { id: "middle" }, { id: "oldest" }];
it("navigates in the visible filtered order", () => {
  expect(emailNavigation({ tickets, selectedId: "middle", page: 1, total: 3 })).toEqual({ previous: { id: "newest" }, next: { id: "oldest" }, position: 2 });
});
it("disables navigation beyond the first and last email", () => {
  expect(emailNavigation({ tickets, selectedId: "newest", page: 1, total: 3 }).previous).toBeNull();
  expect(emailNavigation({ tickets, selectedId: "oldest", page: 1, total: 3 }).next).toBeNull();
});
it("crosses a page boundary without skipping an email", () => {
  expect(emailNavigation({ tickets, selectedId: "oldest", page: 1, total: 7, pageSize: 3 }).next).toEqual({ page: 2, edge: "first" });
  expect(emailNavigation({ tickets, selectedId: "newest", page: 2, total: 7, pageSize: 3 })).toEqual({ previous: { page: 1, edge: "last" }, next: { id: "middle" }, position: 4 });
});
it("handles a partial last page and emails removed by status changes", () => {
  expect(emailNavigation({ tickets: [{ id: "last" }], selectedId: "last", page: 3, total: 7, pageSize: 3 }).next).toBeNull();
  expect(emailNavigation({ tickets, selectedId: "removed", page: 1, total: 3 })).toEqual({ previous: null, next: null, position: null });
});
it("does not reuse navigation after a folder, client, search or page change", () => {
  const query = { view: "GENERAL", clientId: null, search: "boleto", page: 1 };
  for (const change of [{ view: "SPAM" }, { clientId: "other" }, { search: "nota" }, { page: 2 },{box:"ACCOUNTS_PAYABLE"}]) {
    expect(emailQueryKey({ ...query, ...change })).not.toBe(emailQueryKey(query));
  }
  expect(emailQueryKey({ ...query, search: " boleto " })).toBe(emailQueryKey(query));
});
