# Antara - impide que Windows se suspenda mientras el servidor o el tunel esten abiertos.
# No cambia la configuracion de energia: al cerrarse, Windows vuelve a su comportamiento normal.
Add-Type -Name Energia -Namespace Antara -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint f);'
# ES_CONTINUOUS | ES_SYSTEM_REQUIRED (la pantalla si puede apagarse)
[Antara.Energia]::SetThreadExecutionState([uint32]"0x80000001") | Out-Null
Start-Sleep 10
while (Get-Process node, cloudflared -ErrorAction SilentlyContinue) { Start-Sleep 30 }
[Antara.Energia]::SetThreadExecutionState([uint32]"0x80000000") | Out-Null
