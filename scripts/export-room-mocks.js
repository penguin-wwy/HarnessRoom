import { mkdir, writeFile } from 'node:fs/promises'
import { scenarios } from '../contracts/room-ui/scenarios.js'
import { scenariosV2 } from '../contracts/room-ui/scenarios-v2.js'

for (const [version, capture] of [['v1', scenarios], ['v2', scenariosV2]]) {
  const directory = new URL(`../.local/mock/room-ui/${version}/`, import.meta.url)
  await mkdir(directory, { recursive: true })
  for (const [name, data] of Object.entries(await capture())) {
    await writeFile(new URL(name + '.json', directory), JSON.stringify(data, null, 2) + '\n')
    console.log(`.local/mock/room-ui/${version}/${name}.json`)
  }
}
