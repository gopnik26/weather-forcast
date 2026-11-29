$ErrorActionPreference = "Stop"
[System.Net.ServicePointManager]::SecurityProtocol = [System.Net.SecurityProtocolType]::Tls12

$apiKey = $env:WEATHERAPI_KEY
if ([string]::IsNullOrWhiteSpace($apiKey)) {
    $secureKey = Read-Host "Enter your WeatherAPI key (input is hidden)" -AsSecureString
    $keyPointer = [IntPtr]::Zero
    try {
        $keyPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureKey)
        $apiKey = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($keyPointer)
    }
    finally {
        if ($keyPointer -ne [IntPtr]::Zero) {
            [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($keyPointer)
        }
    }
}

if ([string]::IsNullOrWhiteSpace($apiKey)) {
    throw "A WeatherAPI key is required."
}

$root = [System.IO.Path]::GetFullPath($PSScriptRoot).TrimEnd('\') + '\'
$mimeTypes = @{
    ".html" = "text/html; charset=utf-8"
    ".css"  = "text/css; charset=utf-8"
    ".js"   = "text/javascript; charset=utf-8"
    ".svg"  = "image/svg+xml"
    ".png"  = "image/png"
    ".jpg"  = "image/jpeg"
    ".jpeg" = "image/jpeg"
    ".webp" = "image/webp"
    ".gif"  = "image/gif"
    ".ico"  = "image/x-icon"
    ".woff" = "font/woff"
    ".woff2" = "font/woff2"
}

function Write-HttpResponse {
    param(
        [System.IO.Stream]$Stream,
        [int]$Status,
        [string]$Reason,
        [string]$ContentType,
        [byte[]]$Body
    )

    $header = "HTTP/1.1 $Status $Reason`r`n" +
        "Content-Type: $ContentType`r`n" +
        "Content-Length: $($Body.Length)`r`n" +
        "Connection: close`r`n" +
        "Cache-Control: no-store`r`n" +
        "X-Content-Type-Options: nosniff`r`n`r`n"
    $headerBytes = [System.Text.Encoding]::ASCII.GetBytes($header)
    $Stream.Write($headerBytes, 0, $headerBytes.Length)
    if ($Body.Length -gt 0) {
        $Stream.Write($Body, 0, $Body.Length)
    }
    $Stream.Flush()
}

function Write-JsonResponse {
    param(
        [System.IO.Stream]$Stream,
        [int]$Status,
        [string]$Reason,
        [object]$Value
    )

    $json = ConvertTo-Json -InputObject $Value -Depth 20 -Compress
    $body = [System.Text.Encoding]::UTF8.GetBytes($json)
    Write-HttpResponse -Stream $Stream -Status $Status -Reason $Reason `
        -ContentType "application/json; charset=utf-8" -Body $body
}

$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, 8001)
$listener.Start()
Write-Host "Weather dashboard: http://127.0.0.1:8001/"
Write-Host "Press Ctrl+C to stop the local server."

try {
    while ($true) {
        $client = $listener.AcceptTcpClient()
        try {
            $stream = $client.GetStream()
            $reader = [System.IO.StreamReader]::new(
                $stream,
                [System.Text.Encoding]::ASCII,
                $false,
                1024,
                $true
            )
            $requestLine = $reader.ReadLine()
            if ([string]::IsNullOrWhiteSpace($requestLine)) {
                continue
            }

            $requestParts = $requestLine -split ' '
            if ($requestParts.Length -ne 3 -or $requestParts[2] -notmatch '^HTTP/1\.[01]$') {
                $body = [System.Text.Encoding]::UTF8.GetBytes("Bad request.")
                Write-HttpResponse -Stream $stream -Status 400 -Reason "Bad Request" `
                    -ContentType "text/plain; charset=utf-8" -Body $body
                continue
            }

            while ($true) {
                $headerLine = $reader.ReadLine()
                if ([string]::IsNullOrEmpty($headerLine)) { break }
            }

            if ($requestParts[0] -ne "GET") {
                $body = [System.Text.Encoding]::UTF8.GetBytes("Only GET requests are supported.")
                Write-HttpResponse -Stream $stream -Status 405 -Reason "Method Not Allowed" `
                    -ContentType "text/plain; charset=utf-8" -Body $body
                continue
            }

            $requestUri = [Uri]::new("http://127.0.0.1$($requestParts[1])")
            if ($requestUri.AbsolutePath -eq "/api/health") {
                Write-JsonResponse -Stream $stream -Status 200 -Reason "OK" -Value @{ status = "ok" }
                continue
            }

            if ($requestUri.AbsolutePath -eq "/api/weather") {
                $city = "Kyiv"
                foreach ($part in $requestUri.Query.TrimStart('?').Split('&')) {
                    if ([string]::IsNullOrEmpty($part)) { continue }
                    $pair = $part.Split('=', 2)
                    $name = [Uri]::UnescapeDataString($pair[0].Replace('+', ' '))
                    if ($name -eq "city" -and $pair.Length -gt 1) {
                        $city = [Uri]::UnescapeDataString($pair[1].Replace('+', ' '))
                    }
                }

                if ([string]::IsNullOrWhiteSpace($city) -or $city.Length -gt 100 -or $city -match '[\r\n]') {
                    Write-JsonResponse -Stream $stream -Status 400 -Reason "Bad Request" `
                        -Value @{ error = "Enter a valid city or location." }
                    continue
                }

                $escapedKey = [Uri]::EscapeDataString($apiKey)
                $escapedCity = [Uri]::EscapeDataString($city)
                $weatherUri = "https://api.weatherapi.com/v1/forecast.json?key=$escapedKey&q=$escapedCity&days=7&aqi=yes&alerts=no"
                try {
                    $weather = Invoke-RestMethod -Uri $weatherUri -Method Get -TimeoutSec 20 `
                        -UseBasicParsing -ErrorAction Stop
                    Write-JsonResponse -Stream $stream -Status 200 -Reason "OK" -Value $weather
                }
                catch {
                    $errorMessage = $_.Exception.Message
                    if ($_.ErrorDetails -and $_.ErrorDetails.Message) {
                        $providerError = $_.ErrorDetails.Message | ConvertFrom-Json -ErrorAction SilentlyContinue
                        if ($providerError -and $providerError.error -and $providerError.error.message) {
                            $errorMessage = "WeatherAPI error $($providerError.error.code): $($providerError.error.message)"
                        }
                    }
                    if ([string]::IsNullOrWhiteSpace($errorMessage)) {
                        $errorMessage = "WeatherAPI request failed. Check the API key, location, account plan, and network."
                    }
                    Write-Host "WeatherAPI request failed: $errorMessage"
                    Write-JsonResponse -Stream $stream -Status 502 -Reason "Bad Gateway" `
                        -Value @{ error = $errorMessage }
                }
                continue
            }

            $relativePath = [Uri]::UnescapeDataString($requestUri.AbsolutePath.TrimStart('/'))
            if ([string]::IsNullOrWhiteSpace($relativePath)) {
                $relativePath = "index.html"
            }
            $relativePath = $relativePath.Replace('/', '\')
            $filePath = [System.IO.Path]::GetFullPath([System.IO.Path]::Combine($root, $relativePath))
            if (-not $filePath.StartsWith($root, [System.StringComparison]::OrdinalIgnoreCase)) {
                $body = [System.Text.Encoding]::UTF8.GetBytes("Not found.")
                Write-HttpResponse -Stream $stream -Status 404 -Reason "Not Found" `
                    -ContentType "text/plain; charset=utf-8" -Body $body
                continue
            }

            $extension = [System.IO.Path]::GetExtension($filePath).ToLowerInvariant()
            if (-not $mimeTypes.ContainsKey($extension) -or -not [System.IO.File]::Exists($filePath)) {
                $body = [System.Text.Encoding]::UTF8.GetBytes("Not found.")
                Write-HttpResponse -Stream $stream -Status 404 -Reason "Not Found" `
                    -ContentType "text/plain; charset=utf-8" -Body $body
                continue
            }

            $body = [System.IO.File]::ReadAllBytes($filePath)
            Write-HttpResponse -Stream $stream -Status 200 -Reason "OK" `
                -ContentType $mimeTypes[$extension] -Body $body
        }
        catch {
            try {
                $body = [System.Text.Encoding]::UTF8.GetBytes("The local server could not process this request.")
                Write-HttpResponse -Stream $client.GetStream() -Status 500 -Reason "Internal Server Error" `
                    -ContentType "text/plain; charset=utf-8" -Body $body
            }
            catch {
                Write-Host "A request failed before a response could be sent."
            }
        }
        finally {
            $client.Close()
        }
    }
}
finally {
    $listener.Stop()
}
