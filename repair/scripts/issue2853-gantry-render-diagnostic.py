"""Read local terminal job and current Gantry input evidence without mutations."""
import hashlib,json,re
import requests
JOB="job-20261204215936-2bfaf441-40dd0e86f66bfa78f8cfee3386df89fe"
def read(url,limit):
    with requests.get(url,timeout=(5,25),allow_redirects=False,stream=True) as response:
        if response.status_code!=200:return response.status_code,b""
        buf=bytearray()
        for chunk in response.iter_content(65536):
            buf.extend(chunk)
            if len(buf)>limit:raise RuntimeError("bounded_response_exceeded")
        return response.status_code,bytes(buf)
def main():
    local="http://127.0.0.1:3333"
    code,data=read(local+"/health",256000)
    print("GANTRY_DIAG_HEALTH="+json.dumps({"http":code,**({k:json.loads(data).get(k) for k in ("remotionActiveRenders","remotionInFlightJobs","remotionQueuedRenders","remotionMaxConcurrent")} if code==200 else {})}),flush=True)
    code,data=read(local+"/status/"+JOB,2000000)
    result={"http":code}
    if code==200:
        obj=json.loads(data); p=obj.get("data") if isinstance(obj.get("data"),dict) else obj
        result.update({"same_job":p.get("jobId",p.get("job_id"))==JOB,"state":p.get("status"),"keys":sorted(p.keys())})
        raw=json.dumps({k:p.get(k) for k in ("error","message","stderr","stderrTail","logs","errorDetails","detail","reason","stdout")}).lower()
        patterns={"connection_reset":r"econnreset|connection reset","asset_access_denied":r"403|forbidden|access denied|err_blocked_by_orb","missing_asset":r"404|not found","media_decode":r"could not extract frame|invalid data|decode|codec","browser_delay":r"delayrender|delay-render|timed out|timeout","audio":r"audio|mp3|music|ffmpeg","memory":r"out of memory|heap|enomem","disk":r"enospc|disk full|no space","exit_code_1":r"exit code 1","browser_crash":r"target closed|browser closed|page crashed|chrome.*crash","network":r"err_connection|err_network|download failed|request closed","props":r"invalid props|validation error|invalid input|typeerror|referenceerror|cannot read properties"}
        result["diagnostic_classes"]=[k for k,v in patterns.items() if re.search(v,raw)]
        # Classify the final error line and delayRender label separately, not
        # arbitrary warnings containing "timeout". Never emit arbitrary text.
        lines=[line for chunk in p.get("logs",[]) if isinstance(chunk,str)
            for line in re.sub(r"\x1b\[[0-9;]*[A-Za-z]","",chunk).splitlines()]
        terminal_lines=[line for line in lines if re.search(r"delayRender|timed out|TimeoutError|Error:|Exception|Failed to|error loading|ERR_",line,re.I)]
        for line in terminal_lines[-12:]:
            low=line.lower()
            match=re.search(r"after\s+(\d{1,7})\s*(ms|milliseconds|seconds)",low)
            labels=[key for key,regex in {
                "delay_render":r"delayrender|delay-render",
                "not_cleared":r"not cleared|never cleared|not been cleared",
                "audio_tag":r"<audio|offthreadvideo|htmlaudioelement|audio tag|audio element|audio duration|audio metadata",
                "music":r"music|background",
                "image":r"<img|image|jpeg|\.jpg",
                "private_narration":r"story-audio|ce0c7f0f78062d033",
                "ffmpeg":r"ffmpeg|ffprobe",
                "browser_timeout":r"timeout|timed out",
                "network":r"econnreset|err_network|request closed",
                "asset_missing":r"404|not found|download failed",
                "error":r"error|exception",
            }.items() if re.search(regex,low)]
            print("GANTRY_DIAG_CAUSE="+json.dumps({"labels":labels,"wait":match.group(1)+match.group(2) if match else None}),flush=True)

    print("GANTRY_DIAG_TERMINAL="+json.dumps(result),flush=True)
    for label,url,expected in [
        ("image","https://media.chicagoshining.com/studio/previews/item4/recWz4cmYNpDuxbsy/2853-gantry-verified-v1.jpg","cfd9e5437bf4520b12bd1b95dec8eb7cfb13147b47e8d17b385c93c50f2652f3"),
        ("narration","https://media.chicagoshining.com/studio/previews/story-voiceover/rec4dPzGEJe0WbZpv/ce0c7f0f78062d033f32bace9fc7fa1719c27bd05bc02b6d1b43efc64899bf23.mp3","13682267e470c96dae80d7569f107bbc0ae7571cd924ab14cb450ced8e543b80")]:
        code,data=read(url,8*1024*1024)
        print("GANTRY_DIAG_SOURCE="+json.dumps({"role":label,"http":code,"bytes":len(data),"sha_matches":code==200 and hashlib.sha256(data).hexdigest()==expected}),flush=True)
    print("GANTRY_DIAG_READ_ONLY=true",flush=True)
if __name__=="__main__": main()
