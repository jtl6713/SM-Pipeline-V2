"""Read-only exact R2 metadata comparison for 20 approved legacy galleries.
Uses only the current source Worker's binding and 20 exact family prefixes.
No image body downloads; no database/media/output/provider writes.
"""
import json, os, re, sys
from datetime import datetime, timezone
from urllib.request import Request, urlopen
from urllib.parse import urlencode, quote
from urllib.error import HTTPError

SOURCE="chicagoshining-studio-api"
EXPECTED="44d619f5-ec5c-4d26-9349-68fa1273fa2a"
PUBLIC=json.loads("[{\"number\":9738,\"record\":\"rec2PZduzMkeWlNXZ\",\"objects\":[{\"order\":1,\"etag\":\"ff885d626d58c059163c2eb1fbee0cee\",\"size\":270198},{\"order\":2,\"etag\":\"7c61b35c560a5e224d1a26acda78e0b8\",\"size\":306513},{\"order\":3,\"etag\":\"30e165b12d8e351db62daad45924f0b8\",\"size\":212942},{\"order\":4,\"etag\":\"a124f8b61cb3ba8e3808e113307ca54a\",\"size\":302646}]},{\"number\":9742,\"record\":\"recPUu8x1837A1uHP\",\"objects\":[{\"order\":1,\"etag\":\"973cb538e1ba1eac384e56b523c68b9a\",\"size\":287761},{\"order\":2,\"etag\":\"ffd8edaf2bf3980589e754dfced1d37f\",\"size\":265848},{\"order\":3,\"etag\":\"f8341fa4010aebfee2855b4295fe53a4\",\"size\":329759},{\"order\":4,\"etag\":\"aaff1d27b82ebd088d4d9b152076d5d5\",\"size\":212699}]},{\"number\":9744,\"record\":\"rechC0hstRd6zFqIT\",\"objects\":[{\"order\":1,\"etag\":\"306d452d6d733016c6e60865087afe06\",\"size\":527570},{\"order\":2,\"etag\":\"9b23405b372bf8e74e2e3bfef21ec803\",\"size\":461486},{\"order\":3,\"etag\":\"5b7cbb9b846e9c3ed33085524260e0e3\",\"size\":297347}]},{\"number\":9746,\"record\":\"recae3WA4CPIyQboI\",\"objects\":[{\"order\":1,\"etag\":\"5debcff0d3743d8a3eac7bc4475db647\",\"size\":480784},{\"order\":2,\"etag\":\"fe7a2a68d6c0db9fd96e589df5ffe8cc\",\"size\":198358},{\"order\":3,\"etag\":\"3a243c145e6df1680c86907cf0c92e14\",\"size\":280562},{\"order\":4,\"etag\":\"7ff2a7f94258af65206812eecc6de86d\",\"size\":216813},{\"order\":5,\"etag\":\"1e95ec7030cbf48db19d9d5299b54dce\",\"size\":432980},{\"order\":6,\"etag\":\"1fa2fb7ec0cc727478aec17e96a1b992\",\"size\":254326},{\"order\":7,\"etag\":\"ff6c8ee4b49d790a01834ab36cbdafae\",\"size\":266902},{\"order\":8,\"etag\":\"d66256bb33f97b19c10d54a40b9a935e\",\"size\":264947}]},{\"number\":9756,\"record\":\"recRHiooIGKua1UoR\",\"objects\":[{\"order\":1,\"etag\":\"b29e193e2117a31d5a8f0be933f4dc77\",\"size\":490222},{\"order\":2,\"etag\":\"e8f823add9d7172731769c65a648c960\",\"size\":457460},{\"order\":3,\"etag\":\"017856ec9055745a7eb5f3d9306eb9f1\",\"size\":331738},{\"order\":4,\"etag\":\"726de037f8833929441a8cb6b59b6cc2\",\"size\":202353}]},{\"number\":9848,\"record\":\"reczxAM4NQ8blDCjf\",\"objects\":[{\"order\":1,\"etag\":\"0c2c8e8c17601248fec3121a36230d10\",\"size\":291840},{\"order\":2,\"etag\":\"3665541dea998c3db6b0a024d6ef9c94\",\"size\":270198},{\"order\":3,\"etag\":\"520636d7fe405e35ab4c099bb981f188\",\"size\":333548},{\"order\":4,\"etag\":\"2a6bd5e8ac893fc7781f5e8d68e428d4\",\"size\":216762}]},{\"number\":9853,\"record\":\"reckGLmBtOoLxGJfC\",\"objects\":[{\"order\":1,\"etag\":\"9293bd5b11a6955c6fce9ade951197e1\",\"size\":243991},{\"order\":2,\"etag\":\"acb3fb6d3da23063e899dd6feb8b02df\",\"size\":479915},{\"order\":3,\"etag\":\"67ffd05aa6aac7f64d2d71f54674c5d9\",\"size\":240693},{\"order\":4,\"etag\":\"ba8b40b320c3ee7f9518ec83c7f57cf6\",\"size\":197086}]},{\"number\":9858,\"record\":\"recavIdGuDDMsapsd\",\"objects\":[{\"order\":1,\"etag\":\"7774c92c94e022c595edfabf7737752a\",\"size\":415610},{\"order\":2,\"etag\":\"0e9681ae2ff6f653a93804771dabb4d6\",\"size\":418872},{\"order\":3,\"etag\":\"56f2b6c66ac2a1f3a72a94dbbf2fec31\",\"size\":331939},{\"order\":4,\"etag\":\"1880cd4d2439c591b932062f324eee89\",\"size\":321492}]},{\"number\":9880,\"record\":\"recejg3Gj0ie1gK0H\",\"objects\":[{\"order\":1,\"etag\":\"993245fcae53761d1cae76d7f261a60a\",\"size\":136641},{\"order\":2,\"etag\":\"4cfad7ad4366811572287d97cf56b11b\",\"size\":369676},{\"order\":3,\"etag\":\"44bef4aad5aa9f66e5a8114898ed4488\",\"size\":265337},{\"order\":4,\"etag\":\"b5b2fd58bfb2397107dd69c2f2e479db\",\"size\":456461}]},{\"number\":9949,\"record\":\"recCHJnXkyBqZVNl6\",\"objects\":[{\"order\":1,\"etag\":\"2cd77efd6414838ec5d378828e8cdc92\",\"size\":481709},{\"order\":2,\"etag\":\"9d07e190914ca304da6f3dac727ba78b\",\"size\":628583},{\"order\":3,\"etag\":\"b730e3c0a8ba05d0cbf4d36550c4697f\",\"size\":411899},{\"order\":4,\"etag\":\"f03f076b9d0e4ff71ff4c87cb1761cb6\",\"size\":479741}]},{\"number\":9951,\"record\":\"recXTOv0HorYGafrF\",\"objects\":[{\"order\":1,\"etag\":\"c4c05c8ddaea195c9d404a83232e3b76\",\"size\":292865},{\"order\":2,\"etag\":\"afe28d59ef524a7413631d8bc193a86a\",\"size\":271066},{\"order\":3,\"etag\":\"2b9d4e4fd3194b3c516601886e7288d6\",\"size\":334465},{\"order\":4,\"etag\":\"b9a7c4152b4e932ee547d862ba5f165c\",\"size\":217626}]},{\"number\":9953,\"record\":\"recSGmLdEcgXJ1JuQ\",\"objects\":[{\"order\":1,\"etag\":\"76773431d5d801b083f5745fabb638b7\",\"size\":298882},{\"order\":2,\"etag\":\"6cf06dc5d5930eb6261854d53fc7adf4\",\"size\":518298},{\"order\":3,\"etag\":\"2069c9a89c828f74812a37a1f6627b0b\",\"size\":323047},{\"order\":4,\"etag\":\"c21d703a2ab7ce86a37a626a303d0303\",\"size\":394736},{\"order\":5,\"etag\":\"44279f1f04678a359159a35b4daf2458\",\"size\":335984},{\"order\":6,\"etag\":\"e869a61c0cc3d07c8508e566a97ead2b\",\"size\":386870},{\"order\":7,\"etag\":\"9331f2a896ad408ca78d034939d69204\",\"size\":291791}]},{\"number\":9964,\"record\":\"rec7CrIfdpWM0nWaf\",\"objects\":[{\"order\":1,\"etag\":\"5fed9be2ce9830426ed26c812da6b2cf\",\"size\":334447},{\"order\":2,\"etag\":\"1d5b1d4589c1653a6a25ec2920924fbc\",\"size\":424422},{\"order\":3,\"etag\":\"56acd835346ecc53feeaf107ab2dc724\",\"size\":586816},{\"order\":4,\"etag\":\"66186a70cefce4bfc0cbf3c3cfccca2e\",\"size\":330955}]},{\"number\":9966,\"record\":\"recKn8vi1v0HuaDmD\",\"objects\":[{\"order\":1,\"etag\":\"ab751637d46ebf17cc567e0d514b1777\",\"size\":245121},{\"order\":2,\"etag\":\"9c946b718681ecbb0fe006db00f9623e\",\"size\":135906},{\"order\":3,\"etag\":\"5736ea5bce8cdcee2e68524e68fccc10\",\"size\":319914},{\"order\":4,\"etag\":\"6771ac7f3e3399ebc683ff57c9915159\",\"size\":269153}]},{\"number\":10017,\"record\":\"recH7CuxXLt5tNewY\",\"objects\":[{\"order\":1,\"etag\":\"375d124df00cc96a80ce42f06f8067df\",\"size\":408190},{\"order\":2,\"etag\":\"cf3d2c2cd0115ecdb67cc8d5372a988f\",\"size\":306716},{\"order\":3,\"etag\":\"9f15ae42a63081dd7568c7d20418f0a1\",\"size\":605122},{\"order\":4,\"etag\":\"a548ae1a7a13db6f60135e9e103218eb\",\"size\":715180},{\"order\":5,\"etag\":\"888d735e7309f53c4cd517b617654e5b\",\"size\":548198},{\"order\":6,\"etag\":\"a6fd5d21ef3e4163597d7bcb11b9cffd\",\"size\":583383},{\"order\":7,\"etag\":\"067e7f90dbbce2734128c4e093c3534d\",\"size\":509613},{\"order\":8,\"etag\":\"f76103738a0c3fa2443412e20cbf8f4f\",\"size\":681695}]},{\"number\":10019,\"record\":\"recZTCr6NsT69XwBF\",\"objects\":[{\"order\":1,\"etag\":\"7b1c294624e9517d3772f49d40065562\",\"size\":288851},{\"order\":2,\"etag\":\"4ea8f39415d7b9667ffaa87cee2d51fd\",\"size\":266953},{\"order\":3,\"etag\":\"3e156ba3b653e0327d775645c2434c66\",\"size\":330710},{\"order\":4,\"etag\":\"bb2cb42b30089d10a8491e3837925d79\",\"size\":213786}]},{\"number\":10021,\"record\":\"recJxVrq3ML15XJFN\",\"objects\":[{\"order\":1,\"etag\":\"b205d41560cf5534c2f1f34952ae20a8\",\"size\":189068},{\"order\":2,\"etag\":\"e2157e483f0d78831e7f80d935ca3a75\",\"size\":266236},{\"order\":3,\"etag\":\"16200aaccd7c5c0fd30256e261c333f2\",\"size\":310873},{\"order\":4,\"etag\":\"e782da8249ef62a2b163a294285d7f6a\",\"size\":549790}]},{\"number\":10031,\"record\":\"recTDLgwvuGv02dFD\",\"objects\":[{\"order\":1,\"etag\":\"8b8b4642732d7ec75c6eb833f752fc05\",\"size\":626557},{\"order\":2,\"etag\":\"2ec4d6ef0ceb4898e7c61b8161ee4d58\",\"size\":651106},{\"order\":3,\"etag\":\"e343c2446578556ed85900d073006990\",\"size\":294422},{\"order\":4,\"etag\":\"5ac82d4ebfa52386b5394939a61d6e6b\",\"size\":660866}]},{\"number\":10043,\"record\":\"recpDcitiA3GJ22vR\",\"objects\":[{\"order\":1,\"etag\":\"97cf52bf8e6ca2e66ece437ec2f8188b\",\"size\":134442},{\"order\":2,\"etag\":\"fe44ca6497c73279260da08ca8d29ba5\",\"size\":368913},{\"order\":3,\"etag\":\"643135e7debb3006006d242d81463635\",\"size\":263573},{\"order\":4,\"etag\":\"4f10bc2502fbecc1563b74d4963fc625\",\"size\":454841}]},{\"number\":10093,\"record\":\"recimn1tpymZG57pp\",\"objects\":[{\"order\":1,\"etag\":\"05b2f63212cde037870487fbd45457eb\",\"size\":216111},{\"order\":2,\"etag\":\"304622ddfed7070ba5619f97b867e3c9\",\"size\":305616},{\"order\":3,\"etag\":\"b22f67f2a4f4fc19dca16a61f0092b65\",\"size\":354800},{\"order\":4,\"etag\":\"c834c705a05fc3e9b7dcb0a7407696d9\",\"size\":426830}]}]")
ETAG=re.compile(r"[a-f0-9]{32}(?:-[1-9]\d*)?")

