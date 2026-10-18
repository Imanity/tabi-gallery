import { execFile } from 'node:child_process'
import { stat } from 'node:fs/promises'
import path from 'node:path'
import process from 'node:process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

async function runPickerCommand(command, args, options = {}) {
  try {
    const { stdout } = await execFileAsync(command, args, {
      encoding: 'utf8',
      ...options,
    })

    return stdout.trim()
  } catch (error) {
    if (error && error.code === 1) {
      return ''
    }

    throw error
  }
}

function encodePowerShellCommand(script) {
  return Buffer.from(script, 'utf16le').toString('base64')
}

async function runPowerShellSta(script) {
  const utf8Script = [
    '[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)',
    '$OutputEncoding = [Console]::OutputEncoding',
    script,
  ].join('; ')

  return runPickerCommand(
    'powershell.exe',
    ['-NoProfile', '-STA', '-EncodedCommand', encodePowerShellCommand(utf8Script)],
    {
      windowsHide: false,
    },
  )
}

function appleScriptQuote(value) {
  return `"${String(value ?? '').replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`
}

function psQuote(value) {
  return `'${String(value ?? '').replaceAll("'", "''")}'`
}

async function pathIsDirectory(filePath) {
  try {
    return (await stat(filePath)).isDirectory()
  } catch {
    return false
  }
}

async function resolveExistingDirectory(defaultPath) {
  let current = path.resolve(defaultPath || process.cwd())

  while (!(await pathIsDirectory(current))) {
    const parent = path.dirname(current)

    if (parent === current) {
      return process.cwd()
    }

    current = parent
  }

  return current
}

function runAppleScript(lines) {
  return runPickerCommand(
    'osascript',
    lines.flatMap((line) => ['-e', line]),
  )
}

async function pickDirectoryWithAppleScript(title, defaultPath) {
  const selectedPath = defaultPath ? path.resolve(defaultPath) : process.cwd()
  const defaultDirectory = await resolveExistingDirectory(selectedPath)
  const script = [
    `set selectedPath to choose folder with prompt ${appleScriptQuote(
      title || 'Select folder',
    )} default location POSIX file ${appleScriptQuote(defaultDirectory)}`,
    'POSIX path of selectedPath',
  ]

  return runAppleScript(script)
}

async function pickFileWithAppleScript(title, defaultPath, save) {
  const resolvedPath = defaultPath
    ? path.resolve(defaultPath)
    : path.join(process.cwd(), 'gallery.json')
  const initialDirectory = await resolveExistingDirectory(path.dirname(resolvedPath))
  const fileName = path.basename(resolvedPath)
  const prompt = appleScriptQuote(title || 'Select file')

  const script = save
    ? [
        `set selectedPath to choose file name with prompt ${prompt} default location POSIX file ${appleScriptQuote(
          initialDirectory,
        )} default name ${appleScriptQuote(fileName)}`,
        'POSIX path of selectedPath',
      ]
    : [
        `set selectedPath to choose file with prompt ${prompt} default location POSIX file ${appleScriptQuote(
          initialDirectory,
        )}`,
        'POSIX path of selectedPath',
      ]

  return runAppleScript(script)
}

async function tryLinuxPicker(command, args) {
  try {
    return await runPickerCommand(command, args)
  } catch (error) {
    if (error && error.code === 'ENOENT') {
      return null
    }

    throw error
  }
}

async function pickDirectoryWithLinuxPicker(title, defaultPath) {
  const selectedPath = defaultPath ? path.resolve(defaultPath) : process.cwd()
  const defaultDirectory = await resolveExistingDirectory(selectedPath)
  const zenityResult = await tryLinuxPicker('zenity', [
    '--file-selection',
    '--directory',
    `--title=${title || 'Select folder'}`,
    `--filename=${defaultDirectory}${path.sep}`,
  ])

  if (zenityResult !== null) {
    return zenityResult
  }

  const kdialogResult = await tryLinuxPicker('kdialog', [
    '--title',
    title || 'Select folder',
    '--getexistingdirectory',
    defaultDirectory,
  ])

  if (kdialogResult !== null) {
    return kdialogResult
  }

  throw new Error('Native path picker on Linux requires zenity or kdialog. You can still type the path manually.')
}

async function pickFileWithLinuxPicker(title, defaultPath, save) {
  const resolvedPath = defaultPath
    ? path.resolve(defaultPath)
    : path.join(process.cwd(), 'gallery.json')
  const zenityArgs = [
    '--file-selection',
    `--title=${title || 'Select file'}`,
    `--filename=${resolvedPath}`,
  ]

  if (save) {
    zenityArgs.splice(1, 0, '--save', '--confirm-overwrite')
  }

  const zenityResult = await tryLinuxPicker('zenity', zenityArgs)

  if (zenityResult !== null) {
    return zenityResult
  }

  const kdialogResult = await tryLinuxPicker('kdialog', [
    '--title',
    title || 'Select file',
    save ? '--getsavefilename' : '--getopenfilename',
    resolvedPath,
  ])

  if (kdialogResult !== null) {
    return kdialogResult
  }

  throw new Error('Native path picker on Linux requires zenity or kdialog. You can still type the path manually.')
}

export async function pickDirectory(title, defaultPath) {
  if (process.platform === 'darwin') {
    return pickDirectoryWithAppleScript(title, defaultPath)
  }

  if (process.platform === 'linux') {
    return pickDirectoryWithLinuxPicker(title, defaultPath)
  }

  if (process.platform !== 'win32') {
    throw new Error('Native path picker is not supported on this platform. You can still type the path manually.')
  }

  const selectedPath = defaultPath ? path.resolve(defaultPath) : process.cwd()
  const script = [
    'Add-Type -AssemblyName System.Windows.Forms',
    '$dialog = New-Object System.Windows.Forms.FolderBrowserDialog',
    `$dialog.Description = ${psQuote(title || 'Select folder')}`,
    `$dialog.SelectedPath = ${psQuote(selectedPath)}`,
    "if ($dialog.ShowDialog() -eq 'OK') { [Console]::Write($dialog.SelectedPath) }",
  ].join('; ')

  return runPowerShellSta(script)
}

export async function pickFile(title, defaultPath, save) {
  if (process.platform === 'darwin') {
    return pickFileWithAppleScript(title, defaultPath, save)
  }

  if (process.platform === 'linux') {
    return pickFileWithLinuxPicker(title, defaultPath, save)
  }

  if (process.platform !== 'win32') {
    throw new Error('Native path picker is not supported on this platform. You can still type the path manually.')
  }

  const resolvedPath = defaultPath
    ? path.resolve(defaultPath)
    : path.join(process.cwd(), 'gallery.json')
  const initialDirectory = path.dirname(resolvedPath)
  const fileName = path.basename(resolvedPath)
  const dialogType = save ? 'SaveFileDialog' : 'OpenFileDialog'
  const script = [
    'Add-Type -AssemblyName System.Windows.Forms',
    `$dialog = New-Object System.Windows.Forms.${dialogType}`,
    `$dialog.Title = ${psQuote(title || 'Select file')}`,
    "$dialog.Filter = 'JSON files (*.json)|*.json|All files (*.*)|*.*'",
    `$dialog.InitialDirectory = ${psQuote(initialDirectory)}`,
    `$dialog.FileName = ${psQuote(fileName)}`,
    "if ($dialog.ShowDialog() -eq 'OK') { [Console]::Write($dialog.FileName) }",
  ].join('; ')

  return runPowerShellSta(script)
}
