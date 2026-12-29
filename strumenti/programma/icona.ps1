# Disegna icona.ico (quadrato verde con "AX"), in piu' misure.
param([string]$Uscita)
Add-Type -AssemblyName System.Drawing
$png = foreach ($d in 16, 32, 48, 256) {
  $b = New-Object Drawing.Bitmap $d, $d; $g = [Drawing.Graphics]::FromImage($b); $g.SmoothingMode = 'AntiAlias'; $g.TextRenderingHint = 'AntiAliasGridFit'
  $r = [Math]::Max(2, $d * 0.22) * 2; $p = New-Object Drawing.Drawing2D.GraphicsPath
  $p.AddArc(0, 0, $r, $r, 180, 90); $p.AddArc($d - $r - 1, 0, $r, $r, 270, 90); $p.AddArc($d - $r - 1, $d - $r - 1, $r, $r, 0, 90); $p.AddArc(0, $d - $r - 1, $r, $r, 90, 90); $p.CloseFigure()
  $g.FillPath((New-Object Drawing.SolidBrush ([Drawing.Color]::FromArgb(31, 95, 91))), $p)
  $f = New-Object Drawing.Font 'Segoe UI', ($d * 0.42), ([Drawing.FontStyle]::Bold), ([Drawing.GraphicsUnit]::Pixel); $s = New-Object Drawing.StringFormat; $s.Alignment = 'Center'; $s.LineAlignment = 'Center'; $s.FormatFlags = 'NoWrap'
  $g.DrawString('AX', $f, [Drawing.Brushes]::White, (New-Object Drawing.RectangleF (-$d), 0, ($d * 3), $d), $s)
  $m = New-Object IO.MemoryStream; $b.Save($m, 'Png'); , @($d, $m.ToArray())
}
$o = New-Object IO.BinaryWriter ([IO.File]::Create($Uscita)); $o.Write([uint16]0); $o.Write([uint16]1); $o.Write([uint16]$png.Count); $pos = 6 + 16 * $png.Count
foreach ($i in $png) { $o.Write([byte]($i[0] % 256)); $o.Write([byte]($i[0] % 256)); $o.Write([uint16]0); $o.Write([uint16]1); $o.Write([uint16]32); $o.Write([uint32]$i[1].Length); $o.Write([uint32]$pos); $pos += $i[1].Length }
foreach ($i in $png) { $o.Write([byte[]]$i[1]) }; $o.Close()
