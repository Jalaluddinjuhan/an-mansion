param([Parameter(Mandatory = $true)][string]$PayloadFile)

# Fallback for Windows: when Excel has Accounts.xlsx open (exclusive lock), update
# the live workbook through Excel COM and save it, instead of failing with EPERM.
$ErrorActionPreference = 'Stop'
$json = [System.IO.File]::ReadAllText($PayloadFile, [System.Text.Encoding]::UTF8)
$p = $json | ConvertFrom-Json

$xl = [Runtime.InteropServices.Marshal]::GetActiveObject('Excel.Application')
$wb = $null
foreach ($w in $xl.Workbooks) {
  if ($w.Name -ieq $p.fileName -or $w.FullName -ieq $p.fullName) {
    $wb = $w
    break
  }
}
if (-not $wb) { throw 'Accounts.xlsx is not open in Excel' }
if ($wb.ReadOnly) { throw 'Accounts.xlsx is open read-only in Excel' }

$ws = $wb.Worksheets.Item(1)
$rows = $p.rows
$n = $rows.Count
$nums = [object[,]]::new($n, 10)
$desc = [object[,]]::new($n, 1)
$note = [object[,]]::new($n, 1)
for ($i = 0; $i -lt $n; $i++) {
  $r = $rows[$i]
  $vals = @($r.C, $r.D, $r.E, $r.F, $r.G, $r.H, $r.I, $r.J, $r.K, $r.L)
  for ($j = 0; $j -lt 10; $j++) { $nums[$i, $j] = $vals[$j] }
  $desc[$i, 0] = [string]$r.M
  $note[$i, 0] = [string]$r.T
}
$ws.Range('C5').Resize($n, 10).Value2 = $nums
$ws.Range('M5').Resize($n, 1).Value2 = $desc
$ws.Range('T5').Resize($n, 1).Value2 = $note
$ws.Range('R5').Value2 = $p.advance
$ws.Range('T5').Value2 = [string]$p.note
$ws.Range('C80').Value2 = [string]$p.footnote
$xl.CalculateFullRebuild()
$wb.Save()
'OK'
