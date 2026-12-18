/** Exact-output creative check. Unknown evidence is advisory; no mutations. */
const CITIES={"chicago":["chicago"],"los angeles":["los angeles"],"miami":["miami"],"new york city":["new york city","new york","nyc"]};
const norm=x=>String(x||"").trim().toLowerCase();
const has=(text,city)=>CITIES[city].some(name=>{
  const value=String(text||"");
  if(new RegExp("(^|[^a-z])"+name.replace(/ /g,"\\s+")+"([^a-z]|$)","i").test(value)) return true;
  // CamelCase city hashtags are candidates for contextual review, not proof.
  const compact=name.replace(/ /g,"").replace(/[a-z]/g,c=>"["+c+c.toUpperCase()+"]");
  return new RegExp("(^|[^a-zA-Z0-9_#])#"+compact+"(?=[A-Z0-9_])").test(value);
});
const clipIds=x=>[x?.source_asset_id,x?.media_asset_record_id,x?.mediaAssetRecordId].filter(Boolean).map(String);
const masterIds=x=>[x?.id,x?.media_asset_record_id,x?.mediaAssetRecordId].filter(Boolean).map(String);

// Automatic outage recovery cannot infer consent to a possibly wrong-city
// package. Explicit comparisons may be valid, but require fresh human review
// rather than silently treating an unavailable/ambiguous reviewer as clearance.
export function factoryOutageCopyRequiresReview(entry) {
  const row=entry?.row||{}, market=norm(entry?.profileMarket)==="new york"?"new york city":norm(entry?.profileMarket);
  const copy=[row.output_title,row.output_caption,row.output_hashtags].filter(Boolean).join("\n");
  return !Object.hasOwn(CITIES,market) || !copy.trim() ||
    Object.keys(CITIES).some(city=>city!==market&&has(copy,city));
}

export async function reviewFactoryOutputCopy(entry,{readRequest,readAsset,review}={}) {
  const row=entry?.row||{}, market=norm(entry?.profileMarket)==="new york"?"new york city":norm(entry?.profileMarket);
  const copy=[row.output_title,row.output_caption,row.output_hashtags].filter(Boolean).join("\n");
  if (!Object.hasOwn(CITIES,market)||!copy||!entry?.productionRequestId)
    return {status:"uncertain",reason:"insufficient_output_context"};
  if (!Object.keys(CITIES).some(city=>city!==market&&has(copy,city)))
    return {status:"clear_or_uncertain",reason:"no_explicit_foreign_city"};
  if (typeof readRequest!=="function"||typeof review!=="function") return {status:"uncertain",reason:"review_unavailable"};
  try {
    const request=await readRequest(entry.productionRequestId);
    if (!request||request.id!==entry.productionRequestId||/finished.video|az-finished-video/i.test(String(request.origin||"")+" "+String(request.production_notes||"")))
      return {status:"uncertain",reason:"request_authority_unavailable_or_finished"};
    const clips=row.selected_assets?.selected_clips, masters=request.master_assets;
    if (!Array.isArray(clips)||!clips.length||clips.length>25||!Array.isArray(masters))
      return {status:"uncertain",reason:"selected_asset_metadata_unavailable"};
    const actual=[], recovered=[];
    for (const clip of clips) {
      const ids=clipIds(clip);
      const matches=ids.length?masters.filter(master=>masterIds(master).some(id=>ids.includes(id))):[];
      if(matches.length!==1) return {status:"uncertain",reason:"selected_asset_identity_unverified"};
      const asset=matches[0];
      let location=String(asset.location||"");
      if(!location.trim() && typeof readAsset==="function") {
        const mediaId=String(asset.media_asset_record_id||asset.mediaAssetRecordId||"");
        if(!/^rec[A-Za-z0-9]{14}$/.test(mediaId) || !entry.profileId) return {status:"uncertain",reason:"asset_location_unverified"};
        const media=await readAsset(mediaId);
        if(!media || !media.updated_at || media.airtable_record_id!==mediaId || media.metadata?.content_profile_airtable_id!==entry.profileId || !String(media.metadata?.location||"").trim())
          return {status:"uncertain",reason:"asset_location_unverified"};
        location=String(media.metadata.location);
        recovered.push({id:mediaId,updated_at:media.updated_at,metadata:media.metadata});
      }
      actual.push({location,description:String(asset.description||""),topic:String(asset.topic||"")});
    }
    const result=await review({market:entry.profileMarket,title:row.output_title||"",caption:copy,assets:actual});
    if(result?.status==="confirmed_mismatch"&&result.field==="caption"&&typeof result.reason==="string"&&result.reason.trim()) {
      // Source metadata can change independently of the output's CAS token.
      // Re-read it before treating a model decision as a confirmed mismatch.
      const fresh=await readRequest(entry.productionRequestId);
      if (!fresh || fresh.id!==request.id || JSON.stringify(fresh.master_assets)!==JSON.stringify(request.master_assets)
          || fresh.origin!==request.origin || fresh.production_notes!==request.production_notes)
        return {status:"uncertain",reason:"source_changed_during_review"};
      for (const source of recovered) {
        const current=await readAsset(source.id);
        if(!current || current.updated_at!==source.updated_at || JSON.stringify(current.metadata)!==JSON.stringify(source.metadata))
          return {status:"uncertain",reason:"asset_changed_during_review"};
      }
      return {status:"confirmed_mismatch",reason:result.reason.slice(0,240)};
    }
    return {status:"clear_or_uncertain",reason:"no_confirmed_output_mismatch"};
  } catch {
    return {status:"uncertain",reason:"review_unavailable"};
  }
}
