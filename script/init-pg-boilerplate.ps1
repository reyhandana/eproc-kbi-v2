# Bootstrap PostgreSQL untuk FW-Integra boilerplate (multi-app di satu host).
# Requires: psql in PATH, PostgreSQL superuser access.
#
# Interactive:
#   .\scripts\init-pg-boilerplate.ps1
#
# Non-interactive:
#   .\scripts\init-pg-boilerplate.ps1 -PgHost 127.0.0.1 -PgPort 5432 -DbName acme_app -DbUser acme_node -DbPassword 'Secret1!' -DbSchema acme_core -Yes

[CmdletBinding()]
param(
    [string]$DbName,
    [string]$DbUser,
    [string]$DbPassword,
    [string]$DbSchema,
    [string]$PgHost,
    [int]$PgPort = 0,
    [string]$PgSuperuser = $(if ($env:PG_SUPERUSER) { $env:PG_SUPERUSER } else { 'postgres' }),
    [switch]$SkipEnv,
    [switch]$AddSchemaOnly,
    [switch]$Yes,
    [switch]$DryRun
)

$ErrorActionPreference = 'Stop'

$Root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$Sql000 = Join-Path $Root 'docs/database/script/000_init_pg_schema.sql'
$SnapshotStructure = Join-Path $Root 'docs/database/fw26-postgres-structure.sql'
$SnapshotData = Join-Path $Root 'docs/database/fw26-postgres-data.sql'
$EnvFile = Join-Path $Root 'apps/api/.env'
$EnvExample = Join-Path $Root 'apps/api/.env.example'
$RootEnvFile = Join-Path $Root '.env'
$RootEnvExample = Join-Path $Root '.env.example'
$SnapshotSchema = 'itgfw_nodejs'

function Test-PgPortValue {
    param([int]$Value)
    if ($Value -lt 1 -or $Value -gt 65535) {
        throw "PostgreSQL port tidak valid ($Value). Gunakan 1–65535."
    }
}

function Test-PgIdentifier {
    param([string]$Label, [string]$Value)
    if ($Value -notmatch '^[a-zA-Z_][a-zA-Z0-9_]*$') {
        throw "${Label} tidak valid (${Value}). Gunakan identifier PostgreSQL."
    }
    if ($Value.Length -gt 63) {
        throw "${Label} terlalu panjang (max 63)."
    }
}

function Escape-PsqlSingleQuoted {
    param([string]$Text)
    return "'" + ($Text -replace "'", "''") + "'"
}

function Update-EnvVar {
    param([string]$Key, [string]$Value, [string]$File)
    $quoted = Escape-PsqlSingleQuoted $Value
    $line = "${Key}=${quoted}"
    if (Test-Path $File) {
        $content = Get-Content -Path $File -Raw
        if ($content -match "(?m)^${Key}=") {
            $content = $content -replace "(?m)^${Key}=.*", $line
        } else {
            $content = $content.TrimEnd() + "`n${line}`n"
        }
        Set-Content -Path $File -Value $content -NoNewline
    } else {
        Set-Content -Path $File -Value $line
    }
}

function Invoke-PsqlSuper {
    param([string]$Database, [string[]]$PsqlArgs)
    $env:PGPASSWORD = $script:PgSuperPassword
    & psql -h $PgHost -p $PgPort -U $PgSuperuser -d $Database -v ON_ERROR_STOP=1 @PsqlArgs
    if ($LASTEXITCODE -ne 0) { throw "psql gagal (exit $LASTEXITCODE)" }
}

function Invoke-PsqlApp {
    param([string[]]$PsqlArgs)
    $env:PGPASSWORD = $DbPassword
    & psql -h $PgHost -p $PgPort -U $DbUser -d $DbName -v ON_ERROR_STOP=1 @PsqlArgs
    if ($LASTEXITCODE -ne 0) { throw "psql gagal (exit $LASTEXITCODE)" }
}

function Test-DatabaseExists {
    $env:PGPASSWORD = $script:PgSuperPassword
    $q = Escape-PsqlSingleQuoted $DbName
    $result = & psql -h $PgHost -p $PgPort -U $PgSuperuser -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = $q" 2>$null
    if ($LASTEXITCODE -ne 0) { throw "psql gagal saat cek database" }
    return ($result.Trim() -eq '1')
}

function Test-SchemaExists {
    $env:PGPASSWORD = $script:PgSuperPassword
    $q = Escape-PsqlSingleQuoted $DbSchema
    $result = & psql -h $PgHost -p $PgPort -U $PgSuperuser -d $DbName -tAc "SELECT 1 FROM pg_namespace WHERE nspname = $q" 2>$null
    if ($LASTEXITCODE -ne 0) { throw "psql gagal saat cek schema" }
    return ($result.Trim() -eq '1')
}

