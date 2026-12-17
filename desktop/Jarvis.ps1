# Windows PowerShell 5.1. Dedicated foreground session. No inbound network listener.
param([switch]$Voice,[switch]$VoiceId,[switch]$Offline,[string]$LocalModel='',[switch]$Remote)
$ErrorActionPreference='Stop'
$root='https://personal-memory-bank.onrender.com'
$session=New-Object Microsoft.PowerShell.Commands.WebRequestSession
function Invoke-JarvisPost($Path,$Data) {
  $body=[Text.Encoding]::UTF8.GetBytes(($Data | ConvertTo-Json -Compress))
  Invoke-RestMethod -Method Post -Uri ($root+$Path) -WebSession $session -Body $body -ContentType 'application/json' -TimeoutSec 120 -MaximumRedirection 0
}
function Open-JarvisApp([string]$Name) {
  switch -Exact ($Name) {
    'calculator' {Start-Process "$env:SystemRoot\System32\calc.exe"}
    'notes' {Start-Process "$env:SystemRoot\System32\notepad.exe"}
    'jarvis' {Start-Process $root}
    'clearcfo' {Start-Process 'https://theclearcfo.com'}
    default {throw 'Unknown application'}
  }
}
function Ask-LocalModel($Question) {
  if(!$LocalModel){throw 'Specify an installed Ollama model with -LocalModel'}
  $data=@{model=$LocalModel;prompt=$Question;stream=$false} | ConvertTo-Json
  (Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:11434/api/generate' -Body ([Text.Encoding]::UTF8.GetBytes($data)) -ContentType 'application/json' -MaximumRedirection 0 -TimeoutSec 120).response
}
if(!$Offline){
  $secure=Read-Host 'Jarvis password' -AsSecureString
  $credential=New-Object System.Management.Automation.PSCredential('Jarvis',$secure)
  try { $null=Invoke-JarvisPost '/api/auth/login' @{password=$credential.GetNetworkCredential().Password} }
  finally { $secure.Dispose(); Remove-Variable credential }
}
if($VoiceId){$Voice=$true}
if($Voice){
  Add-Type -AssemblyName System.Speech
  $speaker=New-Object System.Speech.Synthesis.SpeechSynthesizer
  $listener=New-Object System.Speech.Recognition.SpeechRecognitionEngine
  $listener.LoadGrammar((New-Object System.Speech.Recognition.DictationGrammar))
  $listener.SetInputToDefaultAudioDevice()
}
Write-Host 'JARVIS | Type a question, local <question>, open calculator, or quit. Voice mode requires Jarvis before the request.'
$next=Get-Date
$line=''
try {
 while($true){
  if($Remote -and !$Offline -and (Get-Date) -ge $next){
   $next=(Get-Date).AddSeconds(20)
   try {
    $job=Invoke-JarvisPost '/api/jobs/claim' @{}
    if($job.id){
     $ok=$false
     try {Open-JarvisApp $job.command; $ok=$true} catch {Write-Warning 'App launch failed'}
     $null=Invoke-JarvisPost '/api/jobs/finish' @{id=$job.id;ok=$ok}
    }
   } catch {Write-Warning 'Remote queue unavailable. Check your connection and session.'}
  }
  if($Voice){
   $heard=$listener.Recognize([TimeSpan]::FromSeconds(2))
   if(!$heard -or $heard.Confidence -lt 0.65 -or $heard.Text -notmatch '^Jarvis[ ,]+(.+)'){continue}
   $question=$Matches[1].Trim()
   if($VoiceId){
    $audio=$heard.Audio
    if(!$audio -or $audio.Format.ChannelCount -ne 1 -or $audio.Format.BitsPerSample -ne 16){continue}
    $buf=New-Object System.IO.MemoryStream
    try {
     $audio.WriteToAudioStream($buf)
     [Convert]::ToBase64String($buf.ToArray()) | python "$PSScriptRoot\voice_gate.py" $audio.Format.SamplesPerSecond
     if($LASTEXITCODE -ne 0){continue}
    } finally {$buf.Dispose()}
   }
  }else{
   if(![Console]::KeyAvailable){Start-Sleep -Milliseconds 150;continue}
   $key=[Console]::ReadKey($true)
   if($key.Key -eq 'Backspace'){if($line.Length){$line=$line.Substring(0,$line.Length-1);[Console]::Write(([string][char]8)+' '+[char]8)};continue}
   if($key.Key -ne 'Enter'){if(![char]::IsControl($key.KeyChar)){$line+=$key.KeyChar;[Console]::Write($key.KeyChar)};continue}
   [Console]::WriteLine();$question=$line.Trim();$line=''
  }
  if(!$question){continue}
  if($question -eq 'quit'){break}
  try {
   if($question -match '^open (calculator|notes|jarvis|clearcfo)$'){Open-JarvisApp $Matches[1];$answer='Opened'}
   elseif($Offline -or $question.StartsWith('local ')){$answer=Ask-LocalModel ($question -replace '^local ','')}
   else{$answer=(Invoke-JarvisPost '/api/agent/chat' @{message=$question}).reply}
   Write-Host $answer
   if($Voice -and $answer){$speaker.Speak($answer.Substring(0,[Math]::Min(600,$answer.Length)))}
  }catch{Write-Warning 'Request failed. Check Jarvis before retrying.'}
 }
}finally{if($listener){$listener.Dispose()};if($speaker){$speaker.Dispose()}}
