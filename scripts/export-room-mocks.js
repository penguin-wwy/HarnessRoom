import { copyFile, mkdir, writeFile } from 'node:fs/promises'
import { scenariosV2 } from '../contracts/room-ui/scenarios-v2.js'

const directory = new URL('../.local/mock/room-ui/v2/', import.meta.url)
await mkdir(directory, { recursive: true })
for (const [name, data] of Object.entries(await scenariosV2())) {
  await writeFile(new URL(name + '.json', directory), JSON.stringify(data, null, 2) + '\n')
  console.log(`.local/mock/room-ui/v2/${name}.json`)
}

// The M4.1 contract samples are tracked. Keep a generated-side copy beside the message captures.
const m4Source = new URL('../contracts/room-ui/m4/', import.meta.url)
const m4Output = new URL('../.local/mock/room-ui/m4/', import.meta.url)
await mkdir(m4Output, { recursive: true })
for (const name of ['backends.json', 'future-backends.json', 'inputs.json', 'permissions.json']) {
  await copyFile(new URL(name, m4Source), new URL(name, m4Output))
  console.log(`.local/mock/room-ui/m4/${name}`)
}
