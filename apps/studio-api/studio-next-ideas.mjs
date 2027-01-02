/**
 * New Studio idea actions (#6221).
 *
 * Real profiles are opened one at a time with Studio_Next_Open on the profile.
 * The practice profile stays inactive, so every existing job, selector and
 * four-profile recovery check ignores it. These routes verify the profile, then
 * call the same Idea functions the current Studio uses with a profile list that
 * holds only that row, so no other profile can be reached from here.
 */
import { NEXT_FIND_ROUTE, readSearch, startSearch } from "./studio-next-find.mjs";
import { handleNextScript, isScriptWrite, readNextScript } from "./studio-next-script.mjs";
import { transitionIdeaMode } from "./idea-mode-transition.mjs";

const RECORD = /^rec[A-Za-z0-9]{14}$/;
export const NEXT_IDEAS_ROUTE = /^\/api\/next\/ideas(?:\/(rec[A-Za-z0-9]{14})(\/approve)?)?$/;
export const NEXT_TARGET_ROUTE = "/api/next/target";
export const NEXT_AUTO_ROUTE = "/api/next/auto-approve";
export const NEXT_IDEA_MAX = 2000;

export function isNextWrite(path, method) {
  if (path === NEXT_TARGET_ROUTE || path === NEXT_AUTO_ROUTE) return method === "PUT";
  if (path === NEXT_FIND_ROUTE) return method === "POST";
  if (isScriptWrite(path, method)) return true;
  const match = NEXT_IDEAS_ROUTE.exec(path);
  if (!match) return false;
  return !match[1] ? method === "POST" : match[2] ? method === "POST" : method === "PATCH" || method === "DELETE";
}

/** The idea's own words become its name; the full text is always kept as well. */
export function ideaFromText(value) {
  const text = String(value ?? "").replace(/\r\n/g, "\n").trim();
  if (!text || text.length > NEXT_IDEA_MAX) return null;
  const line = text.replace(/\s+/g, " ");
  const first = /^.+?[.!?](?=\s|$)/.exec(line)?.[0] || line;
  const title = first.length <= 160 ? first : first.slice(0, 157).replace(/\s+\S*$/, "") + "…";
  return { title: title.replace(/\.$/, ""), summary: text };
}

export function openScope(env, profile, authorization) {
  const fields = profile?.fields;
  const organization = authorization?.organization?.record_id;
  const open = fields?.Active === true ? fields.Studio_Next_Open === true : fields?.Active === false && fields.Studio_Next_Practice === true;
  if (!RECORD.test(profile?.id || "") || !open ||
      !organization || fields.Organization?.length !== 1 || fields.Organization[0] !== organization) return null;
  return { ...env, __contentProfilesPromise: null, __contentProfilesCache: [{ ...profile, fields: { ...fields, Active: true } }] };
}

/**
 * The tick. Same checks, database function and audit row as the current
 * Studio's Production mode switch, without its rendering-slot lease. That lease
 * keeps a switch from racing work in progress, but takes one heavy slot on the
 * production machine per idea. An idea still waiting for its tick has never
 * been admitted to production, and the database function locks the row, checks
 * its version and refuses any idea that already has a production request.
 */
export async function approveWaitingIdea({ ideaId, profileId, text, actor, load, readJob, commit }, HttpError) {
  const free = async () => ({ admitted: true });
  // The background photo search re-saves a waiting idea every few minutes, so
  // its version says nothing about the words. Compare what the user read, then
  // approve the newest copy. A save landing in between is simply tried again.
  for (let attempt = 1; ; attempt++) {
    const row = await load(ideaId);
    if (row?.fields?.Studio_Production_Mode !== "manual" || row.fields.Studio_Production_Source !== "idea")
      throw new HttpError(409, "This idea isn't waiting for approval any more. Update to see where it is");
    if (row.fields.Candidate_Status === "On Hold" || row.fields.Studio_Hold_At)
      throw new HttpError(409, "This idea is on hold. Release it in the current Studio first");
    if (!text || savedIdeaText(row) !== String(text))
      throw new HttpError(409, "This idea's words changed since you opened the page. Update and check it again");
    try {
      const receipt = await transitionIdeaMode({
        input: { profileId, mode: "automatic", revision: row.revision }, ideaId, actor, token: crypto.randomUUID(),
        load: async () => row, claim: free, renew: free, release: free, readJob, commit,
      });
      return { idea_id: receipt.idea_id, revision: receipt.revision };
    } catch (error) {
      console.warn("New Studio approval attempt refused", ideaId, attempt, String(error?.message || error).slice(0, 160));
      if (attempt === 3) throw new HttpError(409, "This idea couldn't be approved just now. Try again in a minute");
    }
  }
}
export const savedIdeaText = row => String(row?.fields?.Idea_Summary || row?.fields?.Candidate_Title || "").slice(0, NEXT_IDEA_MAX);

