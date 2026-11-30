# W1 (spec v0.2, seção 7): o instalador NSIS por usuário numa conta PADRÃO do Windows, sem UAC; desinstalar e reinstalar
# não apaga o Pessoal. Roda no CI do Windows (máquina descartável). A conta de teste nasce com espaço e acento no nome
# (a parte do W7 do perfil): o instalador e o app moram em C:\Users\<nome com acento>\AppData\Local.
#
#   pwsh scripts/windows/w1-instalar.ps1 -Instalador <caminho do .exe>
#
# Nada aqui é segredo: a senha da conta de teste nasce aleatória a cada rodada e morre com a máquina.
param([Parameter(Mandatory = $true)][string]$Instalador)
$ErrorActionPreference = 'Stop'
$Instalador = (Resolve-Path $Instalador).Path
# A conta padrão não lê a pasta de trabalho do runner: o instalador vai para a pasta pública, como um download.
$publico = 'C:\Users\Public\Tenancy-instalador.exe'
Copy-Item $Instalador $publico -Force
$Instalador = $publico

function Passo([string]$t) { Write-Host "== $t" }
function Falha([string]$t) { Write-Host "W1 FALHOU: $t"; exit 1 }

# A base: o mesmo instalador pela conta do runner, para separar o que é da conta padrão do que é do instalador.
$inicio = Get-Date
$p = Start-Process -FilePath $Instalador -ArgumentList '/S' -Wait -PassThru
$base = Get-ChildItem -Path $env:LOCALAPPDATA -Recurse -Depth 2 -Filter '*.exe' -ErrorAction SilentlyContinue | Where-Object { $_.FullName -match 'Tenancy' }
Write-Host "== base (conta do runner): saiu com $($p.ExitCode) em $([math]::Round(((Get-Date) - $inicio).TotalSeconds, 1)) s; achou: $($base.FullName -join ', ')"
$des = $base | Where-Object { $_.Name -eq 'uninstall.exe' } | Select-Object -First 1
if ($des) { Start-Process -FilePath $des.FullName -ArgumentList '/S' -Wait | Out-Null; Start-Sleep 5 }

# A conta padrão (fora do grupo Administradores).
$nome = 'Lia Área'
# 14 caracteres: acima disso o net user pergunta (S/N) e o CI pararia esperando.
$senha = 'Aa1!' + [guid]::NewGuid().ToString('N').Substring(0, 10)
$seguro = ConvertTo-SecureString $senha -AsPlainText -Force
# O net.exe recebe o nome em UTF-16 (sem a página de código do console) e põe a conta só no grupo Users.
& net.exe user $nome $senha /add /expires:never | Out-Null
if ($LASTEXITCODE -ne 0) { Falha "o net user saiu com $LASTEXITCODE" }
$admins = (& net.exe localgroup Administrators) -join "`n"
if ($admins -match [regex]::Escape($nome)) { Falha 'a conta de teste caiu nos Administradores' }
$cred = New-Object System.Management.Automation.PSCredential(".\$nome", $seguro)
Passo "conta padrão '$nome' criada (Users, fora dos Administradores)"

# Roda como a conta padrão, com o perfil dela, e espera. Sem UAC possível: se o instalador pedisse administrador,
# ele sairia com erro aqui, sem ninguém para clicar.
function ComoLia([string]$exe, [string[]]$argumentos) {
  # Pelo cmd da conta, que grava o código de saída de verdade num arquivo público (o ExitCode do Start-Process com
  # outra conta nem sempre chega).
  $codigo = 'C:\Users\Public\w1-codigo.txt'
  Remove-Item $codigo -ErrorAction SilentlyContinue
  $linha = '/c ""' + $exe + '" ' + ($argumentos -join ' ') + ' & echo !errorlevel! > "' + $codigo + '""'
  $inicio = Get-Date
  Start-Process -FilePath 'cmd.exe' -ArgumentList @('/v:on', $linha) -Credential $cred -LoadUserProfile -Wait -WindowStyle Hidden -WorkingDirectory 'C:\Users\Public'
  $segundos = [math]::Round(((Get-Date) - $inicio).TotalSeconds, 1)
  $lido = if (Test-Path $codigo) { (Get-Content $codigo -Raw).Trim() } else { 'sem código' }
  Write-Host "   ($([IO.Path]::GetFileName($exe)) $($argumentos -join ' '): saiu com $lido em $segundos s)"
  if ($lido -match '^\d+$') { return [int]$lido }
  return -1
}