function Stop-IfSchemaExists {
    $dbExists = Test-DatabaseExists
    if (-not $dbExists) {
        if ($AddSchemaOnly) {
            throw "Error: -AddSchemaOnly membutuhkan database '$DbName' yang sudah ada."
        }
        return
    }
    if (Test-SchemaExists) {
        Write-Host ''
        Write-Host "⚠️  Schema '$DbSchema' sudah ada di database '$DbName'." -ForegroundColor Yellow
        Write-Host ''
        Write-Host 'Skrip ini TIDAK akan menghapus (DROP) schema yang sudah ada — untuk mencegah kehilangan data.'
        Write-Host ''
        Write-Host 'Pilihan:'
        Write-Host "  • Gunakan nama schema lain (-DbSchema NAMA_LAIN)"
        Write-Host '  • Hapus schema manual hanya jika ingin mengganti dari awal (PERINGATAN: semua data di schema hilang):'
        Write-Host "      psql -U $PgSuperuser -d $DbName -c 'DROP SCHEMA $DbSchema CASCADE;'"
        Write-Host '  • Backup terlebih dahulu sebelum DROP manual'
        Write-Host ''
        Write-Host 'Keluar tanpa perubahan.'
        exit 2
    }
}

function Get-FilteredSnapshot {
    param([string]$Path)
    $content = Get-Content -Path $Path -Raw
    $content = $content -replace [regex]::Escape($SnapshotSchema), $DbSchema
    $dropLine = "DROP SCHEMA IF EXISTS ${DbSchema};"
    $createLine = "CREATE SCHEMA ${DbSchema};"
    $lines = $content -split "`n" | Where-Object {
        $_ -ne $dropLine -and $_ -ne $createLine
    }
    return ($lines -join "`n")
}

function Write-EnvFiles {
    if (-not (Test-Path $EnvFile)) {
        Copy-Item $EnvExample $EnvFile
    }
    Update-EnvVar -Key 'DB_CLIENT' -Value 'pg' -File $EnvFile
    Update-EnvVar -Key 'DB_HOST' -Value $PgHost -File $EnvFile
    Update-EnvVar -Key 'DB_PORT' -Value ([string]$PgPort) -File $EnvFile
    Update-EnvVar -Key 'DB_USER' -Value $DbUser -File $EnvFile
    Update-EnvVar -Key 'DB_PASSWORD' -Value $DbPassword -File $EnvFile
    Update-EnvVar -Key 'DB_DATABASE' -Value $DbName -File $EnvFile
    Update-EnvVar -Key 'DB_PG_SCHEMA' -Value $DbSchema -File $EnvFile

    if (-not (Test-Path $RootEnvFile)) {
        Copy-Item $RootEnvExample $RootEnvFile
    }
}

if (-not (Get-Command psql -ErrorAction SilentlyContinue)) {
    throw 'psql tidak ditemukan di PATH.'
}
if (-not (Test-Path $Sql000) -or -not (Test-Path $SnapshotStructure) -or -not (Test-Path $SnapshotData)) {
    throw 'File SQL tidak ditemukan. Jalankan dari repo FW-Integra.'
}

if (-not $PgHost) {
    if ($env:PG_HOST) {
        $PgHost = $env:PG_HOST
    } else {
        $in = Read-Host 'PostgreSQL host (DB_HOST) [127.0.0.1]'
        $PgHost = if ($in) { $in } else { '127.0.0.1' }
    }
}
if (-not $PSBoundParameters.ContainsKey('PgPort') -and $PgPort -eq 0) {
    if ($env:PG_PORT) {
        $PgPort = [int]$env:PG_PORT
    } else {
        $in = Read-Host 'PostgreSQL port (DB_PORT) [5432]'
        $PgPort = if ($in) { [int]$in } else { 5432 }
    }
}
if ($PgPort -eq 0) { $PgPort = 5432 }
Test-PgPortValue -Value $PgPort

