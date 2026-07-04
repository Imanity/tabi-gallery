import { execFile } from 'node:child_process'
import path from 'node:path'
import process from 'node:process'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)

function encodePowerShellCommand(script) {
  return Buffer.from(script, 'utf16le').toString('base64')
}

async function runPowerShellSta(script) {
  const utf8Script = [
    '[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)',
    '$OutputEncoding = [Console]::OutputEncoding',
    script,
  ].join('; ')

  const { stdout } = await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-STA', '-EncodedCommand', encodePowerShellCommand(utf8Script)],
    {
      encoding: 'utf8',
      windowsHide: false,
    },
  )

  return stdout.trim()
}

function psQuote(value) {
  return `'${String(value ?? '').replaceAll("'", "''")}'`
}

export async function pickDirectory(title, defaultPath) {
  if (process.platform !== 'win32') {
    throw new Error('Native path picker is currently implemented for Windows only.')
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
  if (process.platform !== 'win32') {
    throw new Error('Native path picker is currently implemented for Windows only.')
  }

  const resolvedPath = defaultPath ? path.resolve(defaultPath) : path.join(process.cwd(), 'photos.ts')
  const initialDirectory = path.dirname(resolvedPath)
  const fileName = path.basename(resolvedPath)
  const dialogType = save ? 'SaveFileDialog' : 'OpenFileDialog'
  const script = [
    'Add-Type -AssemblyName System.Windows.Forms',
    `$dialog = New-Object System.Windows.Forms.${dialogType}`,
    `$dialog.Title = ${psQuote(title || 'Select file')}`,
    "$dialog.Filter = 'TypeScript files (*.ts)|*.ts|All files (*.*)|*.*'",
    `$dialog.InitialDirectory = ${psQuote(initialDirectory)}`,
    `$dialog.FileName = ${psQuote(fileName)}`,
    "if ($dialog.ShowDialog() -eq 'OK') { [Console]::Write($dialog.FileName) }",
  ].join('; ')

  return runPowerShellSta(script)
}