export async function handleNextWrite(request, env, url, authorization, ctx, deps) {
  const { HttpError, requirePermission, readProfile, createIdea, updateIdea, deleteIdea, loadIdea, readJob, commitApproval, saveOption, respond } = deps;
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new HttpError(400, "Request body must be valid JSON");
  const profileId = String(body.profile_id || "");
  const scope = openScope(env, RECORD.test(profileId) ? await readProfile(env, profileId) : null, authorization);
  if (!scope) throw new HttpError(403, "This profile is view only in the new Studio for now");
  const forward = (method, path, data) => {
    const target = new URL(path, url);
    return [new Request(target, { method, headers: request.headers, body: JSON.stringify(data) }), target];
  };

  if (url.pathname === NEXT_TARGET_ROUTE) {
    requirePermission(authorization, "production_configure");
    const target = typeof body.target === "number" ? body.target : NaN;
    if (!Number.isInteger(target) || target < 50 || target > 1000 || target % 50) throw new HttpError(400, "Target must be 50 to 1,000, in steps of 50");
    if (await saveOption(env, { organization: authorization.organization.record_id, profileId, option: "target", value: target }) !== target)
      throw new HttpError(409, "The target could not be confirmed. Update and try again");
    return respond(request, env, { ok: true, target });
  }
  if (url.pathname === NEXT_AUTO_ROUTE) {
    requirePermission(authorization, "production_configure");
    requirePermission(authorization, "ideas_promote");
    if (typeof body.on !== "boolean") throw new HttpError(400, "Auto approve must be on or off");
    if (await saveOption(env, { organization: authorization.organization.record_id, profileId, option: "auto_approve", value: body.on }) !== body.on)
      throw new HttpError(409, "Auto approve could not be confirmed. Update and try again");
    return respond(request, env, { ok: true, auto_approve: body.on });
  }

  if (isScriptWrite(url.pathname, request.method)) return handleNextScript(request, env, url, authorization, ctx, { scope, profileId, body, forward, deps });

  if (url.pathname === NEXT_FIND_ROUTE) {
    requirePermission(authorization, "ideas_create");
    if (body.auto_approve === true) {
      requirePermission(authorization, "ideas_promote");
      requirePermission(authorization, "production_configure");
    }
    return respond(request, env, await startSearch(scope, { profile: scope.__contentProfilesCache[0], body, authorization },
      { HttpError, createBatch: deps.createBatch, updateBatch: deps.updateBatch }), 202);
  }

  const [, ideaId, approve] = NEXT_IDEAS_ROUTE.exec(url.pathname);
  if (ideaId && request.method === "DELETE") {
    requirePermission(authorization, "ideas_delete");
    const [next, target] = forward("DELETE", "/api/ideas/" + ideaId, {});
    return deleteIdea(next, scope, target, authorization);
  }
  if (approve) {
    requirePermission(authorization, "ideas_promote");
    requirePermission(authorization, "production_configure");
    return respond(request, env, { ok: true, ...(await approveWaitingIdea({
      ideaId, profileId, text: body.text, actor: authorization.user?.record_id,
      load: id => loadIdea(scope, id, authorization), readJob: id => readJob(scope, id), commit: input => commitApproval(scope, input),
    }, HttpError)) });
  }
  const idea = ideaFromText(body.text);
  if (!idea) throw new HttpError(400, `Write your idea in 1 to ${NEXT_IDEA_MAX.toLocaleString("en-US")} characters`);
  if (ideaId) {
    requirePermission(authorization, "ideas_edit");
    const [next, target] = forward("PATCH", "/api/ideas/" + ideaId, idea);
    return updateIdea(next, scope, target, authorization);
  }
  requirePermission(authorization, "ideas_create");
  // "manual" means it waits for the tick. Nothing enters production until then.
  const [next] = forward("POST", "/api/ideas", { ...idea, content_profile_id: profileId, production_mode: "manual", waits_for_tick: true });
  return createIdea(next, scope, authorization, ctx);
}

/** Progress of the newest search. Read only while one is running on an open page. */
export async function handleNextFindStatus(request, env, url, authorization, { HttpError, readProfile, respond }) {
  const profileId = String(url.searchParams.get("profile_id") || "");
  if (!openScope(env, RECORD.test(profileId) ? await readProfile(env, profileId) : null, authorization)) throw new HttpError(403, "This profile can't be searched from the new Studio yet");
  return respond(request, env, await readSearch(env, profileId));
}

/** One saved script, for editing. Same profile check as every change. */
export async function handleNextScriptRead(request, env, url, authorization, { HttpError, readProfile, loadIdea, respond }) {
  const profileId = String(url.searchParams.get("profile_id") || "");
  const scope = openScope(env, RECORD.test(profileId) ? await readProfile(env, profileId) : null, authorization);
  if (!scope) throw new HttpError(403, "This profile is view only in the new Studio for now");
  return readNextScript(request, env, url, authorization, { HttpError, scope, profileId, loadIdea, respond });
}
