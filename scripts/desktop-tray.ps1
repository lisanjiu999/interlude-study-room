﻿Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing

[System.Windows.Forms.Application]::EnableVisualStyles()

$Port = if ($env:INTERLUDE_PORT) { [int]$env:INTERLUDE_PORT } else { 4178 }
$BaseUrl = "http://127.0.0.1:$Port"
$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$RootDir = Split-Path -Parent $ScriptDir
$ServerScript = Join-Path $ScriptDir 'desktop-server.js'
$StartupShortcut = Join-Path ([Environment]::GetFolderPath('Startup')) '雨后书房.lnk'
$VbsLauncher = Join-Path $RootDir '雨后书房.vbs'

function Find-BrowserExe {
    $candidates = @(
        'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe',
        'C:\Program Files\Microsoft\Edge\Application\msedge.exe',
        'C:\Program Files\Google\Chrome\Application\chrome.exe',
        'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe'
    )
    foreach ($p in $candidates) {
        if (Test-Path $p) { return $p }
    }
    return $null
}

function Open-StudyRoomWindow {
    $browser = Find-BrowserExe
    if ($browser) {
        Start-Process -FilePath $browser -ArgumentList "--app=$BaseUrl/ --window-size=1280,820"
    } else {
        Start-Process "$BaseUrl/"
    }
}

# Single-instance guard: if already running, simply open/focus study room window.
$createdNew = $false
$mutex = New-Object System.Threading.Mutex($true, 'Global\InterludeStudyRoomDesktopTray', [ref]$createdNew)
if (-not $createdNew) {
    Open-StudyRoomWindow
    exit 0
}

function Test-DesktopServer {
    try {
        $resp = Invoke-RestMethod -Uri "$BaseUrl/api/desktop/health" -Method Get -TimeoutSec 2
        return [bool]$resp.ok
    } catch {
        return $false
    }
}

function Send-DesktopCommand([string]$Action) {
    try {
        $payload = (@{ action = $Action } | ConvertTo-Json -Compress)
        $bytes = [System.Text.Encoding]::UTF8.GetBytes($payload)
        Invoke-RestMethod -Uri "$BaseUrl/api/desktop/command" -Method Post -ContentType 'application/json; charset=utf-8' -Body $bytes -TimeoutSec 2 | Out-Null
    } catch {}
}

function Get-DesktopStatus {
    try {
        $resp = Invoke-RestMethod -Uri "$BaseUrl/api/desktop/status" -Method Get -TimeoutSec 2
        return $resp.status
    } catch {
        return $null
    }
}

