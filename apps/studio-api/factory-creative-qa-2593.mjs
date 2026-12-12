// Keep Factory's correction hold classifier outside the size-limited split Worker.
const marker=v=>{if(typeof v==="string"){if(["","false","0","null","none"].includes(v.trim().toLowerCase()))return null;try{return JSON.parse(v)}catch{return v;}}return v;};
export function factoryCreativeQaState(record,read){
 const original=marker(read(record,"SM_2618_Creative_QA_Hold"));
 const failed=marker(read(record,"SM_Creative_QA_Hold_2593"))||marker(read(record,"SM_Creative_QA_Hold"));
 const scoped=marker(read(record,"Studio_Scoped_Mix_4324"));
 const pending=scoped?.corrective===true&&scoped.state!=="completed";
 const correctiveQa=Boolean(failed)||pending;
 const creativeQa=(read(record,"Do_Not_Publish")===true&&original?.publishing_permitted===false)||correctiveQa;
 const creativeQaReason=creativeQa?String(failed?.reason||(pending?"Selected-output correction awaits independent audio and visual QA":original?.evidence)||"Media or location correction pending").slice(0,450):null;
 return {creativeQa,creativeQaReason,correctiveQa};
}
