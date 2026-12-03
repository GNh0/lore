param([Parameter(Mandatory=$true)][string]$Path)
$dll = Get-ChildItem "C:\Program Files\Microsoft SQL Server Management Studio*\Release\Common7\IDE\Extensions\Application\Microsoft.SqlServer.TransactSql.ScriptDom.dll","C:\Program Files (x86)\Microsoft SQL Server Management Studio*\Common7\IDE\Extensions\Application\Microsoft.SqlServer.TransactSql.ScriptDom.dll","C:\Program Files\Microsoft SQL Server\*\DAC\bin\Microsoft.SqlServer.TransactSql.ScriptDom.dll" -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $dll) { Write-Output "SQL-PARSE: ERROR ScriptDom.dll not found"; exit 2 }
Add-Type -Path $dll.FullName
$files = Get-ChildItem -Path $Path -Recurse -Filter *.sql | Sort-Object FullName
$bad = 0
foreach ($f in $files) {
    $parser = New-Object Microsoft.SqlServer.TransactSql.ScriptDom.TSql160Parser($true)
    $reader = New-Object System.IO.StreamReader($f.FullName, [System.Text.Encoding]::UTF8)
    $errs = $null
    try { $null = $parser.Parse($reader, [ref]$errs) } finally { $reader.Close() }
    if ($errs -and $errs.Count -gt 0) {
        $bad++
        foreach ($e in $errs) { Write-Output ("FAIL {0}:{1}:{2} {3}" -f $f.Name, $e.Line, $e.Column, $e.Message) }
    } else { Write-Output ("ok   {0}" -f $f.Name) }
}
if ($bad -gt 0) { Write-Output ("SQL-PARSE: FAIL {0}/{1} files with errors" -f $bad, $files.Count); exit 1 }
Write-Output ("SQL-PARSE: PASS {0}/{0} files" -f $files.Count)
