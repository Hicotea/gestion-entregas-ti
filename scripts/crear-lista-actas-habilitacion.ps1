<#
.SYNOPSIS
  Crea la lista de SharePoint "ActasHabilitacion" con sus 24 columnas y adjuntos habilitados
  en el sitio de SharePoint de Contoso TIC (reemplazar la URL placeholder por el sitio real).

.NOTES
  Ejecutar con una cuenta autorizada (requiere PnP.PowerShell y un ClientId registrado en Entra ID):
    pwsh -File .\scripts\crear-lista-actas-habilitacion.ps1 -SiteUrl "https://<tenant>.example.com/sites/ContosoTIC" -ClientId "<CLIENT_ID_APP_ENTRA_ID>"
#>

param(
  [Parameter(Mandatory = $false)]
  [string]$SiteUrl = "https://contoso.sharepoint.example.com/sites/ContosoTIC",

  [Parameter(Mandatory = $false)]
  [string]$ListName = "ActasHabilitacion",

  [Parameter(Mandatory = $false, HelpMessage = "ID de aplicación (ClientId) de Entra ID autorizado para PnP.PowerShell.")]
  [string]$ClientId
)

$ErrorActionPreference = "Stop"

if ([string]::IsNullOrWhiteSpace($ClientId)) {
  Write-Host "ERROR: El parámetro -ClientId es obligatorio en las versiones actuales de PnP.PowerShell." -ForegroundColor Red
  Write-Host "Proporciona el Application (client) ID de la aplicación Entra ID autorizada para SharePoint." -ForegroundColor Yellow
  Write-Host "Ejemplo:" -ForegroundColor Cyan
  Write-Host '  pwsh -File .\scripts\crear-lista-actas-habilitacion.ps1 -SiteUrl "https://<tenant>.example.com/sites/ContosoTIC" -ClientId "<CLIENT_ID_APP_ENTRA_ID>"' -ForegroundColor White
  exit 1
}

Import-Module PnP.PowerShell -ErrorAction Stop

Write-Host "Conectando a $SiteUrl (ClientId: $ClientId)..." -ForegroundColor Cyan
Connect-PnPOnline -Url $SiteUrl -Interactive -ClientId $ClientId

