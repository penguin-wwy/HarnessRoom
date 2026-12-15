import { mkdir, writeFile } from 'node:fs/promises'
import { scenariosV2 } from '../contracts/room-ui/scenarios-v2.js'

const directory = new URL('../.local/mock/room-ui/v2/', import.meta.url)
await mkdir(directory, { recursive: true })
for (const [name, data] of Object.entries(await scenariosV2())) {
  await writeFile(new URL(name + '.json', directory), JSON.stringify(data, null, 2) + '\n')
  console.log(`.local/mock/room-ui/v2/${name}.json`)
}