def compare(family, response):
    prefix="studio/previews/lettered/"+family["record"]+"/"
    expected={prefix+str(p["order"]-1)+".jpg":p for p in family["objects"]}
    if not isinstance(response,dict) or response.get("success") is not True or response.get("result_info",{}).get("is_truncated") is True or not isinstance(response.get("result"),list):
        return {"number":family["number"],"status":"list_unverified"}
    objects=response["result"]
    if len(objects)>11 or not all(isinstance(o,dict) and str(o.get("key") or "").startswith(prefix) for o in objects):
        return {"number":family["number"],"status":"prefix_unverified"}
    by_key={o["key"]:o for o in objects}
    if len(by_key)!=len(objects):
        return {"number":family["number"],"status":"duplicate_key"}
    findings=[]
    for key,p in expected.items():
        o=by_key.get(key)
        if not o: reason="missing_r2_object"
        else:
            etag=str(o.get("etag") or "").strip('"')
            mime=(o.get("http_metadata") or {}).get("contentType")
            size=o.get("size")
            if not ETAG.fullmatch(etag): reason="invalid_r2_etag"
            elif not isinstance(size,int) or size<=0 or size>5*1024*1024: reason="invalid_r2_size"
            elif mime and str(mime).lower().split(";")[0]!="image/jpeg": reason="r2_mime_mismatch"
            elif (etag,size)!=(p["etag"],p["size"]): reason="cdn_r2_identity_conflict"
            else: reason="matched"
        findings.append({"order":p["order"],"reason":reason})
    matched=sum(x["reason"]=="matched" for x in findings)
    return {"number":family["number"],"expected":len(expected),"matched":matched,"status":"all_match" if matched==len(expected) else "unresolved","findings":findings}

