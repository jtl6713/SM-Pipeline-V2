/** #3094: guard only active preapproval states; do not rewrite historical
 * approval, provider receipts, or the authorized Finished Video path. */
export function isUnapprovedProductionOutput(record) {
  const fields=record?.fields || {};
  const value=key=>String(fields[key]??"").trim().toLowerCase();
  return ["in production","ready for review"].includes(value("Output_Status"))
    && !["approved","final approved"].includes(value("Review_Status"));
}