# Start local Node production server silently if not already listening.
$script:ServerProcess = $null
if (-not (Test-DesktopServer)) {
    $nodeCmd = Get-Command node -ErrorAction SilentlyContinue
    if (-not $nodeCmd) {
        [System.Windows.Forms.MessageBox]::Show('未找到 Node.js，请确认已安装 Node.js 并在系统 PATH 中。', '间奏 · 雨后书房')
        $mutex.ReleaseMutex()
        exit 1
    }
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $nodeCmd.Source
    $psi.Arguments = "`"$ServerScript`""
    $psi.WorkingDirectory = $RootDir
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true
    $psi.WindowStyle = [System.Diagnostics.ProcessWindowStyle]::Hidden
    $script:ServerProcess = [System.Diagnostics.Process]::Start($psi)

    for ($i = 0; $i -lt 30; $i++) {
        Start-Sleep -Milliseconds 200
        if (Test-DesktopServer) { break }
    }
}

# Win32 Global Hotkey host + borderless form drag helpers
Add-Type -ReferencedAssemblies System.Windows.Forms -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Windows.Forms;

public class InterludeHotkeyHost : NativeWindow, IDisposable {
    public const int WM_HOTKEY = 0x0312;
    public const uint MOD_ALT = 0x0001;
    public const uint MOD_CONTROL = 0x0002;
    public const uint MOD_NOREPEAT = 0x4000;

    [DllImport("user32.dll")]
    public static extern bool RegisterHotKey(IntPtr hWnd, int id, uint fsModifiers, uint vk);

    [DllImport("user32.dll")]
    public static extern bool UnregisterHotKey(IntPtr hWnd, int id);

    [DllImport("user32.dll")]
    public static extern bool ReleaseCapture();

    [DllImport("user32.dll")]
    public static extern IntPtr SendMessage(IntPtr hWnd, int msg, int wParam, int lParam);

    public event Action<int> HotkeyPressed;

    public InterludeHotkeyHost() {
        CreateHandle(new CreateParams());
    }

    protected override void WndProc(ref Message m) {
        if (m.Msg == WM_HOTKEY) {
            Action<int> handler = HotkeyPressed;
            if (handler != null) {
                handler(m.WParam.ToInt32());
            }
        }
        base.WndProc(ref m);
    }

    public void Dispose() {
        DestroyHandle();
    }
}
"@

function New-StudyTrayIcon {
    $bmp = New-Object System.Drawing.Bitmap(32, 32)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.Clear([System.Drawing.Color]::Transparent)

    $bgBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 28, 43, 37))
    $borderPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(255, 243, 216, 153), 2.2)
    $g.FillEllipse($bgBrush, 2, 2, 28, 28)
    $g.DrawEllipse($borderPen, 2.5, 2.5, 27, 27)

    $lampBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 243, 216, 153))
    $rainPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(220, 146, 194, 178), 2.0)
    $g.FillEllipse($lampBrush, 10, 9, 12, 12)
    $g.DrawLine($rainPen, 10, 24, 13, 20)
    $g.DrawLine($rainPen, 16, 25, 19, 21)
    $g.DrawLine($rainPen, 22, 24, 24, 21)

    $hIcon = $bmp.GetHicon()
    $icon = [System.Drawing.Icon]::FromHandle($hIcon)
    $g.Dispose()
    return $icon
}

# Always-on-top compact mini focus floating window
$miniForm = New-Object System.Windows.Forms.Form
$miniForm.Text = '间奏 · 迷你专注'
$miniForm.FormBorderStyle = [System.Windows.Forms.FormBorderStyle]::None
$miniForm.TopMost = $true
$miniForm.ShowInTaskbar = $false
$miniForm.StartPosition = [System.Windows.Forms.FormStartPosition]::Manual
$miniForm.Size = New-Object System.Drawing.Size(276, 86)
$miniForm.BackColor = [System.Drawing.Color]::FromArgb(24, 34, 30)
$miniForm.Opacity = 0.94

$workArea = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
$miniForm.Location = New-Object System.Drawing.Point(($workArea.Right - 296), ($workArea.Bottom - 108))

# Rounded corners + warm gold border
$path = New-Object System.Drawing.Drawing2D.GraphicsPath
$radius = 16
$path.AddArc(0, 0, $radius, $radius, 180, 90)
$path.AddArc($miniForm.Width - $radius, 0, $radius, $radius, 270, 90)
$path.AddArc($miniForm.Width - $radius, $miniForm.Height - $radius, $radius, $radius, 0, 90)
$path.AddArc(0, $miniForm.Height - $radius, $radius, $radius, 90, 90)
$path.CloseFigure()
$miniForm.Region = New-Object System.Drawing.Region($path)

$miniForm.Add_Paint({
    param($sender, $e)
    $pen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(145, 243, 216, 153), 1.4)
    $e.Graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $e.Graphics.DrawRectangle($pen, 1, 1, $sender.Width - 3, $sender.Height - 3)
    $pen.Dispose()
})

$lblMode = New-Object System.Windows.Forms.Label
$lblMode.Text = '雨后书房 · 待机'
$lblMode.ForeColor = [System.Drawing.Color]::FromArgb(215, 211, 204, 179)
$lblMode.Font = New-Object System.Drawing.Font('Microsoft YaHei UI', 8.5)
$lblMode.Location = New-Object System.Drawing.Point(14, 10)
$lblMode.Size = New-Object System.Drawing.Size(180, 18)

$lblClock = New-Object System.Windows.Forms.Label
$lblClock.Text = '25:00'
$lblClock.ForeColor = [System.Drawing.Color]::FromArgb(255, 255, 246, 218)
$lblClock.Font = New-Object System.Drawing.Font('Consolas', 18, [System.Drawing.FontStyle]::Bold)
$lblClock.Location = New-Object System.Drawing.Point(12, 28)
$lblClock.Size = New-Object System.Drawing.Size(112, 32)

$lblNote = New-Object System.Windows.Forms.Label
$lblNote.Text = '双击托盘或 Ctrl+Alt+F 显隐'
$lblNote.ForeColor = [System.Drawing.Color]::FromArgb(185, 200, 195, 174)
$lblNote.Font = New-Object System.Drawing.Font('Microsoft YaHei UI', 8)
$lblNote.Location = New-Object System.Drawing.Point(14, 61)
$lblNote.Size = New-Object System.Drawing.Size(248, 18)

function New-MiniButton([string]$Text, [int]$X, [int]$Y, [int]$W) {
    $btn = New-Object System.Windows.Forms.Button
    $btn.Text = $Text
    $btn.Location = New-Object System.Drawing.Point($X, $Y)
    $btn.Size = New-Object System.Drawing.Size($W, 24)
    $btn.FlatStyle = [System.Windows.Forms.FlatStyle]::Flat
    $btn.FlatAppearance.BorderColor = [System.Drawing.Color]::FromArgb(90, 243, 216, 153)
    $btn.FlatAppearance.BorderSize = 1
    $btn.BackColor = [System.Drawing.Color]::FromArgb(35, 49, 43)
    $btn.ForeColor = [System.Drawing.Color]::FromArgb(255, 243, 216, 153)
    $btn.Font = New-Object System.Drawing.Font('Microsoft YaHei UI', 8)
    $btn.Cursor = [System.Windows.Forms.Cursors]::Hand
    return $btn
}

$btnTimer = New-MiniButton '专注' 128 31 44
$btnMute = New-MiniButton '静音' 176 31 44
$btnOpen = New-MiniButton '书房' 224 31 40

$btnHide = New-Object System.Windows.Forms.Label
$btnHide.Text = '×'
$btnHide.ForeColor = [System.Drawing.Color]::FromArgb(190, 211, 204, 179)
$btnHide.Font = New-Object System.Drawing.Font('Microsoft YaHei UI', 10)
$btnHide.Location = New-Object System.Drawing.Point(252, 6)
$btnHide.Size = New-Object System.Drawing.Size(18, 18)
$btnHide.Cursor = [System.Windows.Forms.Cursors]::Hand
$btnHide.Add_Click({ $miniForm.Hide() })

$btnTimer.Add_Click({ Send-DesktopCommand 'toggle-timer' })
$btnMute.Add_Click({ Send-DesktopCommand 'toggle-mute' })
$btnOpen.Add_Click({ Open-StudyRoomWindow })

# Enable dragging the floating bar by clicking anywhere on the background or labels
$dragHandler = {
    param($sender, $e)
    if ($e.Button -eq [System.Windows.Forms.MouseButtons]::Left) {
        [InterludeHotkeyHost]::ReleaseCapture() | Out-Null
        [InterludeHotkeyHost]::SendMessage($miniForm.Handle, 0xA1, 0x2, 0) | Out-Null
    }
}
$miniForm.Add_MouseDown($dragHandler)
$lblMode.Add_MouseDown($dragHandler)
$lblClock.Add_MouseDown($dragHandler)
$lblNote.Add_MouseDown($dragHandler)

$miniForm.Controls.AddRange(@($lblMode, $lblClock, $lblNote, $btnTimer, $btnMute, $btnOpen, $btnHide))

function Toggle-MiniWindow {
    if ($miniForm.Visible) {
        $miniForm.Hide()
    } else {
        $miniForm.Show()
        $miniForm.BringToFront()
    }
}

# Tray icon & context menu
$notify = New-Object System.Windows.Forms.NotifyIcon
$notify.Icon = New-StudyTrayIcon
$notify.Text = '间奏 · 雨后书房'
$notify.Visible = $true

$menu = New-Object System.Windows.Forms.ContextMenuStrip
$miOpen = $menu.Items.Add('打开书房主窗口 (Ctrl+Alt+S)')
$miMini = $menu.Items.Add('置顶迷你专注浮窗 (Ctrl+Alt+F)')
$menu.Items.Add('-') | Out-Null
$miTimer = $menu.Items.Add('开始 / 暂停专注 (Ctrl+Alt+P)')
$miMute = $menu.Items.Add('全局静音 / 恢复声音 (Ctrl+Alt+M)')
$miSeat = $menu.Items.Add('切换座位（沙发 / 书桌）')
$menu.Items.Add('-') | Out-Null
$miStartup = New-Object System.Windows.Forms.ToolStripMenuItem('开机自动启动')
$miStartup.CheckOnClick = $true
$miStartup.Checked = Test-Path $StartupShortcut
$menu.Items.Add($miStartup) | Out-Null
$miExit = $menu.Items.Add('退出雨后书房')
$notify.ContextMenuStrip = $menu

$miOpen.Add_Click({ Open-StudyRoomWindow })
$miMini.Add_Click({ Toggle-MiniWindow })
$miTimer.Add_Click({ Send-DesktopCommand 'toggle-timer' })
$miMute.Add_Click({ Send-DesktopCommand 'toggle-mute' })
$miSeat.Add_Click({ Send-DesktopCommand 'switch-seat' })
$notify.Add_DoubleClick({ Toggle-MiniWindow })

$miStartup.Add_Click({
    if ($miStartup.Checked) {
        $ws = New-Object -ComObject WScript.Shell
        $sc = $ws.CreateShortcut($StartupShortcut)
        $sc.TargetPath = 'wscript.exe'
        $sc.Arguments = "`"$VbsLauncher`""
        $sc.WorkingDirectory = $RootDir
        $sc.Description = '间奏 · 雨后书房'
        $sc.Save()
    } elseif (Test-Path $StartupShortcut) {
        Remove-Item $StartupShortcut -Force -ErrorAction SilentlyContinue
    }
})

