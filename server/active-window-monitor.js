import {spawn} from 'node:child_process';

const PS_SCRIPT = [
  '[Console]::InputEncoding = [System.Text.Encoding]::UTF8',
  '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
  '$code = @"',
  'using System;',
  'using System.Runtime.InteropServices;',
  'using System.Text;',
  'public static class InterludeWinFocus {',
  '  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();',
  '  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);',
  '  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);',
  '}',
  '"@',
  'Add-Type -TypeDefinition $code -ErrorAction Stop',
  '[Console]::Out.WriteLine("__READY__")',
  '[Console]::Out.Flush()',
  'while ($null -ne ($line = [Console]::In.ReadLine())) {',
  '  if ($line -eq "__EXIT__") { break }',
  '  try {',
  '    $hwnd = [InterludeWinFocus]::GetForegroundWindow()',
  '    $sb = New-Object System.Text.StringBuilder 512',
  '    [void][InterludeWinFocus]::GetWindowText($hwnd, $sb, 512)',
  '    $pidOut = 0',
  '    [void][InterludeWinFocus]::GetWindowThreadProcessId($hwnd, [ref]$pidOut)',
  '    $procName = ""',
  '    if ($pidOut -gt 0) {',
  '      $proc = Get-Process -Id $pidOut -ErrorAction SilentlyContinue',
  '      if ($proc) { $procName = [string]$proc.ProcessName }',
  '    }',
  '    $json = @{ processName = $procName; title = $sb.ToString(); pid = [int]$pidOut } | ConvertTo-Json -Compress',
  '    [Console]::Out.WriteLine($json)',
  '  } catch {',
  '    [Console]::Out.WriteLine("{`"error`":`"query_failed`"}")',
  '  }',
  '  [Console]::Out.Flush()',
  '}'
].join('\n');

export function createActiveWindowMonitor({cacheMs = 1200, queryTimeoutMs = 2500} = {}) {
  const isWin = process.platform === 'win32';
  let child = null;
  let readyPromise = null;
  let buffer = '';
  let pending = null;
  let closed = false;
  let lastSnapshot = null;
  let lastFetchedAt = 0;
  let inFlight = null;

  function teardownChild(reason) {
    const proc = child;
    child = null;
    readyPromise = null;
    buffer = '';
    if (pending) {
      const p = pending;
      pending = null;
      clearTimeout(p.timer);
      p.reject(new Error(reason || 'Window monitor stopped'));
    }
    if (proc && !proc.killed) {
      try { proc.stdin?.write('__EXIT__\n'); } catch {}
      try { proc.kill(); } catch {}
    }
  }

  function ensureWorker() {
    if (!isWin || closed) return Promise.resolve(false);
    if (readyPromise) return readyPromise;

    readyPromise = new Promise((resolveReady, rejectReady) => {
      let settled = false;
      const encoded = Buffer.from(PS_SCRIPT, 'utf16le').toString('base64');
      const proc = spawn(
        'powershell.exe',
        ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded],
        {
          stdio: ['pipe', 'pipe', 'pipe'],
          windowsHide: true
        }
      );
      child = proc;

      const bootTimer = setTimeout(() => {
        if (!settled) {
          settled = true;
          teardownChild('PowerShell monitor startup timeout');
          rejectReady(new Error('Window monitor startup timeout'));
        }
      }, 10000);

      proc.stdout.setEncoding('utf8');
      proc.stdout.on('data', chunk => {
        buffer += chunk;
        let idx;
        while ((idx = buffer.indexOf('\n')) !== -1) {
          const line = buffer.slice(0, idx).trim();
          buffer = buffer.slice(idx + 1);
          if (!line) continue;
          if (!settled && line === '__READY__') {
            settled = true;
            clearTimeout(bootTimer);
            resolveReady(true);
            continue;
          }
          if (pending) {
            const current = pending;
            pending = null;
            clearTimeout(current.timer);
            try {
              current.resolve(JSON.parse(line));
            } catch {
              current.reject(new Error('Invalid window monitor payload'));
            }
          }
        }
      });

      proc.on('error', err => {
        clearTimeout(bootTimer);
        if (!settled) {
          settled = true;
          rejectReady(err);
        }
        teardownChild(err.message);
      });

      proc.on('exit', () => {
        clearTimeout(bootTimer);
        if (!settled) {
          settled = true;
          rejectReady(new Error('PowerShell monitor exited early'));
        }
        if (child === proc) teardownChild('PowerShell monitor exited');
      });
    });

    return readyPromise;
  }

  async function queryOnce() {
    if (!isWin) {
      return {
        supported: false,
        processName: '',
        title: '',
        pid: 0,
        reason: '仅支持 Windows 本机前台窗口检测',
        timestamp: Date.now()
      };
    }

    await ensureWorker();
    if (!child || child.killed) {
      throw new Error('Window monitor unavailable');
    }

    const raw = await new Promise((resolveQuery, rejectQuery) => {
      const timer = setTimeout(() => {
        if (pending) {
          pending = null;
          teardownChild('Window query timeout');
          rejectQuery(new Error('Window query timeout'));
        }
      }, queryTimeoutMs);
      pending = {resolve: resolveQuery, reject: rejectQuery, timer};
      try {
        child.stdin.write('poll\n');
      } catch (err) {
        clearTimeout(timer);
        pending = null;
        teardownChild(err.message);
        rejectQuery(err);
      }
    });

    if (raw?.error) {
      throw new Error(raw.error);
    }

    return {
      supported: true,
      processName: String(raw?.processName || '').trim(),
      title: String(raw?.title || '').trim().slice(0, 180),
      pid: Number(raw?.pid) || 0,
      timestamp: Date.now()
    };
  }

  async function getActiveWindow({force = false} = {}) {
    const now = Date.now();
    if (!force && lastSnapshot && now - lastFetchedAt < cacheMs) {
      return lastSnapshot;
    }
    if (inFlight) return inFlight;

    inFlight = queryOnce()
      .then(result => {
        lastSnapshot = result;
        lastFetchedAt = Date.now();
        return result;
      })
      .catch(err => ({
        supported: isWin,
        available: false,
        processName: '',
        title: '',
        pid: 0,
        error: err?.message || '无法读取当前前台窗口',
        timestamp: Date.now()
      }))
      .finally(() => {
        inFlight = null;
      });

    return inFlight;
  }

  function close() {
    closed = true;
    teardownChild('Closed');
  }

  return {
    getActiveWindow,
    close
  };
}
