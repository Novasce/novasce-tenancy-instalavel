# W1 (spec v0.2, seção 7): o instalador NSIS por usuário, sem UAC; desinstalar e reinstalar não apaga o Pessoal.
# Roda no CI do Windows (máquina descartável).
#
#   pwsh scripts/windows/w1-instalar.ps1 -Instalador <caminho do .exe>
#
# Parte 1 (decide o portão), pela conta do runner: instala em silêncio no AppData\Local dela, só com chave em HKCU,
# com o manifesto que não pede administrador (asInvoker), e o Pessoal fica igual depois de desinstalar e reinstalar.
# Parte 2 (decide também), por uma conta padrão com espaço e acento no nome, criada aqui: o instalador põe o app no
# AppData\Local dela. O Start-Process com outra conta herda o ambiente do runner: o dela é posto à mão. A prova com a
# tela e o SmartScreen continua sendo da pessoa.
# Nada aqui é segredo: a senha da conta de teste nasce aleatória a cada rodada e morre com a máquina.
param([Parameter(Mandatory = $true)][string]$Instalador)
$ErrorActionPreference = 'Stop'
$Instalador = (Resolve-Path $Instalador).Path

function Passo([string]$t) { Write-Host "== $t" }
function Falha([string]$t) { Write-Host "W1 FALHOU: $t"; exit 1 }

function AcharOApp([string]$local) {
  Get-ChildItem -Path $local -Recurse -Depth 2 -Filter '*.exe' -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -notmatch '^uninstall' -and $_.DirectoryName -match 'Tenancy' } | Select-Object -First 1
}

# ---------- Parte 1: decide ----------
$bytes = [IO.File]::ReadAllBytes($Instalador)
$texto = [Text.Encoding]::UTF8.GetString($bytes)
if ($texto -notmatch 'requestedExecutionLevel\s+level="asInvoker"') { Falha 'o manifesto do instalador não diz asInvoker (pediria administrador)' }
Passo "manifesto do instalador: asInvoker ($([math]::Round($bytes.Length / 1MB, 1)) MB)"

$inicio = Get-Date
$p = Start-Process -FilePath $Instalador -ArgumentList '/S' -Wait -PassThru
if ($p.ExitCode -ne 0) { Falha "o instalador saiu com $($p.ExitCode)" }
$app = AcharOApp $env:LOCALAPPDATA
if (-not $app) { Falha "o app não apareceu em $env:LOCALAPPDATA" }
$pasta = $app.DirectoryName
Passo "instalado em '$pasta' em $([math]::Round(((Get-Date) - $inicio).TotalSeconds, 1)) s ($([math]::Round($app.Length / 1MB, 1)) MB)"
if (Test-Path 'C:\Program Files\Tenancy') { Falha 'instalou em Program Files' }
$hkcu = Get-ChildItem 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall' | Where-Object { $_.PSChildName -match 'Tenancy' }
$hklm = Get-ChildItem 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall', 'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall' -ErrorAction SilentlyContinue | Where-Object { $_.PSChildName -match 'Tenancy' }
if (-not $hkcu) { Falha 'sem a chave de desinstalar em HKCU' }
if ($hklm) { Falha "chave em HKLM: $($hklm.Name)" }
Passo "desinstalar registrado só em HKCU ($($hkcu.PSChildName))"

$pessoal = Join-Path $env:USERPROFILE 'Novasce\Pessoal'
New-Item -ItemType Directory -Force -Path (Join-Path $pessoal 'Diário') | Out-Null
Set-Content -Path (Join-Path $pessoal 'Diário\2026-10-23.md') -Value '# Sexta-feira, 23 de outubro' -Encoding utf8
$antes = (Get-FileHash (Join-Path $pessoal 'Diário\2026-10-23.md')).Hash

Start-Process -FilePath (Join-Path $pasta 'uninstall.exe') -ArgumentList '/S' -Wait | Out-Null
# O desinstalador do NSIS se copia para a pasta temporária e sai na hora: espera o app sumir.
$ate = (Get-Date).AddSeconds(60)
while ((Test-Path $app.FullName) -and (Get-Date) -lt $ate) { Start-Sleep -Milliseconds 500 }
if (Test-Path $app.FullName) { Falha 'o desinstalador não tirou o app' }
if (-not (Test-Path (Join-Path $pessoal 'Diário\2026-10-23.md'))) { Falha 'desinstalar apagou o Pessoal' }
Passo 'desinstalado; o Pessoal ficou'

