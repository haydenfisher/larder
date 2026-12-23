// Reads your AnyList recipes and saves them to Downloads. It changes nothing in AnyList.
// Your login goes only to anylist.com and is not saved. Uses an unofficial library, so it may stop working.
import { createInterface } from 'node:readline'
import { writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import AnyList from 'anylist'
import { toFile } from './convert.mjs'

const ask = (q, hide) => new Promise(done => {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true })
  rl.question(q, a => { rl.close(); if (hide) process.stdout.write('\n'); done(a) })
  if (hide) rl._writeToOutput = () => {} // show nothing while a password is typed
})
console.log('\nCopy your AnyList recipes to Two Spoons\n')
const email = (await ask('AnyList email: ')).trim(), password = await ask('AnyList password (hidden as you type): ', true)
console.info = () => {}; console.error = () => {}
const any = new AnyList({ email, password, credentialsFile: null })
try {
  await any.login(false)
  const recipes = await any.getRecipes(), file = join(homedir(), 'Downloads', 'anylist-recipes.json'), out = toFile(recipes)
  writeFileSync(file, JSON.stringify(out, null, 1))
  const bare = out.recipes.filter(r => !r.ings.length || /^(See the original|No method)/.test(r.steps[0])).length
  console.log(`\nSaved ${recipes.length} recipes to ${file}`)
  if (bare) console.log(`${bare} of them had no ingredients or no method in AnyList.`)
  console.log('Now open Two Spoons on this computer: Kitchen, the three dots, Restore, and choose that file.\n')
} catch (e) {
  const s = e?.response?.statusCode
  console.log(s === 401 || s === 403 || s === 400 ? '\nAnyList did not accept that email and password.\n' : `\nThat did not work (${s ?? e?.code ?? e?.message}). AnyList may have changed something.\n`)
  process.exitCode = 1
}
