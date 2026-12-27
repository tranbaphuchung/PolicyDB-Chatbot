import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'

const frontendDirectory = fileURLToPath(new URL('../', import.meta.url))
const backendDirectory = fileURLToPath(new URL('../../backend/', import.meta.url))
const healthUrl = 'http://127.0.0.1:8000/api/health'
const children = new Set()
let stopping = false

function stop(code) {
  if (stopping) return
  stopping = true
  for (const child of children) child.kill()
  process.exit(code)
}

process.on('SIGINT', () => stop(0))
process.on('SIGTERM', () => stop(0))

function start(command, args, cwd, name) {
  const child = spawn(command, args, { cwd, stdio: 'inherit' })
  children.add(child)
  child.once('error', (error) => {
    console.error(`[dev] Could not start ${name}: ${error.message}`)
    if (name === 'FastAPI') {
      console.error('[dev] Install backend requirements with your Python interpreter and set PYTHON to its executable if needed.')
    }
    stop(1)
  })
  child.once('exit', (code, signal) => {
    children.delete(child)
    if (!stopping) {
      console.error(`[dev] ${name} stopped (${signal ?? code}).`)
      stop(code === 0 ? 0 : 1)
    }
  })
  return child
}

async function backendStatus() {
  let response
  try {
    response = await fetch(healthUrl, { signal: AbortSignal.timeout(2000) })
  } catch (error) {
    if (error.cause?.code === 'ECONNREFUSED') return 'unavailable'
    // A server accepting connections may still be initializing its models.
    if (error.name === 'TimeoutError') return 'starting'
    throw error
  }
  const body = await response.json().catch(() => undefined)
  if (response.ok && body?.status === 'ready') return 'ready'
  if (response.status === 503 && body?.status === 'starting') return 'starting'
  throw new Error(`Port 8000 is occupied, but ${healthUrl} is not returning Policy DB health. Stop the other server and retry.`)
}

async function main() {
  let status = await backendStatus()
  if (status === 'unavailable') {
    const python = process.env.PYTHON || 'python'
    console.log(`[dev] Starting FastAPI with ${python}.`)
    console.log('[dev] If Python reports missing modules, run: python -m pip install -r ../backend/requirements.txt')
    start(python, ['-u', 'App.py'], backendDirectory, 'FastAPI')
  } else {
    console.log('[dev] Using the backend already running on port 8000.')
  }

  if (status !== 'ready') {
    console.log('[dev] Waiting for FastAPI readiness. Model loading can take several minutes...')
    const deadline = Date.now() + 10 * 60 * 1000
    while (status !== 'ready') {
      if (Date.now() >= deadline) {
        throw new Error('FastAPI was not ready after 10 minutes. Check the backend output above.')
      }
      await delay(1000)
      status = await backendStatus()
    }
  }

  console.log('[dev] FastAPI is ready. Starting Vite...')
  const vite = fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url))
  start(process.execPath, [vite, ...process.argv.slice(2)], frontendDirectory, 'Vite')
}

main().catch((error) => {
  console.error(`[dev] ${error.message}`)
  stop(1)
})
