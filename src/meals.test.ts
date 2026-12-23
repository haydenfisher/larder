import test from 'node:test'
import assert from 'node:assert/strict'
import { bookOf, books, cooksOf, isDinner, keepUntil, leftover, pickFor, rating, spellBook, suggestWeek, whereIn, withCooks, withRating } from './meals.ts'
import type { Recipe, Stock } from './lib.ts'
const r = (id: string, c: Partial<Recipe> = {}): Recipe => ({ id, title: id, serves: 2, mins: 30, tags: [], ings: [], steps: [], source: '', notes: '', fav: false, art: 0, ...c })
const src = (source: string) => bookOf({ source })
const days = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27']

test('finds the book and page in older sources', () => {
  for (const s of ['Feast, p. 84', 'Feast p84', 'Feast, page 84', 'Feast (p. 84)', 'Feast - pp. 84-85', 'Feast, P.84']) assert.deepEqual(src(s), { book: 'Feast', page: 84 }, s)
  assert.equal(src('Feast').book, 'Feast'); assert.equal(src('Soup 101').book, 'Soup 101'); assert.equal(src('Step up 5').book, 'Step up 5')
  for (const s of ['bbcgoodfood.com', 'https://a.com/x?p=84', 'http://a.com/page/84', 'Cookbook scan', 'Sample recipe', '', 'p. 84']) assert.equal(src(s).book, '', s)
  assert.deepEqual(bookOf({ source: 'Mum', book: '' }), { book: '' }) // once edited, the source is left alone
})
test('groups a book under one spelling, in page order', () => {
  const all = [r('c', { book: 'Feast', page: 90 }), r('b', { source: 'feast, p. 12' }), r('a', { book: 'Feast' }), r('x', { source: 'a.com' })]
  assert.deepEqual(books(all).map(b => [b.name, b.recipes.map(x => x.id)]), [['Feast', ['b', 'c', 'a']]])
  assert.equal(spellBook(all, ' FEAST '), 'Feast'); assert.equal(whereIn(all[1]), 'feast, p. 12')
})
test('keeps every date, including the one from before history', () => {
  const a = withCooks(r('a', { cooked: '2026-11-01' }), [...cooksOf(r('a', { cooked: '2026-11-01' })), '2026-10-01', '2026-11-01'])
  assert.deepEqual([a.cooks, a.cooked], [['2026-10-01', '2026-11-01'], '2026-11-01']); assert.equal(withCooks(a, []).cooked, undefined)
})
test('averages ratings and lets one be taken back', () => {
  const a = withRating(withRating(r('a'), 'A', 5), 'B', 4); assert.equal(rating(a), 4.5); assert.equal(rating(withRating(a, 'B', 0)), 5); assert.equal(rating(r('b')), 0)
})
test('leftovers get a sensible date', () => {
  assert.equal(keepUntil(r('a', { ings: ['200 g rice noodles'] }), 'Fridge', '2026-12-30'), '2027-01-01'); assert.equal(keepUntil(r('a', { ings: ['200 g basmati rice'] }), 'Fridge', '2026-12-30'), '2026-12-31')
  assert.equal(keepUntil(r('a'), 'Freezer', '2026-12-01'), '2027-03-01')
})
test('puddings are not dinner', () => {
  assert.deepEqual(['Blondie cake', 'Fish cakes', 'Rice pudding', 'Lamb saag', 'Meatloaf'].map(title => isDinner(r('a', { title }))), [false, true, false, true, true])
  assert.equal(isDinner(r('a', { tags: ['Dessert'] })), false)
})
test('suggests a week without touching what is planned', () => {
  const recipes = [r('fav', { fav: true }), r('recent', { fav: true, cooked: '2026-12-20' }), r('spinach', { ings: ['200 g spinach'] }), r('cake', { title: 'Cake', fav: true }), r('plain')]
  const spinach: Stock = { id: 's', name: 'Spinach', place: 'Fridge', level: 'plenty', staple: false, useBy: '2026-12-24' }
  const stew = leftover(r('stew', { title: 'Stew' }), 'l', 2, 'Fridge', '2026-12-25'), plan = [{ id: 'm', date: '2026-12-25', text: 'Out', servings: 2 }]
  const got = suggestWeek(days, '2026-12-23', { recipes, stock: [spinach, stew], plan })
  assert.deepEqual(got.map(p => p.date), ['2026-12-23', '2026-12-24', '2026-12-26', '2026-12-27'])
  assert.equal(got[1].text, 'Stew (leftovers)'); assert.equal(got[0].recipe!.id, 'spinach'); assert.equal(got[0].why, 'Uses up spinach')
  assert.equal(got[2].recipe!.id, 'fav'); assert.equal(got[3].recipe!.id, 'plain') // 'recent' only when nothing else is left
  const swap = pickFor('2026-12-27', { recipes, stock: [], plan }, got.slice(0, 3), new Set(['plain']))
  assert.equal(swap!.recipe!.id, 'recent'); assert.equal(pickFor('2026-12-27', { recipes: [], stock: [], plan }, [], new Set()), null)
})
