import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const localBuild = process.argv.includes('--local')
process.env.NITRO_PRESET = localBuild ? 'node-server' : 'vercel'
const outputRoot = resolve(projectRoot, localBuild ? '.output' : '.vercel/output')
const lastBuildPath = resolve(projectRoot, 'node_modules/.nitro/last-build')
const originalSymlink = fs.promises.symlink

// Nitro's last-build directory link needs a Windows junction, which does not
// require Developer Mode or administrator privileges. Scope this compatibility
// fix to that one generated link; other symlinks keep their original semantics.
if (process.platform === 'win32') {
  fs.promises.symlink = (target, path, type) =>
    originalSymlink(target, path, resolve(String(path)) === lastBuildPath ? 'junction' : type)
  syncBuiltinESMExports()
}

try {
  const { createBuilder } = await import('vite')
  const builder = await createBuilder({ root: projectRoot })
  await builder.buildApp()
  // A generated bundle alone isn't enough: verify Nitro's build metadata too.
  await fs.promises.access(resolve(outputRoot, 'nitro.json'))
  await fs.promises.access(
    resolve(outputRoot, localBuild ? 'server/index.mjs' : 'functions/__fallback.func/index.mjs'),
  )
  await fs.promises.access(lastBuildPath)
} finally {
  fs.promises.symlink = originalSymlink
  syncBuiltinESMExports()
}
