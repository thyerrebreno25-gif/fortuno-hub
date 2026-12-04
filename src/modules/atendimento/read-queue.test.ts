import { expect, it, vi } from "vitest";
import { createEmailReadQueue } from "./read-queue";
it("keeps an explicit unread action after a slow read acknowledgement", async () => {
  const enqueue = createEmailReadQueue(); let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const changes: string[] = [];
  const read = enqueue("ticket", async () => { await gate; changes.push("read"); });
  const unread = enqueue("ticket", async () => { changes.push("unread"); });
  await Promise.resolve(); expect(changes).toEqual([]);
  release(); await Promise.all([read, unread]); expect(changes).toEqual(["read", "unread"]);
});
it("does not block independent e-mails behind a pending operation", async () => {
  const enqueue = createEmailReadQueue(); let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const slow = enqueue("a", () => gate); const fast = vi.fn().mockResolvedValue(undefined);
  await enqueue("b", fast); expect(fast).toHaveBeenCalledTimes(1); release(); await slow;
});
it("allows marking unread even when the previous read acknowledgement failed", async () => {
  const enqueue = createEmailReadQueue(); const read = enqueue("ticket", async () => { throw Error("offline"); });
  const unread = enqueue("ticket", async () => "unread");
  await expect(read).rejects.toThrow("offline"); await expect(unread).resolves.toBe("unread");
});
