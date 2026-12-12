# Dot-source from the protected deployment script; no standalone command dispatch.
# Never print the bearer credential or the returned deployment token.
function Invoke-RunnerSupervisorControl {
    [CmdletBinding()]
    param(
        [Parameter(Mandatory)][ValidateSet('status','begin','start','stop','restart','finish')][string]$Operation,
        [string]$Token,
        [string]$Source
    )
    $ErrorActionPreference='Stop'
    $root=Join-Path ([Environment]::GetFolderPath('CommonApplicationData')) 'SM-Pipeline-V2-Runner-Supervisor'
    $keyPath=Join-Path $root 'private\control.key'
    $key=(Get-Content -LiteralPath $keyPath -Raw).Trim()
    if($key -cnotmatch '^[a-f0-9]{64}$'){throw 'Runner supervisor credential not provisioned'}
    $body=@{operation=$Operation}
    if($Operation -in @('start','stop','restart','finish')){
        if($Token -cnotmatch '^[a-f0-9]{64}$'){throw 'Runner supervisor deployment lease required'}
        $body.token=$Token
    } elseif($Token){throw 'Unexpected lease'}
    if($Operation -in @('start','restart')){
        if($Source -cnotmatch '^[a-f0-9]{40}$'){throw 'Exact approved Runner commit required'}
        $body.source=$Source
    } elseif($Source){throw 'Unexpected source'}
    $bytes=[Text.Encoding]::UTF8.GetBytes(($body|ConvertTo-Json -Compress))
    $request=[Net.HttpWebRequest]::Create('http://127.0.0.1:3351/v1/control')
    $request.Proxy=$null
    $request.AllowAutoRedirect=$false
    $request.Method='POST'
    $request.Timeout=660000
    $request.ReadWriteTimeout=660000
    $request.ContentType='application/json'
    $request.Headers.Add('Authorization',('Bearer '+$key))
    $request.ContentLength=$bytes.Length
    try{
        $stream=$request.GetRequestStream()
        try{$stream.Write($bytes,0,$bytes.Length)}finally{$stream.Dispose()}
        $response=$request.GetResponse()
        try{
            if([int]$response.StatusCode -ne 200){throw 'Runner supervisor command refused'}
            $reader=[IO.StreamReader]::new($response.GetResponseStream())
            try{
                $buffer=New-Object char[] 4097
                $n=$reader.ReadBlock($buffer,0,$buffer.Length)
                if($n -gt 4096){throw 'Runner supervisor response oversized'}
                $result=(-join $buffer[0..($n-1)])|ConvertFrom-Json
            }finally{$reader.Dispose()}
        }finally{$response.Dispose()}
    }catch{
        # The request may have been accepted even if the response was lost.
        # Never retry a mutation blindly; durable supervisor state is authoritative.
        throw "Runner supervisor $Operation not confirmed; no automatic retry"
    }
    if($result.ok -ne $true){throw 'Runner supervisor command unverified'}
    if($Operation -eq 'begin'){
        if($result.token -cnotmatch '^[a-f0-9]{64}$'){throw 'Runner supervisor lease unverified'}
    }else{
        if($result.state -notin @('running','stopped','uncertain')){throw 'Runner supervisor state unverified'}
    }
    return $result
}
