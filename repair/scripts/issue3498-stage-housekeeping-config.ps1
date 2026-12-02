param(
    [string]$RuntimeRoot='D:\Content Creation\ChicagoShining Pipeline\Services\pipeline-runner\service'
)
$ErrorActionPreference='Stop'
$root=Get-Item -LiteralPath $RuntimeRoot -ErrorAction Stop
if(-not $root.PSIsContainer -or $root.Name -ne 'service' -or $root.Parent.Name -ne 'pipeline-runner' -or $root.Parent.Parent.Name -ne 'Services'){
    throw 'housekeeping_runtime_identity_invalid'
}
foreach($dir in @($root,$root.Parent,$root.Parent.Parent)){
    if($dir.Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'housekeeping_runtime_reparse_point'}
}
$file=Join-Path $root.FullName '.env.remotion-housekeeping'
$identity=[Security.Principal.WindowsIdentity]::GetCurrent().User
$allowed=@($identity.Value,'S-1-5-18','S-1-5-32-544')|Select-Object -Unique
function Assert-PrivateFile($p){
    $item=Get-Item -LiteralPath $p
    if($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)){throw 'housekeeping_file_identity_invalid'}
    $acl=Get-Acl -LiteralPath $p
    if(-not $acl.AreAccessRulesProtected){throw 'housekeeping_acl_inherited'}
    foreach($rule in $acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])){
        if($rule.IsInherited -or $rule.IdentityReference.Value -notin $allowed -or $rule.AccessControlType -ne 'Allow'){throw 'housekeeping_acl_unexpected'}
    }
    if($acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -notin $allowed){throw 'housekeeping_owner_unexpected'}
}
function Assert-Config($p){
    Assert-PrivateFile $p
    $item=Get-Item -LiteralPath $p
    if($item.Length -gt 4096){throw 'housekeeping_config_size_invalid'}
    try{$d=Get-Content -LiteralPath $p -Raw|ConvertFrom-Json}catch{throw 'housekeeping_config_invalid'}
    if($d.version -ne 1 -or $d.admission -cnotmatch '\A[a-f0-9]{64}\z' -or $d.cleanup -cnotmatch '\A[a-f0-9]{64}\z' -or $d.admission -ceq $d.cleanup -or @($d.PSObject.Properties).Count -ne 3){
        throw 'housekeeping_config_invalid'
    }
}
if(Test-Path -LiteralPath $file){
    Assert-Config $file
    Write-Output 'HOUSEKEEPING3498_STAGE=existing_verified_not_rotated'
    return
}
$rng=[Security.Cryptography.RandomNumberGenerator]::Create()
function New-Token{
    $bytes=New-Object byte[] 32
    $rng.GetBytes($bytes)
    return ([BitConverter]::ToString($bytes)).Replace('-','').ToLowerInvariant()
}
$tmp=Join-Path $root.FullName ('.env.remotion-housekeeping.staging-'+[guid]::NewGuid().ToString('N'))
try{
    $stream=[IO.File]::Open($tmp,[IO.FileMode]::CreateNew,[IO.FileAccess]::Write,[IO.FileShare]::None)
    $stream.Dispose()
    $acl=New-Object Security.AccessControl.FileSecurity
    $acl.SetOwner($identity)
    $acl.SetAccessRuleProtection($true,$false)
    foreach($sid in $allowed){
        $principal=New-Object Security.Principal.SecurityIdentifier($sid)
        $rule=New-Object Security.AccessControl.FileSystemAccessRule($principal,'FullControl','Allow')
        $acl.AddAccessRule($rule)
    }
    Set-Acl -LiteralPath $tmp -AclObject $acl
    Assert-PrivateFile $tmp
    $data=@{version=1;admission=(New-Token);cleanup=(New-Token)}
    if($data.admission -ceq $data.cleanup){throw 'housekeeping_token_collision'}
    [IO.File]::WriteAllText($tmp,($data|ConvertTo-Json -Compress),(New-Object Text.UTF8Encoding($false)))
    Assert-Config $tmp
    [IO.File]::Move($tmp,$file)
    Assert-Config $file
    Write-Output 'HOUSEKEEPING3498_STAGE=created_verified_not_activated'
}finally{
    $rng.Dispose()
    if(Test-Path -LiteralPath $tmp){Remove-Item -LiteralPath $tmp -Force}
}