if (-not $DbName) {
    $in = Read-Host "DB_DATABASE [integra_app]"
    $DbName = if ($in) { $in } else { 'integra_app' }
}
if (-not $DbUser) {
    $in = Read-Host "DB_USER (role login) [itgfwnode]"
    $DbUser = if ($in) { $in } else { 'itgfwnode' }
}
if (-not $DbSchema) {
    $in = Read-Host "DB_PG_SCHEMA [itgfw_nodejs]"
    $DbSchema = if ($in) { $in } else { 'itgfw_nodejs' }
}
if (-not $DbPassword) {
    $sec = Read-Host "DB_PASSWORD (role aplikasi)" -AsSecureString
    $DbPassword = [Runtime.InteropServices.Marshal]::PtrToStringAuto(
        [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
    )
    if (-not $DbPassword) { throw 'Password role aplikasi wajib.' }
}

Test-PgIdentifier 'DB_DATABASE' $DbName
Test-PgIdentifier 'DB_USER' $DbUser
Test-PgIdentifier 'DB_PG_SCHEMA' $DbSchema

$script:PgSuperPassword = $env:PG_SUPERPASSWORD
if (-not $script:PgSuperPassword) {
    $sec = Read-Host "Password PostgreSQL superuser ($PgSuperuser)" -AsSecureString
    $script:PgSuperPassword = [Runtime.InteropServices.Marshal]::PtrToStringAuto(
        [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
    )
}

Stop-IfSchemaExists

Write-Host ''
Write-Host '=== Rencana inisialisasi PostgreSQL ==='
Write-Host "  Host          : ${PgHost}:${PgPort}"
Write-Host "  Superuser     : $PgSuperuser"
Write-Host "  Database      : $DbName"
Write-Host "  Role aplikasi : $DbUser"
Write-Host "  Schema        : $DbSchema"
$modeLabel = if ($AddSchemaOnly) { 'tambah schema di DB existing' } else { 'database + schema baru' }
Write-Host "  Mode          : $modeLabel"
Write-Host "  Snapshot      : ${SnapshotSchema} -> $DbSchema (struktur + data, tanpa DROP SCHEMA)"
$envLabel = if ($SkipEnv) { 'lewati' } else { 'buat/update DB_*' }
Write-Host "  apps/api/.env  : $envLabel"
$rootEnvLabel = if ($SkipEnv) { 'lewati' } else { 'buat dari .env.example bila belum ada' }
Write-Host "  .env (root)   : $rootEnvLabel"
Write-Host ''

if (-not $Yes) {
    $confirm = Read-Host 'Lanjutkan? [y/N]'
    if ($confirm -notmatch '^[yY]$') {
        Write-Host 'Dibatalkan.'
        exit 0
    }
}

if ($DryRun) {
    Write-Host '(dry-run — tidak ada perubahan)'
    exit 0
}

$passPsql = Escape-PsqlSingleQuoted $DbPassword
$tmp000 = [System.IO.Path]::GetTempFileName()
try {
    $sqlContent = Get-Content -Path $Sql000 -Raw
    $sqlContent = $sqlContent -replace '(?m)^\\set app_role\s+.*', "\\set app_role         $DbUser"
    $sqlContent = $sqlContent -replace '(?m)^\\set app_password\s+.*', "\\set app_password     $passPsql"
    $sqlContent = $sqlContent -replace '(?m)^\\set app_database\s+.*', "\\set app_database     $DbName"
    $sqlContent = $sqlContent -replace '(?m)^\\set app_schema\s+.*', "\\set app_schema       $DbSchema"
    Set-Content -Path $tmp000 -Value $sqlContent -NoNewline

    Write-Host '==> [1/4] Bootstrap role, database, schema...'
    Invoke-PsqlSuper -Database 'postgres' -PsqlArgs @('-f', $tmp000)

    Write-Host "==> [2/4] Restore struktur snapshot (sebagai $DbUser, tanpa DROP SCHEMA)..."
    $filteredStructure = Get-FilteredSnapshot -Path $SnapshotStructure
    $tmpSnap = [System.IO.Path]::GetTempFileName()
    try {
        Set-Content -Path $tmpSnap -Value $filteredStructure -NoNewline
        Invoke-PsqlApp -PsqlArgs @('-f', $tmpSnap)
    } finally {
        Remove-Item -Force $tmpSnap -ErrorAction SilentlyContinue
    }

    Write-Host '==> [3/4] Restore data inisialisasi...'
    $filteredData = Get-FilteredSnapshot -Path $SnapshotData
    $tmpData = [System.IO.Path]::GetTempFileName()
    try {
        Set-Content -Path $tmpData -Value $filteredData -NoNewline
        Invoke-PsqlApp -PsqlArgs @('-f', $tmpData)
    } finally {
        Remove-Item -Force $tmpData -ErrorAction SilentlyContinue
    }

    if (-not $SkipEnv) {
        Write-Host '==> [4/4] Menulis apps/api/.env dan .env root ...'
        Write-EnvFiles
    } else {
        Write-Host '==> [4/4] Lewati .env (-SkipEnv)'
    }
} finally {
    Remove-Item -Force $tmp000 -ErrorAction SilentlyContinue
}

Write-Host ''
Write-Host 'Selesai.'
Write-Host "  Database : $DbName"
Write-Host "  Schema   : $DbSchema"
Write-Host "  User     : $DbUser"
Write-Host ''
Write-Host 'File env:'
Write-Host '  apps/api/.env  — DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_DATABASE, DB_PG_SCHEMA'
Write-Host '  .env (root)   — salin dari .env.example (proxy Vite; DB di apps/api/.env)'
Write-Host ''
Write-Host 'Langkah berikut: npm run server:dev  |  npm run dev'
Write-Host 'Sesuaikan MCP pgsql-itg dengan kredensial yang sama.'