def selftest():
    f=PUBLIC[0]
    a={"success":True,"result":[{"key":"studio/previews/lettered/"+f["record"]+"/"+str(p["order"]-1)+".jpg","etag":p["etag"],"size":p["size"],"http_metadata":{"contentType":"image/jpeg"}} for p in f["objects"]]}
    assert compare(f,a)["status"]=="all_match"
    a["result"][0]["etag"]="0"*32
    assert compare(f,a)["findings"][0]["reason"]=="cdn_r2_identity_conflict"
    a["result"].pop(0)
    assert compare(f,a)["findings"][0]["reason"]=="missing_r2_object"
    a["result_info"]={"is_truncated":True}
    assert compare(f,a)["status"]=="list_unverified"
    assert len(PUBLIC)==20 and sum(len(f["objects"]) for f in PUBLIC)==90
    for f in PUBLIC:
        assert re.fullmatch(r"rec[A-Za-z0-9]{14}",f["record"]) and 2<=len(f["objects"])<=10
        assert [p["order"] for p in f["objects"]]==list(range(1,len(f["objects"])+1))
        assert len({p["etag"] for p in f["objects"]})==len(f["objects"])
        assert all(ETAG.fullmatch(p["etag"]) and 0<p["size"]<=5*1024*1024 for p in f["objects"])
    print("LEGACY_R2_COMPARE_FIXTURE=PASS")

