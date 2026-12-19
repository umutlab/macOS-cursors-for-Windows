$ErrorActionPreference = "Stop"
Add-Type @"
using System;
using System.Runtime.InteropServices;
public class CursorProbe {
  [DllImport("user32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
  public static extern IntPtr LoadImage(IntPtr h,string path,uint type,int x,int y,uint flags);
  [DllImport("user32.dll")] public static extern bool DestroyCursor(IntPtr h);
}
"@
$files = @(Get-ChildItem "$PSScriptRoot/../../UMT/*" -Include *.cur,*.ani)
if ($files.Count -ne 17) {throw "Expected 17 cursors"}
foreach ($f in $files) {
  foreach ($size in 32,48,64,96) {
    $h = [CursorProbe]::LoadImage([IntPtr]::Zero,$f.FullName,2,$size,$size,16)
    if ($h -eq [IntPtr]::Zero) {throw "$f at $size failed"}
    [void][CursorProbe]::DestroyCursor($h)
  }
}
"Windows loaded 17 cursors at four sizes."
$expected = 'Normal.cur Help.cur Working.ani Busy.ani Precision.cur Text.cur Pen.cur Unavailable.cur Vertical.cur Horizontal.cur NWSE.cur NESW.cur Move.cur Alternate.cur Link.cur Location.cur Person.cur'.Split(' ')
$inf = Get-Content "$PSScriptRoot/../../UMT/Install.inf"
$scheme = ($inf | Where-Object { $_ -like 'HKCU,*' }).Split('"')[-2]
$actual = $scheme.Split(',') | ForEach-Object { Split-Path $_ -Leaf }
if (($actual -join ',') -ne ($expected -join ',')) { throw 'Invalid scheme order' }
foreach ($name in $expected) {
  if ($name -notin $inf -or "$name=1" -notin $inf) {throw "Missing INF entry for $name"}
}
foreach ($f in ($files | Where-Object Extension -eq '.ani')) {
  $b = [IO.File]::ReadAllBytes($f.FullName)
  $frames = [BitConverter]::ToUInt32($b,24)
  if ($frames -ne 12 -or [BitConverter]::ToUInt32($b,48) -ne 4) {throw "Unexpected timing in $f"}
  $offset = 68
  for ($i=0; $i -lt $frames; $i++) {
    if ([Text.Encoding]::ASCII.GetString($b,$offset,4) -ne 'icon') {throw "Missing frame in $f"}
    $offset += 8 + [BitConverter]::ToUInt32($b,($offset+4))
  }
  if ($offset -ne $b.Length) {throw "Unexpected length in $f"}
}
"INF order, source lists and animation frames verified."

# Check visible height at half opacity, excluding transparent canvas padding.
$arrow = [IO.File]::ReadAllBytes("$PSScriptRoot/../../UMT/Normal.cur")
foreach ($i in 0..3) {
  $entry = 6 + 16*$i
  $width = $arrow[$entry]
  $pixels = [BitConverter]::ToUInt32($arrow,($entry+12)) + 40
  $height = 0
  for ($y=0; $y -lt $width; $y++) {
    for ($x=0; $x -lt $width; $x++) {
      if ($arrow[$pixels+4*($width*$y+$x)+3] -ge 128) { $height++; break }
    }
  }
  $target = @(16,25,33,50)[$i]
  if ([Math]::Abs($height-$target) -gt 1) {throw "Unexpected arrow height at $width px"}
  "Canvas $width px, visible arrow height $height px"
}