# Register Win32 Global Hotkeys:
# 1 = Ctrl+Alt+M (Mute), 2 = Ctrl+Alt+P (Timer), 3 = Ctrl+Alt+F (Mini Float), 4 = Ctrl+Alt+S (Open Study Room)
$hotkeys = New-Object InterludeHotkeyHost
$mods = [InterludeHotkeyHost]::MOD_CONTROL -bor [InterludeHotkeyHost]::MOD_ALT -bor [InterludeHotkeyHost]::MOD_NOREPEAT
[InterludeHotkeyHost]::RegisterHotKey($hotkeys.Handle, 1, $mods, 0x4D) | Out-Null # M
[InterludeHotkeyHost]::RegisterHotKey($hotkeys.Handle, 2, $mods, 0x50) | Out-Null # P
[InterludeHotkeyHost]::RegisterHotKey($hotkeys.Handle, 3, $mods, 0x46) | Out-Null # F
[InterludeHotkeyHost]::RegisterHotKey($hotkeys.Handle, 4, $mods, 0x53) | Out-Null # S

$hotkeys.add_HotkeyPressed({
    param($id)
    switch ($id) {
        1 { Send-DesktopCommand 'toggle-mute' }
        2 { Send-DesktopCommand 'toggle-timer' }
        3 { Toggle-MiniWindow }
        4 { Open-StudyRoomWindow }
    }
})

