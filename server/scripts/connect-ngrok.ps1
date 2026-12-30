# Local one-time enrollment. The value never passes through command-line arguments.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[Windows.Forms.Application]::EnableVisualStyles()
$window = New-Object Windows.Forms.Form
$window.Text = 'ReproTrace | Connect ngrok'
$window.StartPosition = 'CenterScreen'
$window.FormBorderStyle = 'FixedDialog'
$window.MaximizeBox = $false
$window.ClientSize = New-Object Drawing.Size(500, 242)
$window.Font = New-Object Drawing.Font('Segoe UI', 10)
$window.AutoScaleMode = 'Dpi'

function Add-DemoControl($type, $text, $x, $y, $w, $h) {
    $control = New-Object "Windows.Forms.$type"
    $control.Text = $text
    $control.SetBounds($x, $y, $w, $h)
    $window.Controls.Add($control)
    return $control
}
$null = Add-DemoControl Label 'Connect your ngrok account once to reuse its fixed domain.' 20 15 465 25
$link = Add-DemoControl LinkLabel 'Open the ngrok authtoken page' 20 45 455 25
$link.Add_Click({ Start-Process 'https://dashboard.ngrok.com/get-started/your-authtoken' })
$null = Add-DemoControl Label 'Paste only your ngrok authtoken below.' 20 80 455 22
$inputBox = Add-DemoControl TextBox '' 20 106 460 30
$inputBox.UseSystemPasswordChar = $true
$null = Add-DemoControl Label 'Windows encrypts it for this user, outside your repository. Only POST /webhook will be forwarded to ReproTrace.' 20 143 460 45
$later = Add-DemoControl Button 'Skip for now' 205 194 130 33
$later.DialogResult = 'Cancel'
$save = Add-DemoControl Button 'Save securely' 345 194 135 33
$save.DialogResult = 'OK'
$save.Enabled = $false
$inputBox.Add_TextChanged({ $save.Enabled = $inputBox.Text.Trim() -match '^[A-Za-z0-9_-]{20,256}$' })
$window.AcceptButton = $save
$window.CancelButton = $later
$window.Add_Shown({ $window.Activate(); $inputBox.Focus() | Out-Null })
try {
    if ($window.ShowDialog() -eq 'OK') {
        $folder = Join-Path $env:LOCALAPPDATA 'ReproTrace\Desktop'
        [IO.Directory]::CreateDirectory($folder) | Out-Null
        $token = ConvertTo-SecureString -String $inputBox.Text.Trim() -AsPlainText -Force
        try {
            [IO.File]::WriteAllText((Join-Path $folder 'ngrok.dpapi'), (ConvertFrom-SecureString $token))
        } finally { $token.Dispose() }
    }
} finally {
    $inputBox.Clear()
    $window.Dispose()
}
