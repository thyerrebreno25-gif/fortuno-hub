/** Serial writes keep newer clicks visible while earlier requests are being saved. */
export class OptimisticMutationQueue<T> {
  private base: T;
  private drafts: Array<{apply: (value: T) => T}> = [];
  private tail: Promise<unknown> = Promise.resolve();
  constructor(initial: T, private publish: (value: T) => void) { this.base = initial; }
  get pending() { return this.drafts.length; }
  rebase(value: T) { if (!this.pending) this.base = value; }
  private render() { this.publish(this.drafts.reduce((value, draft) => draft.apply(value), this.base)); }
  enqueue(apply: (value: T) => T, save: () => Promise<T>): Promise<T> {
    const draft = {apply};
    this.drafts.push(draft);
    this.render();
    const request = this.tail.then(async () => {
      try { this.base = await save(); return this.base; }
      finally { this.drafts = this.drafts.filter(item => item !== draft); this.render(); }
    });
    this.tail = request.catch(() => undefined);
    return request;
  }
}
