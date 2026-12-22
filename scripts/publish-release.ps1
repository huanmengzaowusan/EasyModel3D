<#
.SYNOPSIS
    发布 EasyModel 3D 的 GitHub Release，并把 NSIS 安装包作为 Release 资产上传。

.DESCRIPTION
    安装包约 130 MB，超过 GitHub 仓库单文件 100 MB 上限，无法进入 Git 历史，
    因此通过 GitHub Releases 分发（Release 资产单文件上限 2 GB）。

    认证方式：复用 Windows 凭据管理器中已登录的 GitHub 凭据
    （Git Credential Manager），脚本不读取、不保存明文口令。

.PARAMETER Tag
    版本标签，例如 v1.1.0。标签不存在时自动创建，指向 origin/main。

.PARAMETER NotesFile
    Release 说明的 Markdown 文件路径。

.PARAMETER Installer
    安装包路径，默认取 release/ 目录下最新的 NSIS 安装包。

.EXAMPLE
    ./scripts/publish-release.ps1 -Tag v1.1.0
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$Tag,

    [string]$Name,

    [string]$NotesFile,

    [string]$Installer
)

$ErrorActionPreference = 'Stop'

$RepoOwner = 'huanmengzaowusan'
$RepoName = 'EasyModel3D'
$RepoFull = "$RepoOwner/$RepoName"
$ApiBase = "https://api.github.com/repos/$RepoFull"
$UploadBase = "https://uploads.github.com/repos/$RepoFull"

