// A queue of scanned recipes: framed photos wait, are read two at a time, then wait to be checked.
export type Read = { title: string; serves: number; mins: number; tags: string[]; ings: string[]; steps: string[]; source: string; book?: string; page?: number }
export type Item = { id: string; state: 'framing' | 'waiting' | 'reading' | 'ready' | 'failed'; pages: string[]; file?: File; book: string; recipe?: Read; err?: string }
const AT_ONCE = 2, LOST = 'The app closed before this was read. Add the photo again.'
export const MAX_PAGES = 4

export class Batch {
  items: Item[] = []
  book = ''
  read: (pages: string[]) => Promise<Read>; changed: () => void; newId: () => string
  constructor(read: Batch['read'], changed: () => void, newId: () => string, kept?: string | null) {
    this.read = read; this.changed = changed; this.newId = newId
    try {
      const k = JSON.parse(kept ?? 'null') as { book: string; items: Item[] } | null
      if (k) { this.book = k.book; this.items = k.items.map(i => ({ ...i, pages: [], ...(i.recipe ? {} : { state: 'failed' as const, err: i.err ?? LOST }) })) }
    } catch { /* start empty */ }
  }
  /** What to keep on the phone. Photos are only held while the app is open. */
  keep() { return JSON.stringify({ book: this.book, items: this.items.map(({ pages: _p, file: _f, ...i }) => i) }) }
  put(items: Item[]) { this.items = items; this.changed() }
  edit(id: string, c: Partial<Item>) { this.put(this.items.map(i => i.id === id ? { ...i, ...c } : i)) }
  setBook(book: string) { this.book = book; this.changed() }
  /** The recipe a further page would join, if there is one. */
  open() { const i = this.items.find(x => x.state === 'framing'); return i && i.pages.length < MAX_PAGES ? i : undefined }
  addPage(photo: string, file: File | undefined, joins: boolean) {
    const last = this.open()
    if (joins && last) return this.edit(last.id, { pages: [...last.pages, photo] })
    this.release()
    this.put([...this.items, { id: this.newId(), state: 'framing', pages: [photo], file, book: this.book.trim() }])
  }
  /** No more pages for the current recipe, so it can be read. */
  release() { this.put(this.items.map(i => i.state === 'framing' ? { ...i, state: 'waiting' } : i)); this.pump() }
  retry(id: string) { this.edit(id, { state: 'waiting', err: undefined }); this.pump() }
  remove(id: string) { this.put(this.items.filter(i => i.id !== id)); this.pump() }
  pump() {
    while (this.items.filter(i => i.state === 'reading').length < AT_ONCE) {
      const next = this.items.find(i => i.state === 'waiting')
      if (!next) return
      this.edit(next.id, { state: 'reading' }); void this.run(next)
    }
  }
  async run({ id, pages, book }: Item) {
    try {
      const r = await this.read(pages)
      this.edit(id, { state: 'ready', recipe: book ? { ...r, book, source: '' } : r })
    } catch (e) {
      const err = (e as Error).message
      this.edit(id, { state: 'failed', err })
      if (/today/i.test(err)) this.put(this.items.map(i => i.state === 'waiting' ? { ...i, state: 'failed', err } : i)) // the rest would fail too
    }
    this.pump()
  }
}
