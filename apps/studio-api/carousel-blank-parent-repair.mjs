/**
 * #4038: Parent Ready with a blank parent container cannot enter AP4C and never
 * matches AP3C (Children Ready). Roll back so AP3C can recreate the parent.
 * Status-only patch; schedule due formulas stay in the worker-04 scan list.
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