def main():
    if os.environ.get("GITHUB_REF")!="refs/heads/main" or os.environ.get("GITHUB_EVENT_NAME")!="push":
        raise ValueError("protected_context_required")
    account=os.environ.get("CLOUDFLARE_ACCOUNT_ID","")
    token=os.environ.get("CLOUDFLARE_API_TOKEN","")
    if not re.fullmatch(r"[a-f0-9]{32}",account,re.I) or not token: raise ValueError("credentials_unavailable")
    root="https://api.cloudflare.com/client/v4/accounts/"+account
    def get(path,limit=65536):
        try:
            with urlopen(Request(root+path,headers={"Authorization":"Bearer "+token},method="GET"),timeout=15) as r:
                raw=r.read(limit+1)
                if len(raw)>limit: raise ValueError("read_cap")
                return json.loads(raw)
        except HTTPError as e: raise ValueError("cloudflare_http_"+str(e.code)) from None
    def pin():
        d=get("/workers/scripts/"+SOURCE+"/deployments")
        active=d.get("result",{}).get("deployments",[])
        v=active[0].get("versions",[]) if active else []
        if len(v)!=1 or v[0].get("percentage")!=100 or v[0].get("version_id")!=EXPECTED: raise ValueError("active_source_version_changed")
    pin()
    d=get("/workers/scripts/"+SOURCE+"/versions/"+EXPECTED,1048576)
    b=[x for x in d.get("result",{}).get("resources",{}).get("bindings",[]) if x.get("name")=="STUDIO_MEDIA" and x.get("type")=="r2_bucket"]
    if len(b)!=1 or not re.fullmatch(r"[a-z0-9][a-z0-9-]{0,62}",b[0].get("bucket_name","")):raise ValueError("binding_unverified")
    base="/r2/buckets/"+b[0]["bucket_name"]+"/objects"
    results=[]
    for f in PUBLIC:
        prefix="studio/previews/lettered/"+f["record"]+"/"
        try: result=compare(f,get(base+"?"+urlencode({"prefix":prefix,"per_page":11}),32768))
        except ValueError as e: result={"number":f["number"],"status":str(e)}
        results.append(result)
    pin()
    report={"observed_at":datetime.now(timezone.utc).isoformat(),"source_version":EXPECTED,"family_count":len(PUBLIC),"public_head_objects":90,"all_match":sum(x["status"]=="all_match" for x in results),"supabase_reads":0,"media_body_downloads":0,"provider_writes":0,"results":results}
    print("LEGACY_R2_METADATA="+json.dumps(report,separators=(",",":")))

if __name__=="__main__":
    if sys.argv[1:]==["--self-test"]: selftest()
    elif not sys.argv[1:]: main()
    else: raise SystemExit("invalid_scope")
