# A atualização no Windows, com o instalador de verdade: a versão instalada acha a nova, baixa, confere a
# assinatura e troca; o pacote adulterado e a versão menor não entram. Roda no CI (máquina descartável).
#
#   pwsh scripts/windows/atualizar.ps1 -Instalador <caminho do .exe da versão de agora>
#
# Quem procura e baixa é o examples/atualizar.rs, com as mesmas mãos do app. O que fica com a pessoa: a faixa, o
# clique e o SmartScreen. Nada aqui é segredo: a chave nasce aqui, assina a versão de mentira e é apagada no fim.
param([Parameter(Mandatory = $true)][string]$Instalador, [int]$Porta = 8765)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $false
$Instalador = (Resolve-Path $Instalador).Path
$raiz = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
$pasta = Join-Path ([IO.Path]::GetTempPath()) ('atualizar-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $pasta | Out-Null
$servidor = $null

function Passo([string]$t) { Write-Host "== $t" }
function Conferir([bool]$certo, [string]$t) { if (-not $certo) { throw "ATUALIZAR FALHOU: $t" } }
function Instalada {
  (Get-ChildItem 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall' | Where-Object { $_.PSChildName -match '^Tenancy$' } | Get-ItemProperty).DisplayVersion
}
function Procurar([string[]]$mais = @()) {
  & (Join-Path $raiz 'target\debug\examples\atualizar.exe') "http://127.0.0.1:$Porta/latest.json" $env:TENANCY_ATUALIZAR_CHAVE @mais | Out-Host
  return $LASTEXITCODE
}

try {
  Set-Location $raiz
  $agora = (Get-Content apps/tenancy/src-tauri/tauri.conf.json -Raw | ConvertFrom-Json).version
  $v = [version]$agora
  $nova = "$($v.Major).$($v.Minor).$($v.Build + 1)"

  Passo "a chave descartável e a versão $nova"
  $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD = [guid]::NewGuid().ToString('N')
  # A CLI escreve a chave também na saída: não vai para o registro do CI.
  & npx tauri signer generate --ci -p $env:TAURI_SIGNING_PRIVATE_KEY_PASSWORD -w "$pasta\chave" *> $null
  Conferir ($LASTEXITCODE -eq 0) 'a chave não nasceu'
  $env:TAURI_SIGNING_PRIVATE_KEY = "$pasta\chave"
  $env:TENANCY_ATUALIZAR_CHAVE = (Get-Content "$pasta\chave.pub" -Raw).Trim()
  @{ version = $nova; bundle = @{ createUpdaterArtifacts = $true }; plugins = @{ updater = @{ pubkey = $env:TENANCY_ATUALIZAR_CHAVE } } } |
    ConvertTo-Json -Depth 5 | Set-Content "$pasta\nova.json" -Encoding utf8NoBOM
  Push-Location apps/tenancy
  & npx tauri build --ci --bundles nsis --config "$pasta\nova.json"
  $codigo = $LASTEXITCODE
  Pop-Location
  Conferir ($codigo -eq 0) 'a versão nova não montou'
  New-Item -ItemType Directory -Path "$pasta\site" | Out-Null
  # Sai da pasta do instalador: o artefato do CI continua só com a versão de agora.
  Get-ChildItem target/release/bundle/nsis/*.exe | Where-Object { $_.FullName -ne $Instalador } | Move-Item -Destination "$pasta\site\nova.exe"
  Get-ChildItem target/release/bundle/nsis/*.sig | Where-Object { $_.Name -match [regex]::Escape($nova) } | Move-Item -Destination "$pasta\site\nova.exe.sig"
  & node scripts/publicar/latest-json.mjs "$pasta\site\nova.exe" $nova "http://127.0.0.1:$Porta/nova.exe" "$pasta\site\latest.json"
  Conferir ($LASTEXITCODE -eq 0) 'o latest.json não saiu'

  Passo 'a prova, com as mãos do app'
  & cargo build --locked -p tenancy --example atualizar
  Conferir ($LASTEXITCODE -eq 0) 'a prova não montou'
  $servidor = Start-Process python -ArgumentList '-m', 'http.server', $Porta, '--bind', '127.0.0.1', '--directory', "$pasta\site" -PassThru -WindowStyle Hidden
  $ate = (Get-Date).AddSeconds(30)
  while (-not (Test-NetConnection 127.0.0.1 -Port $Porta -InformationLevel Quiet -WarningAction SilentlyContinue)) {
    Conferir ((Get-Date) -lt $ate) 'o servidor não abriu'
    Start-Sleep -Milliseconds 300
  }

  Start-Process -FilePath $Instalador -ArgumentList '/S' -Wait
  Conferir ((Instalada) -eq $agora) "instalada a $(Instalada), esperada a $agora"

  Passo 'o pacote adulterado'
  Copy-Item "$pasta\site\nova.exe" "$pasta\boa.exe"
  $bytes = [IO.File]::ReadAllBytes("$pasta\site\nova.exe")
  $bytes[$bytes.Length - 1] = $bytes[$bytes.Length - 1] -bxor 1
  [IO.File]::WriteAllBytes("$pasta\site\nova.exe", $bytes)
  Conferir ((Procurar '--instalar') -eq 3) 'o pacote adulterado não foi recusado'
  Conferir ((Instalada) -eq $agora) 'o pacote adulterado entrou'
  Copy-Item "$pasta\boa.exe" "$pasta\site\nova.exe" -Force

  Passo 'a versão menor'
  $bom = Get-Content "$pasta\site\latest.json" -Raw
  Set-Content "$pasta\site\latest.json" ($bom -replace [regex]::Escape("`"version`": `"$nova`""), '"version": "0.0.1"') -Encoding utf8NoBOM
  Conferir ((Procurar '--instalar') -eq 0) 'a versão menor não foi tratada como em dia'
  Conferir ((Instalada) -eq $agora) 'o app desceu de versão'
  Set-Content "$pasta\site\latest.json" $bom -Encoding utf8NoBOM

  Passo 'a versão nova'
  Conferir ((Procurar '--instalar') -eq 0) 'a versão nova não entrou'
  # O instalador roda depois que a prova saiu.
  $ate = (Get-Date).AddSeconds(120)
  while ((Instalada) -ne $nova -and (Get-Date) -lt $ate) { Start-Sleep -Seconds 1 }
  Conferir ((Instalada) -eq $nova) "ficou a $(Instalada), esperada a $nova"
  Write-Host "ATUALIZAR: da $agora para a $nova pelo atualizador; o adulterado foi recusado e a versão menor não entrou"
}
finally {
  if ($servidor) { Stop-Process -Id $servidor.Id -Force -ErrorAction SilentlyContinue }
  Remove-Item $pasta -Recurse -Force -ErrorAction SilentlyContinue
}
