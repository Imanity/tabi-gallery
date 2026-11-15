import assert from 'node:assert/strict'
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { resolveCodexExecutable } from '../tools/codex-executable.mjs'
import { checkCodex, runCodexReview } from '../tools/codex-review.mjs'

async function fixture(t) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'tabi-codex-discovery-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const options = {
    platform: 'win32', cwd: root, nodeExecutable: path.join(root, 'node.exe'),
    env: { Path: '', USERPROFILE: root, APPDATA: path.join(root, 'Roaming'), LOCALAPPDATA: path.join(root, 'Local'), ProgramFiles: path.join(root, 'Programs') },
    findWindowsInstallations: async () => [],
  }
  async function file(relative, text = 'fixture') {
    const filePath = path.join(root, relative)
    await mkdir(path.dirname(filePath), { recursive: true })
    await writeFile(filePath, text)
    return filePath
  }
  return { root, options, file }
}

test('Windows PATH resolves codex.exe to an absolute path, without requiring a shell', async t => {
  const f = await fixture(t)
  const executable = await f.file('CLI with spaces/codex.exe')
  f.options.env.Path = `"${path.dirname(executable)}"`
  assert.deepEqual(await resolveCodexExecutable('codex', f.options), { file: executable, prefixArgs: [], executable })
})

test('Store-installed Codex is discovered when the manager PATH lacks Codex', async t => {
  const f = await fixture(t)
  const executable = await f.file('WindowsApps/OpenAI.Codex_new-version/app/resources/codex.exe')
  f.options.findWindowsInstallations = async () => [path.join(f.root, 'WindowsApps/OpenAI.Codex_removed-version'), path.join(f.root, 'WindowsApps/OpenAI.Codex_new-version')]
  assert.equal((await resolveCodexExecutable('codex', f.options)).file, executable)
})

test('npm Windows shims execute the JavaScript entry through Node, including login checks', async t => {
  const f = await fixture(t)
  await f.file('npm/codex.cmd', 'This shell shim must never be executed.')
  const entry = await f.file('npm/node_modules/@openai/codex/bin/codex.js', 'console.log(process.argv.includes("--version") ? "fixture-codex 1" : "Logged in using ChatGPT")')
  f.options.env.Path = path.join(f.root, 'npm')
  f.options.nodeExecutable = process.execPath
  const executable = await resolveCodexExecutable('codex', f.options)
  assert.equal(executable.file, process.execPath)
  assert.deepEqual(executable.prefixArgs, [entry])
  const result = await checkCodex('codex', f.options)
  assert.equal(result.version, 'fixture-codex 1')
  assert.equal(result.login, 'Logged in using ChatGPT')
  assert.equal(result.executable, entry)
})

test('npm installs outside PATH are found using APPDATA', async t => {
  const f = await fixture(t)
  const entry = await f.file('Roaming/npm/node_modules/@openai/codex/bin/codex.js')
  assert.deepEqual((await resolveCodexExecutable('codex', f.options)).prefixArgs, [entry])
})

test('explicit paths are resolved before changing working directories and invalid paths do not fall back', async t => {
  const f = await fixture(t)
  const executable = await f.file('bin/codex.exe')
  assert.equal((await resolveCodexExecutable('./bin/codex.exe', f.options)).file, executable)
  assert.equal((await resolveCodexExecutable(`"${executable}"`, f.options)).file, executable)
  await assert.rejects(resolveCodexExecutable('./missing/codex.exe', f.options), /full path of codex.exe/)
  await assert.rejects(resolveCodexExecutable('missing-tool', f.options), /Codex CLI was not found/)
})

test('POSIX PATH remains supported', async t => {
  const f = await fixture(t)
  const executable = await f.file('posix/codex')
  await chmod(executable, 0o755)
  assert.equal((await resolveCodexExecutable('codex', { ...f.options, platform: 'linux', env: { PATH: path.dirname(executable) } })).file, executable)
})

test('the review adapter can launch a JavaScript Codex entry from its isolated directory', async t => {
  const f = await fixture(t)
  const trace = path.join(f.root, 'invocation.json')
  const result = { score: 80, comments: { 'zh-CN': '光线柔和。', en: 'Soft light.', ja: '柔らかな光。' } }
  const entry = await f.file('codex.mjs', `import {writeFile} from 'node:fs/promises'; let input=''; for await(const chunk of process.stdin) input+=chunk; const args=process.argv.slice(2); await writeFile(${JSON.stringify(trace)},JSON.stringify({args,input,cwd:process.cwd()})); await writeFile(args[args.indexOf('--output-last-message')+1],JSON.stringify(${JSON.stringify(result)}));`)
  const actual = await runCodexReview({ imagePath: path.join(f.root, 'photo.jpg'), settings: { command: entry, model: '', prompt: 'test $(literal) `literal`', timeoutSeconds: 15 } })
  assert.deepEqual(actual, result)
  const invocation = JSON.parse(await readFile(trace, 'utf8'))
  assert.equal(invocation.args[0], 'exec')
  assert.notEqual(invocation.cwd, f.root)
  assert.ok(invocation.input.includes('test $(literal) `literal`'))
})
