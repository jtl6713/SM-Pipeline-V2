// Review-only trigger SQL generator; no DB transport or execution.
// Stable PK and conservative typed projection from compact catalog metadata.
// The manifest is a lower bound: no completeness or indirect lineage proof.
import {readFileSync} from "node:fs";
const manifest=JSON.parse(readFileSync(new URL("../manifests/efficiency-6091-writer-projections.json",import.meta.url)));
const ident=x=>{if(typeof x!=="string"||!/^([a-z_][a-z_0-9]*)$/.test(x))throw Error("unsafe identifier");return '"'+x+'"';};
const literal=x=>"'"+x.replaceAll("'","''")+"'";
export function validateWriterMap(m=manifest){
 if(m?.schema!==1||m.classification!=="catalog_metadata_only_unverified_coverage"||m.relations.length!==24)throw Error("invalid writer map");
 const scopes=new Set();
 for(const r of m.relations){
  ident(r.scope);if(scopes.has(r.scope)||r.relationKind!=="r"||!r.primaryKey.length||!r.columns.length||new Set(r.columns).size!==r.columns.length)throw Error("invalid relation mapping");
  scopes.add(r.scope);for(const x of [...r.primaryKey,...r.columns])ident(x);
  if(r.catalogTypes.length!==r.columns.length||!r.catalogTypes.every((x,i)=>x.split(":")[0]===r.columns[i]))throw Error("column provenance missing");
 }
 return m.relations;
}
export function writerFixturePlan(){
 const rows=validateWriterMap(),schema="eff6091_writer_fixture",s=ident(schema);
 let sql="\\set ON_ERROR_STOP on\nBEGIN;\nSET LOCAL lock_timeout='500ms';\nCREATE SCHEMA "+s+";\n";
 for(const r of rows){
  const cols=[...new Set([...r.primaryKey,...r.columns])],table=s+"."+ident(r.scope),fn=s+"."+ident("capture_"+r.scope);
  // Fixture types deliberately text, because hash/JSON reference capture
  // is generic. Actual production migration requires schema/type parity.
  sql+="CREATE TABLE "+table+" ("+cols.map(x=>ident(x)+" text").join(",")+",PRIMARY KEY ("+r.primaryKey.map(ident).join(",")+"));\n";
  sql+="CREATE FUNCTION "+fn+"() RETURNS trigger LANGUAGE plpgsql AS $$\nDECLARE refs jsonb; k text; rev text;\nBEGIN\n";
  sql+="refs:=jsonb_build_array("+r.columns.map(x=>"NEW."+ident(x)).join(",")+");\nk:=jsonb_build_array("+r.primaryKey.map(x=>"NEW."+ident(x)).join(",")+")::text;\n";
  sql+="rev:=encode(sha256(convert_to(refs::text,'UTF8')),'hex');\nPERFORM efficiency_6091_prototype.capture_candidate_references("+literal(r.scope)+",k,rev,refs);\nRETURN NEW;\nEND; $$;\n";
  sql+="CREATE TRIGGER candidate_writer_capture AFTER INSERT OR UPDATE OF "+[...new Set([...r.primaryKey,...r.columns])].map(ident).join(",")+" ON "+table+" FOR EACH ROW EXECUTE FUNCTION "+fn+"();\n";
 }
 sql+="INSERT INTO efficiency_6091_prototype.source_identity(provider,file_id,provider_revision,sha256,size_bytes,disposable_verified) VALUES ('google_drive','projection_candidate_000001','rev',repeat('e',64),10,true),('google_drive','projection_survivor_000001','rev',repeat('e',64),10,false);\n";
 sql+="INSERT INTO efficiency_6091_prototype.approved_candidate(provider,file_id,survivor_file_id,manifest_digest,sha256,size_bytes,approved) VALUES ('google_drive','projection_candidate_000001','projection_survivor_000001',repeat('d',64),repeat('e',64),10,true);\n";
 for(const r of rows){
  const cols=[...new Set([...r.primaryKey,...r.columns])],target=r.columns.find(x=>!r.primaryKey.includes(x))||r.columns[0],table=s+"."+ident(r.scope);
  const values=cols.map(x=>x===target?literal("https://drive.google.com/file/d/projection_candidate_000001/view"):literal("fixture-"+x));
  sql+="INSERT INTO "+table+" ("+cols.map(ident).join(",")+") VALUES ("+values.join(",")+");\n";
 }
 sql+="DO $$ BEGIN IF (SELECT count(DISTINCT scope) FROM efficiency_6091_prototype.consumer_reference WHERE file_id='projection_candidate_000001')<>24 THEN RAISE EXCEPTION 'missing writer capture'; END IF; END $$;\nROLLBACK;\nSELECT 'EFFICIENCY_6091_WRITER_PROJECTION_FIXTURE_PASS';\n";
 return sql;
}
if(process.argv[2]==="--fixture-sql")process.stdout.write(writerFixturePlan());