# Periodic sync between web study room status -> Tray Tooltip & Mini Floating HUD
$pollTimer = New-Object System.Windows.Forms.Timer
$pollTimer.Interval = 1000
$pollTimer.Add_Tick({
    $st = Get-DesktopStatus
    if (-not $st) { return }
    $modeLabel = switch ($st.mode) {
        'focus' { '专注中' }
        'break' { '短休中' }
        'paused' { '已暂停' }
        default { '待机' }
    }
    $clockText = if ($st.clock) { [string]$st.clock } else { '25:00' }
    $muteTag = if ($st.muted) { ' · 静音' } else { '' }
    $tip = "间奏 · 雨后书房 | $modeLabel $clockText$muteTag"
    if ($tip.Length -gt 63) { $tip = $tip.Substring(0, 63) }
    $notify.Text = $tip

    $lblMode.Text = "雨后书房 · $modeLabel$muteTag"
    $lblClock.Text = $clockText
    $lblNote.Text = if ($st.note) { [string]$st.note } else { 'Ctrl+Alt+M 静音 · Ctrl+Alt+F 浮窗' }
    $btnTimer.Text = if ($st.mode -eq 'focus' -or $st.mode -eq 'break') { '暂停' } else { '专注' }
    $btnMute.Text = if ($st.muted) { '有声' } else { '静音' }
})
$pollTimer.Start()

$miExit.Add_Click({
    $pollTimer.Stop()
    foreach ($id in 1..4) {
        [InterludeHotkeyHost]::UnregisterHotKey($hotkeys.Handle, $id) | Out-Null
    }
    $hotkeys.Dispose()
    $notify.Visible = $false
    $notify.Dispose()
    $miniForm.Close()
    if ($script:ServerProcess -and -not $script:ServerProcess.HasExited) {
        try { $script:ServerProcess.Kill() } catch {}
    }
    try { $mutex.ReleaseMutex() } catch {}
    [System.Windows.Forms.Application]::Exit()
})

# Open the standalone desktop window immediately on launch
Open-StudyRoomWindow
$notify.ShowBalloonTip(2500, '间奏 · 雨后书房已常驻托盘', 'Ctrl+Alt+M 全局静音 · Ctrl+Alt+F 置顶迷你浮窗 · Ctrl+Alt+P 专注开关', [System.Windows.Forms.ToolTipIcon]::None)

[System.Windows.Forms.Application]::Run()