$p = Start-Process -FilePath $Instalador -ArgumentList '/S' -Wait -PassThru
if ($p.ExitCode -ne 0 -or -not (AcharOApp $env:LOCALAPPDATA)) { Falha 'a reinstalação não voltou o app' }
if ($antes -ne (Get-FileHash (Join-Path $pessoal 'Diário\2026-10-23.md')).Hash) { Falha 'o Pessoal mudou na reinstalação' }
Write-Host "W1: instalado no AppData\Local sem administrador (asInvoker, só HKCU), desinstalado e reinstalado; o Pessoal ficou igual"

# ---------- Parte 2: a conta padrão ----------
try {
  $nome = 'Lia Área'
  # 14 caracteres: acima disso o net user pergunta (S/N) e o CI pararia esperando.
  $senha = 'Aa1!' + [guid]::NewGuid().ToString('N').Substring(0, 10)
  & net.exe user $nome $senha /add /expires:never | Out-Null
  $cred = New-Object System.Management.Automation.PSCredential(".\$nome", (ConvertTo-SecureString $senha -AsPlainText -Force))
  Copy-Item $Instalador 'C:\Users\Public\Tenancy-instalador.exe' -Force
  # O Start-Process com outra conta herda o ambiente do runner (o LOCALAPPDATA dele: "Access is denied"). O perfil
  # nasce no primeiro processo; depois, o ambiente da conta é posto à mão antes do instalador.
  Start-Process -FilePath 'cmd.exe' -ArgumentList '/c exit 0' -Credential $cred -LoadUserProfile -Wait -WindowStyle Hidden -WorkingDirectory 'C:\Users\Public'
  $perfil = (Get-CimInstance Win32_UserProfile | Where-Object { $_.LocalPath -like '*\Lia*' } | Select-Object -First 1).LocalPath
  $saida = 'C:\Users\Public\w1-conta-padrao.txt'
  $amb = 'set "USERPROFILE=' + $perfil + '" & set "LOCALAPPDATA=' + $perfil + '\AppData\Local" & set "APPDATA=' + $perfil + '\AppData\Roaming" & set "TEMP=' + $perfil + '\AppData\Local\Temp" & set "TMP=' + $perfil + '\AppData\Local\Temp"'
  $linha = '/c "(' + $amb + ' & echo LOCALAPPDATA=!LOCALAPPDATA! & "C:\Users\Public\Tenancy-instalador.exe" /S & echo codigo=!errorlevel! & dir /b "!LOCALAPPDATA!\Tenancy") > "' + $saida + '" 2>&1"'
  Start-Process -FilePath 'cmd.exe' -ArgumentList @('/v:on', $linha) -Credential $cred -LoadUserProfile -Wait -WindowStyle Hidden -WorkingDirectory 'C:\Users\Public'
  $admins = (& net.exe localgroup Administrators) -join ' '
  Write-Host "   perfil: $perfil; nos Administradores: $($admins -match [regex]::Escape($nome))"
  $achado = Get-ChildItem -Path "$perfil\AppData\Local\Tenancy" -Filter '*.exe' -ErrorAction SilentlyContinue | Where-Object { $_.Name -notmatch '^uninstall' }
  Write-Host "   app da conta padrão: $(if ($achado) { $achado.FullName } else { 'não instalou' })"
  if ($admins -match [regex]::Escape($nome)) { Falha 'a conta de teste caiu nos Administradores' }
  if (-not $achado) { Falha "a conta padrão não instalou em $perfil\AppData\Local" }
  Write-Host "W1 (conta padrão '$nome'): instalou sem administrador; o que o cmd dela viu:"
  if (Test-Path $saida) { Get-Content $saida | ForEach-Object { Write-Host "   $_" } } else { Write-Host '   sem saída' }
} catch {
  Falha "conta padrão: $($_.Exception.Message)"
}
exit 0
