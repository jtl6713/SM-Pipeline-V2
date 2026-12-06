/**
 * #4038: Parent Ready with a blank parent container cannot enter AP4C and never
 * matches AP3C (Children Ready). Roll back so AP3C can recreate the parent.
 */
export async function pulseBlankParentCarouselRepair(env, row, { airtableFetch, studioPulseAp3c, outputTableId }) {
  const fields = row?.fields || {};
  if (String(fields.IG_Carousel_Status || "").trim() !== "Parent Ready") {
    return { ok: false, skipped: "not_parent_ready" };
  }
  if (String(fields.IG_Carousel_Parent_Container_ID || "").trim()) {
    return { ok: false, skipped: "parent_present" };
  }
  await airtableFetch(env, outputTableId, row.id, {
    method: "PATCH",
    body: JSON.stringify({
      fields: {
        IG_Carousel_Status: "Children Ready",
        IG_Carousel_Error_Stage: "",
        IG_Carousel_Error_Message: "",
      },
      typecast: true,
    }),
  });
  return studioPulseAp3c(env, { ...row, fields: { ...fields, IG_Carousel_Status: "Children Ready" } });
}

export const BLANK_PARENT_CAROUSEL_FORMULA =
  'AND({Test_Run_ID}=BLANK(),{Do_Not_Publish}=0,{Platform}="Instagram",{Platform_Output_Type}="Instagram Carousel",{Platform_Post_ID}="",{IG_Carousel_Status}="Parent Ready",OR({IG_Carousel_Parent_Container_ID}=BLANK(),{IG_Carousel_Parent_Container_ID}=""),OR({Scheduled_Post_Date}=BLANK(),IS_BEFORE({Scheduled_Post_Date},NOW())))';
