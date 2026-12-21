import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('./worker-functions-04.mjs',import.meta.url),'utf8');
const start=source.indexOf('  const committedPhoto=requestRecord&&photoReadyCommittedContinuation');
const end=source.indexOf('\n  }',source.indexOf('  if(committedPhoto){',start))+4;
const run=new Function('deps','with(deps){return (async()=>{'+source.slice(start,end)+'})()}');
for(const [parent,proof,waiting,stage,calls] of [
 [false,true,false,'awaiting_i4_parent',0],
 [true,false,false,'awaiting_i4',0],
 [true,true,true,'awaiting_i4',1],
 [true,true,false,'production_render_qa',1],
 [true,'blocked',false,'submitted_photo_hold_or_revision',0],
]) test('stamp '+[parent,proof,waiting,stage].join(' '),async()=>{
 let count=0;
 const result=await run({historicalStamp:()=>false,requestRecord:{id:'original',Request_Status:'Submitted',Active:true},
 idea:{Studio_Production_Mode:'automatic',Studio_Production_Source:'idea',Candidate_Status:'Approved'},
 f:(r,k)=>r[k],env:{},authorization:null,ctx:null,deferProduce:true,lease:{job:{production_request_id:'original'}},
 item4AssetManifest:()=>[],photoReadyCommittedContinuation:()=>proof==='blocked'?{blocked:true,reason:stage}:proof?{stage:'awaiting_i4'}:null,
 productionNotesRevisionOpen:()=>false,parseStudioProductionJob:()=>({step:'stamp',route:'uploaded:photo_sequence',detail:'Waiting for complete committed platform destination handoff'}),
 promotionCompleted:()=>parent,readyProductionFinishClaim:(_,__,out)=>out,
 finishAutonomousProductionRequest:async(...args)=>{count++;assert.equal(args[4].id,'original');return {waiting}}});
 assert.equal(result.stage,stage);assert.equal(count,calls);assert.equal(result.production_request_id,'original');
});
