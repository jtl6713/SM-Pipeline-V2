import { generateKeyPairSync, sign } from "node:crypto";
import { writeFileSync } from "node:fs";
const {privateKey, publicKey} = generateKeyPairSync("rsa",{modulusLength:2048,publicExponent:65537});
const key = {...publicKey.export({format:"jwk"}),kid:"fixture-key",alg:"RS256"};
const now=Math.floor(Date.now()/1000);
const claims={iss:"https://chicagoshining.cloudflareaccess.com",aud:["24b8996bd2d4f59e068fe62c939415abb7c23a1f81a912d7a72d04522a9edbc0"],type:"app",sub:"fixture-owner-subject",email:"owner@example.invalid",iat:now-30,exp:now+3600};
const b64 = obj=>Buffer.from(JSON.stringify(obj)).toString("base64url");
const jwt = (c,h={alg:"RS256",kid:key.kid})=>{const input=b64(h)+"."+b64(c);return input+"."+sign("RSA-SHA256",Buffer.from(input),privateKey).toString("base64url");};
const valid=jwt(claims);
const last=valid.lastIndexOf(".")+1;
const tamper=valid.slice(0,last)+(valid[last]==="A"?"B":"A")+valid.slice(last+1);
const fields={valid,tamper,wrongOwner:jwt({...claims,email:"agent@example.invalid"}),wrongAudience:jwt({...claims,aud:["wrong"]}),wrongIssuer:jwt({...claims,iss:"https://other.example.invalid"}),expired:jwt({...claims,exp:now-1}),service:jwt({...claims,sub:"",common_name:"agent"}),unsigned:jwt(claims,{alg:"none",kid:key.kid})};
// All output is test-only key material and signed fixture assertions, never production authentication.
const qs=s=>"'"+s.replaceAll("'","''")+"'";
const sql=Object.entries(fields).map(([k,v])=>"\\set "+k+" "+qs(v)).join("\n")+"\n\\set keys "+qs(JSON.stringify({keys:[key]}))+"\n";
writeFileSync(process.argv[2],sql);
