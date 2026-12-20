# A tiny local web server, so the app works without installing anything.
# (Browsers block JS modules on file:// pages, which is why double-clicking
#  index.html shows a blank page.)
#
# Run it from this folder:   powershell -ExecutionPolicy Bypass -File serve.ps1
# Then open                  http://localhost:5500
# Stop it with Ctrl+C.

param([int]$Port = 5500, [switch]$Open)

$root = $PSScriptRoot
$types = @{
  '.html' = 'text/html; charset=utf-8'; '.css' = 'text/css; charset=utf-8'
  '.js' = 'text/javascript; charset=utf-8'; '.json' = 'application/json'
  '.svg' = 'image/svg+xml'; '.png' = 'image/png'; '.ico' = 'image/x-icon'
  '.webmanifest' = 'application/manifest+json'
}

$listener = [System.Net.HttpListener]::new()
$listener.Prefixes.Add("http://localhost:$Port/")
$url = "http://localhost:$Port/"
try {
  $listener.Start()
} catch {
  # Port already taken: most likely the tracker is already running, so just open it.
  Write-Host "Port $Port is already in use. Opening $url (it's probably already running)."
  if ($Open) { Start-Process $url }
  exit
}
Write-Host "Habit Tracker running at $url"
Write-Host "Keep this window open while you use it. Close it (or press Ctrl+C) to stop."
if ($Open) { Start-Process $url }

try {
  while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    try {
      $path = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath).TrimStart('/')
      if ($path -eq '' -or $path.EndsWith('/')) { $path += 'index.html' } # folders serve their index.html
      $file = [IO.Path]::GetFullPath((Join-Path $root $path))

      if ($file.StartsWith($root) -and (Test-Path $file -PathType Leaf)) {
        $bytes = [IO.File]::ReadAllBytes($file)
        $ext = [IO.Path]::GetExtension($file).ToLower()
        $ctx.Response.ContentType = if ($types[$ext]) { $types[$ext] } else { 'application/octet-stream' }
        $ctx.Response.Headers.Add('Cache-Control', 'no-cache')
        $ctx.Response.ContentLength64 = $bytes.Length
        if ($ctx.Request.HttpMethod -ne 'HEAD') { $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length) }
      } else {
        $ctx.Response.StatusCode = 404
      }
    } catch {
      Write-Host "Request failed: $_"
    } finally {
      $ctx.Response.Close()
    }
  }
} finally {
  $listener.Stop()
}