# O perfil da conta nasce no primeiro processo dela.
ComoLia 'cmd.exe' @('/c', 'exit 0') | Out-Null
$perfil = (Get-CimInstance Win32_UserProfile | Where-Object { $_.LocalPath -like '*\Lia*' } | Select-Object -First 1).LocalPath
if (-not $perfil) { Falha 'o perfil da conta de teste não nasceu' }
Passo "perfil em '$perfil'"
$local = Join-Path $perfil 'AppData\Local'

function AcharOApp {
  Get-ChildItem -Path $local -Recurse -Filter '*.exe' -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -notmatch '^uninstall' -and $_.DirectoryName -match 'Tenancy' } | Select-Object -First 1
}

Passo 'instalar (silencioso, como a conta padrão)'
$codigo = ComoLia $Instalador @('/S')
if ($codigo -ne 0) { Falha "o instalador saiu com $codigo" }
$app = AcharOApp
if (-not $app) {
  # Onde ele foi parar: os perfis, Program Files e as chaves de desinstalar.
  Get-ChildItem -Path 'C:\Users\*\AppData\Local', 'C:\Program Files', 'C:\Program Files (x86)' -Recurse -Depth 3 -Filter '*.exe' -ErrorAction SilentlyContinue |
    Where-Object { $_.FullName -match 'Tenancy|novasce' } | ForEach-Object { Write-Host "achado: $($_.FullName)" }
  Get-ChildItem 'Registry::HKEY_USERS\*\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' -ErrorAction SilentlyContinue |
    Where-Object { $_.PSChildName -match 'Tenancy' } | ForEach-Object { Write-Host "chave: $($_.Name)" }
  Get-Process | Where-Object { $_.Name -match 'Tenancy|novasce|setup' } | ForEach-Object { Write-Host "processo: $($_.Name) $($_.Id)" }
  Falha "o app não apareceu em $local"
}
$pasta = $app.DirectoryName
Passo "instalado em '$pasta' ($([math]::Round($app.Length / 1MB, 1)) MB)"
if (-not (Test-Path (Join-Path $pasta 'uninstall.exe'))) { Falha 'sem o desinstalador' }
if (Test-Path 'C:\Program Files\Tenancy') { Falha 'instalou em Program Files (pediria administrador)' }

# O Pessoal e um dado do app, como a pessoa teria.
$pessoal = Join-Path $perfil 'Novasce\Pessoal'
New-Item -ItemType Directory -Force -Path (Join-Path $pessoal 'Diário') | Out-Null
Set-Content -Path (Join-Path $pessoal 'Diário\2026-10-23.md') -Value '# Sexta-feira, 23 de outubro' -Encoding utf8
$antes = (Get-FileHash (Join-Path $pessoal 'Diário\2026-10-23.md')).Hash

Passo 'desinstalar (silencioso)'
$codigo = ComoLia (Join-Path $pasta 'uninstall.exe') @('/S')
# O desinstalador do NSIS se copia para a pasta temporária e sai na hora: espera o app sumir.
$ate = (Get-Date).AddSeconds(60)
while ((Test-Path $app.FullName) -and (Get-Date) -lt $ate) { Start-Sleep -Milliseconds 500 }
if (Test-Path $app.FullName) { Falha 'o desinstalador não tirou o app' }
if (-not (Test-Path (Join-Path $pessoal 'Diário\2026-10-23.md'))) { Falha 'desinstalar apagou o Pessoal' }
Passo 'desinstalado; o Pessoal ficou'

Passo 'reinstalar'
$codigo = ComoLia $Instalador @('/S')
if ($codigo -ne 0) { Falha "o instalador saiu com $codigo na volta" }
if (-not (AcharOApp)) { Falha 'o app não voltou' }
$depois = (Get-FileHash (Join-Path $pessoal 'Diário\2026-10-23.md')).Hash
if ($antes -ne $depois) { Falha 'o Pessoal mudou na reinstalação' }

Write-Host "W1: instalado, desinstalado e reinstalado pela conta padrão '$nome', sem administrador; o Pessoal ficou igual"