$lista = Get-PnPList -Identity $ListName -ErrorAction SilentlyContinue
if (-not $lista) {
  Write-Host "Creando lista '$ListName'..." -ForegroundColor Green
  $lista = New-PnPList `
    -Title $ListName `
    -Url "Lists/$ListName" `
    -Template GenericList `
    -EnableVersioning `
    -ErrorAction Stop
} else {
  Write-Host "La lista '$ListName' ya existe; se verificarán/crearán las columnas faltantes." -ForegroundColor Yellow
}

# Habilitar adjuntos para guardar PDF firmado opcional junto al ítem
Set-PnPList -Identity $ListName -EnableAttachments $true -Description "Actas de habilitación de puertos USB y/o Bluetooth y aceptación de responsabilidades (Política de Seguridad TIC — Contoso TIC)."

function Ensure-Field {
  param(
    [string]$InternalName,
    [string]$DisplayName,
    [string]$Type,
    [string[]]$Choices = @(),
    [switch]$AllowFillIn,
    [switch]$Indexed
  )

  $existing = Get-PnPField -List $ListName -Identity $InternalName -ErrorAction SilentlyContinue
  if ($existing) {
    Write-Host "  [OK] Columna '$InternalName' ya existe." -ForegroundColor DarkGray
    return
  }

  Write-Host "  [+] Creando columna '$InternalName' ($Type)..." -ForegroundColor Green
  switch ($Type) {
    "Text" {
      Add-PnPField -List $ListName -DisplayName $DisplayName -InternalName $InternalName -Type Text -AddToDefaultView | Out-Null
    }
    "Note" {
      Add-PnPField -List $ListName -DisplayName $DisplayName -InternalName $InternalName -Type Note -AddToDefaultView | Out-Null
    }
    "Number" {
      Add-PnPField -List $ListName -DisplayName $DisplayName -InternalName $InternalName -Type Number -AddToDefaultView | Out-Null
    }
    "DateOnly" {
      Add-PnPField -List $ListName -DisplayName $DisplayName -InternalName $InternalName -Type DateTime -AddToDefaultView | Out-Null
      Set-PnPField -List $ListName -Identity $InternalName -Values @{ DisplayFormat = 0 } | Out-Null
    }
    "DateTime" {
      Add-PnPField -List $ListName -DisplayName $DisplayName -InternalName $InternalName -Type DateTime -AddToDefaultView | Out-Null
    }
    "Choice" {
      Add-PnPField -List $ListName -DisplayName $DisplayName -InternalName $InternalName -Type Choice -Choices $Choices -AddToDefaultView | Out-Null
    }
    "MultiChoice" {
      $choicesXml = ($Choices | ForEach-Object { "<CHOICE>$([System.Security.SecurityElement]::Escape($_))</CHOICE>" }) -join ""
      $fillInAttr = if ($AllowFillIn) { 'FillInChoice="TRUE"' } else { 'FillInChoice="FALSE"' }
      $fieldXml = "<Field Type='MultiChoice' Name='$InternalName' StaticName='$InternalName' DisplayName='$DisplayName' $fillInAttr><CHOICES>$choicesXml</CHOICES></Field>"
      Add-PnPFieldFromXml -List $ListName -FieldXml $fieldXml | Out-Null
    }
  }

  if ($Indexed) {
    Set-PnPField -List $ListName -Identity $InternalName -Values @{ Indexed = $true } | Out-Null
  }
}

Ensure-Field -InternalName "Consecutivo" -DisplayName "Consecutivo" -Type "Text" -Indexed
Ensure-Field -InternalName "EntregaId" -DisplayName "EntregaId" -Type "Number" -Indexed
Ensure-Field -InternalName "Colaborador" -DisplayName "Colaborador" -Type "Text"
Ensure-Field -InternalName "Cedula" -DisplayName "Cedula" -Type "Text"
Ensure-Field -InternalName "CorreoColaborador" -DisplayName "CorreoColaborador" -Type "Text"
Ensure-Field -InternalName "Cargo" -DisplayName "Cargo" -Type "Text"
Ensure-Field -InternalName "Area" -DisplayName "Area" -Type "Text"
Ensure-Field -InternalName "Sede" -DisplayName "Sede" -Type "Text"
Ensure-Field -InternalName "Equipo" -DisplayName "Equipo" -Type "Text"
Ensure-Field -InternalName "Serial" -DisplayName "Serial" -Type "Text"
Ensure-Field -InternalName "Permisos" -DisplayName "Permisos" -Type "MultiChoice" -AllowFillIn -Choices @(
  "USB – almacenamiento solo lectura",
  "USB – almacenamiento lectura y escritura",
  "Bluetooth",
  "Otro"
)
Ensure-Field -InternalName "Justificacion" -DisplayName "Justificacion" -Type "Note"
Ensure-Field -InternalName "TipoVigencia" -DisplayName "TipoVigencia" -Type "Choice" -Choices @(
  "Temporal",
  "Indefinida mientras ocupe el cargo"
)
Ensure-Field -InternalName "FechaInicio" -DisplayName "FechaInicio" -Type "DateOnly"
Ensure-Field -InternalName "FechaFin" -DisplayName "FechaFin" -Type "DateOnly"
Ensure-Field -InternalName "JefeNombre" -DisplayName "JefeNombre" -Type "Text"
Ensure-Field -InternalName "JefeCorreo" -DisplayName "JefeCorreo" -Type "Text"
Ensure-Field -InternalName "ResponsableTIC" -DisplayName "ResponsableTIC" -Type "Text"
Ensure-Field -InternalName "Estado" -DisplayName "Estado" -Type "Choice" -Choices @(
  "Borrador",
  "Pendiente firma colaborador",
  "Pendiente autorización jefe",
  "Firmada",
  "Habilitado por TIC",
  "Revocada",
  "Vencida"
)
Ensure-Field -InternalName "FechaFirmaColaborador" -DisplayName "FechaFirmaColaborador" -Type "DateTime"
Ensure-Field -InternalName "FechaAutorizacionJefe" -DisplayName "FechaAutorizacionJefe" -Type "DateTime"
Ensure-Field -InternalName "FechaHabilitacion" -DisplayName "FechaHabilitacion" -Type "DateTime"
Ensure-Field -InternalName "FechaRevocacion" -DisplayName "FechaRevocacion" -Type "DateTime"
Ensure-Field -InternalName "MotivoRevocacion" -DisplayName "MotivoRevocacion" -Type "Note"

Write-Host "Lista '$ListName' verificada y lista con todas las columnas y adjuntos habilitados." -ForegroundColor Cyan