function Get-GitHubCredential {
    <#
        通过 Git Credential Manager 取得已登录账号的凭据。
        凭据由系统凭据管理器持有，脚本不落地任何明文。
    #>
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = 'git'
    $psi.Arguments = 'credential-manager get'
    $psi.RedirectStandardInput = $true
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.UseShellExecute = $false
    $psi.CreateNoWindow = $true

    $process = [System.Diagnostics.Process]::Start($psi)
    $process.StandardInput.WriteLine('protocol=https')
    $process.StandardInput.WriteLine('host=github.com')
    $process.StandardInput.WriteLine('')
    $process.StandardInput.Close()

    $stdout = $process.StandardOutput.ReadToEnd()
    $stderr = $process.StandardError.ReadToEnd()
    $process.WaitForExit()

    if ($process.ExitCode -ne 0) {
        throw "读取 GitHub 凭据失败：$stderr"
    }

    $token = $null
    $user = $null
    foreach ($line in ($stdout -split "?
")) {
        if ($line -like 'password=*') { $token = $line.Substring(9) }
        if ($line -like 'username=*') { $user = $line.Substring(9) }
    }
    if (-not $token) {
        throw '凭据管理器中没有找到 GitHub 凭据，请先执行一次 git push 完成登录。'
    }
    return [pscustomobject]@{ User = $user; Token = $token }
}

function Invoke-GitHubApi {
    param(
        [Parameter(Mandatory = $true)][ValidateSet('GET', 'POST', 'PATCH')][string]$Method,
        [Parameter(Mandatory = $true)][string]$Uri,
        [object]$Body,
        [string]$ContentType = 'application/json',
        [string]$UploadFile,
        [string]$UploadName
    )

    $headers = @{
        Authorization = "Bearer $($script:Credential.Token)"
        Accept        = 'application/vnd.github+json'
        'X-GitHub-Api-Version' = '2022-11-28'
        'User-Agent'  = 'EasyModel3D-Publisher'
    }

    $params = @{
        Method      = $Method
        Uri         = $Uri
        Headers     = $headers
        ErrorAction = 'Stop'
    }

    if ($UploadFile) {
        $params['ContentType'] = 'application/octet-stream'
        $params['InFile'] = $UploadFile
        $params['OutFile'] = $null
        $uri = "$UploadFile"
        $params['Uri'] = $Uri
        if ($UploadName) {
            $params['Uri'] = $Uri + '?name=' + [uri]::EscapeDataString($UploadName)
        }
    } elseif ($Body) {
        $params['ContentType'] = $ContentType
        $params['Body'] = ($Body | ConvertTo-Json -Depth 10)
    }

    $response = Invoke-WebRequest @params
    return $response
}

# ---------------------------------------------------------------------------

$script:Credential = Get-GitHubCredential
Write-Host "使用 GitHub 账号：$($script:Credential.User)"

if (-not $Installer) {
    $candidates = Get-ChildItem -Path (Join-Path $PSScriptRoot '..' 'release') -Filter 'EasyModel3D-Setup-*.exe' -File |
        Sort-Object LastWriteTime -Descending
    if (-not $candidates) {
        throw '未找到安装包，请先执行 npm run dist。'
    }
    $Installer = $candidates[0].FullName
}
$Installer = (Resolve-Path -LiteralPath $Installer).Path
$assetName = [System.IO.Path]::GetFileName($Installer)
$sizeMb = [math]::Round((Get-Item $Installer).Length / 1MB, 2)
Write-Host "安装包：$assetName ($sizeMb MB)"

if (-not $Name) { $Name = "EasyModel 3D $Tag" }

$body = @{
    tag_name         = $Tag
    name             = $Name
    body             = if ($NotesFile) { Get-Content -Raw -LiteralPath $NotesFile } else { "EasyModel 3D $Tag" }
    draft            = $false
    prerelease       = $false
    target_commitish = 'main'
}

# 标签已存在时更新 Release，否则先创建 Release（GitHub 会同时创建标签）。
try {
    $existing = Invoke-RestMethod -Method GET -Uri "$ApiBase/releases/tags/$Tag" -Headers @{
        Authorization = "Bearer $($script:Credential.Token)"
        Accept        = 'application/vnd.github+json'
        'User-Agent'  = 'EasyModel3D-Publisher'
    } -ErrorAction Stop
    Write-Host "Release 已存在（id=$($existing.id)），改为更新。"
    $release = Invoke-RestMethod -Method PATCH -Uri "$ApiBase/releases/$($existing.id)" -Headers @{
        Authorization = "Bearer $($script:Credential.Token)"
        Accept        = 'application/vnd.github+json'
        'User-Agent'  = 'EasyModel3D-Publisher'
    } -ContentType 'application/json' -Body ($body | ConvertTo-Json -Depth 10) -ErrorAction Stop
} catch {
    Write-Host '创建 Release…'
    $release = Invoke-RestMethod -Method POST -Uri "$ApiBase/releases" -Headers @{
        Authorization = "Bearer $($script:Credential.Token)"
        Accept        = 'application/vnd.github+json'
        'User-Agent'  = 'EasyModel3D-Publisher'
    } -ContentType 'application/json' -Body ($body | ConvertTo-Json -Depth 10) -ErrorAction Stop
}

Write-Host "Release 已就绪：$($release.html_url)"

# 已有同名资产时先删除，避免 422 冲突。
foreach ($asset in @($release.assets)) {
    if ($asset.name -eq $assetName) {
        Write-Host "删除同名旧资产：$assetName"
        Invoke-RestMethod -Method DELETE -Uri "$ApiBase/releases/assets/$($asset.id)" -Headers @{
            Authorization = "Bearer $($script:Credential.Token)"
            Accept        = 'application/vnd.github+json'
            'User-Agent'  = 'EasyModel3D-Publisher'
        } -ErrorAction Stop
    }
}

Write-Host "上传安装包（$sizeMb MB）…"
$uploadHeaders = @{
    Authorization = "Bearer $($script:Credential.Token)"
    Accept        = 'application/vnd.github+json'
    'X-GitHub-Api-Version' = '2022-11-28'
    'User-Agent'  = 'EasyModel3D-Publisher'
}

$uploadUri = "$UploadBase/releases/$($release.id)/assets?name=$([uri]::EscapeDataString($assetName))"
$uploaded = Invoke-RestMethod -Method POST -Uri $uploadUri -Headers $uploadHeaders -ContentType 'application/octet-stream' -InFile $Installer -ErrorAction Stop

Write-Host "上传完成：$($uploaded.browser_download_url)"
Write-Host "大小：$([math]::Round($uploaded.size / 1MB, 2)) MB"
Write-Host "SHA-256：$((Get-FileHash -LiteralPath $Installer -Algorithm SHA256).Hash)"
