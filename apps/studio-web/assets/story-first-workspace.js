/* Story-first storyboard workspace. All persistence is through canonical Studio Idea routes backed by Supabase. */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const panel = $("storyFirstPanel");
  if (!panel) return;
  // Reuse the single visible Script a Short entry; the storyboard lives inside it.
  const producerPanel=$("scriptedShortPanel");
  if(producerPanel && panel.parentElement!==producerPanel)producerPanel.appendChild(panel);
  const config = window.CHICAGOSHINING_STUDIO_CONFIG || {};
  const root = String(config.apiBase || window.location.origin).replace(/\/$/, "");
  const select = $("studioProfileSelect");
  const status = $("storyFirstStatus");
  let storyboardHandoffBusy = false;
  const current = { record: null, story: null, profile: "", title: "", summary: "", busy: false, imageDecision: null, proposing: false, planRevision: 0, ideaRecords: [], generatedAssets: {}, candidates: {}, attempted: new Set(), browsing: {}, pendingUpload: {}, libraryRows: [], wideResults: {}, uploadedAssets: {}, selectedAssetNames: {}, expandedScenes: new Set(), videoJobs: {}, videoOptions: {}, videoTimers: {}, videoRequestBusy: false, videoRequestStatus: {}, videoLastChecked: {}, videoSubmissionUncertain: {}, videoCostOffer: null };

  const profileId = () => String(select?.value || localStorage.getItem("studio.content_profile_id") || "").trim();
  const isId = id => /^rec[A-Za-z0-9]+$/.test(String(id || ""));
  const node = (tag, cls = "", value = "") => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (value) el.textContent = value;
    return el;
  };
  const put = (parent, ...children) => { children.forEach(child => parent.appendChild(child)); return parent; };
  function report(message, error = false) {
    const text = String(message || "");
    const shown = /signal timed out|supabase request timed out/i.test(text)
      ? "Studio took too long to answer. Refresh saved ideas, or try Generate again."
      : text;
    status.textContent = shown;
    status.className = "form-message" + (error ? " error-text" : "");
    const inline = $("storyFirstSaveStatus");
    if (inline) {
      inline.textContent = shown;
      inline.className = "form-message" + (error ? " error-text" : "");
      if (error) inline.scrollIntoView({ block: "nearest" });
    }
  }
  async function call(path, options = {}) {
    const timeoutMs = Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : 150000;
    const rest = { ...options };
    delete rest.timeoutMs;
    delete rest.signal;
    const response = await fetch(root + path, {
      credentials: "same-origin", cache: "no-store",
      ...rest,
      signal: options.signal || AbortSignal.timeout(timeoutMs),
      headers: { ...(options.body ? { "Content-Type": "application/json" } : {}), ...(options.headers || {}) },
    });
    const text = await response.text();
    let result = {};
    try { result = JSON.parse(text); } catch { /* plain text failures */ }
    if (!response.ok || result.ok === false) throw new Error(result.error || result.message || "Studio request failed (" + response.status + ")");
    return result;
  }
  function storyNotesFromRecord(record) {
    if (record?.story_first?.schema === "story-first.1") return record.story_first;
    const match = String(record?.production_notes || "").split(/\r?\n/).find(line => /^\s*\[story-first\.1\]\s*\{/.test(line));
    if (!match) return null;
    try { return JSON.parse(match.replace(/^\s*\[story-first\.1\]\s*/, "")); } catch { return null; }
  }
  function assertProfile() {
    const id = profileId();
    if (!isId(id)) throw new Error("Select a city profile before editing a story.");
    if (current.profile && current.profile !== id) throw new Error("Your selected profile changed. Reopen the idea for that profile.");
    return id;
  }
  function label(parent, title, value = "", type = "textarea") {
    // put() returns its PARENT, not the appended element. Keep each SVG,
    // caption and editor within the label; otherwise prepended scene icons
    // escape to the card itself and stack above the scene header.
    const wrap = node("label", "story-first-field");
    parent.appendChild(wrap);
    put(wrap, node("span", "", title));
    const input = node(type === "select" ? "select" : type === "input" ? "input" : "textarea");
    input.value = value || "";
    if (type === "textarea") input.rows = 2;
    wrap.appendChild(input);
    return input;
  }
  function button(text, className, action, parent) {
    const b = node("button", className, text);
    b.type = "button";
    b.addEventListener("click", action);
    if (parent) parent.appendChild(b);
    return b;
  }
  function markEditing() {
    report("Unsaved changes — use Save idea before leaving this screen.");
    // A prompt edit invalidates the credit quote. Drop the card without
    // redrawing the scene, so the caret in the field stays put.
    if (current.videoCostOffer || $("storyFirstVideoCostDialog")) {
      current.videoCostOffer = null;
      $("storyFirstVideoCostDialog")?.remove();
    }
  }
  function readForm() {
    if (!current.story) throw new Error("Propose or reopen a storyboard first.");
    current.title = String($("storyFirstTitle").value || "").trim();
    current.summary = String($("storyFirstSummary").value || "").trim();
    if (!current.title) throw new Error("Give this storyboard a title before saving.");
    if (current.summary.length > 100000) throw new Error("Creative direction must be 100,000 characters or fewer.");
    sealStoryTimeline(current.story);
    return current.story;
  }
  // The writer returns fractional scene times. Rounding those independently
  // leaves a gap, and Save then fails before an Idea exists. Store one
  // contiguous timeline that ends at the short's duration.
  function sealStoryTimeline(story) {
    const scenes = story?.scenes;
    if (!Array.isArray(scenes) || !scenes.length) return story;
    let seconds = Math.round(Number(story.target_seconds) || 30);
    if (!Number.isFinite(seconds)) seconds = 30;
    seconds = Math.min(180, Math.max(5, seconds, scenes.length));
    const weights = scenes.map((scene) => {
      const match = /^(\d{1,3})\s*-\s*(\d{1,3})$/.exec(String(scene.time || "").replace(/[–—]/g, "-").trim());
      const span = match ? Math.max(1, Number(match[2]) - Number(match[1])) : 1;
      const hold = Math.max(0, Number(scene.music_only_last_seconds) || 0);
      return Math.max(1, span, hold);
    });
    const last = weights.length - 1;
    const minLast = Math.max(1, Number(scenes[last].music_only_last_seconds) || 0);
    weights[last] = Math.max(minLast, weights[last] + (seconds - weights.reduce((sum, n) => sum + n, 0)));
    const total = weights.reduce((sum, n) => sum + n, 0);
    if (total !== seconds) seconds = Math.min(180, Math.max(seconds, total));
    let cursor = 0;
    scenes.forEach((scene, index) => {
      const end = index === scenes.length - 1 ? seconds : cursor + weights[index];
      scene.time = cursor + "-" + end;
      cursor = end;
    });
    story.target_seconds = seconds;
    return story;
  }
  function clock(t) { return String(t || "").replace(/-/g, "–") + "s"; }
  let storyRefreshFlight = null, storyScopeGeneration = 0;
  function refresh(keep = false) {
    const profile = profileId();
    if (storyRefreshFlight?.profile === profile) return storyRefreshFlight.promise;
    const flight = {profile, promise: refreshOnce(keep, storyScopeGeneration)};
    storyRefreshFlight = flight;
    flight.promise.finally(()=>{if(storyRefreshFlight===flight)storyRefreshFlight=null;}).catch(()=>{});
    return flight.promise;
  }
  async function refreshOnce(keep = false, generation) {
    const id = profileId();
    if (!isId(id)) { report("Select a profile to load saved storyboards."); return; }
    let result;
    let lastError = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        result = await call("/api/ideas?limit=100&fresh=1&profile=" + encodeURIComponent(id), { timeoutMs: 20000 });
        lastError = null;
        break;
      } catch (error) {
        lastError = error;
      }
    }
    if (generation !== storyScopeGeneration || profileId() !== id || !document.getElementById("page-ideas")?.classList.contains("active")) return;
    if (lastError) throw lastError;
    if (result.live !== true || !Array.isArray(result.records)) throw new Error("Saved Ideas could not be verified in Studio.");
    current.ideaRecords = result.records.filter(row =>
      Array.isArray(row.content_profile_links) && row.content_profile_links.includes(id) && storyNotesFromRecord(row));
    const picker = $("storyFirstSaved");
    const wanted = keep ? current.record?.id : picker.value;
    picker.replaceChildren(new Option("Choose a saved storyboard…", ""));
    current.ideaRecords.forEach(row => picker.add(new Option(row.title + " · Idea " + (row.candidate_id || row.id), row.id)));
    if (wanted && current.ideaRecords.some(row => row.id === wanted)) picker.value = wanted;
    $("storyFirstSavedHint").textContent = current.ideaRecords.length
      ? current.ideaRecords.length + " saved story-first idea(s) in this profile."
      : "No story-first ideas yet for this profile.";
  }
  function openRecord(record) {
    const id = assertProfile();
    if (!record || !Array.isArray(record.content_profile_links) || !record.content_profile_links.includes(id)) {
      throw new Error("That idea belongs to another profile.");
    }
    const story = storyNotesFromRecord(record);
    if (!story?.scenes?.length || story.profile_id !== id) throw new Error("This Idea has no valid story-first storyboard for the selected city.");
    storyScopeGeneration++; storyRefreshFlight=null;
    current.planRevision += 1;
    current.proposing = false;
    if ($("scriptedShortPropose")) $("scriptedShortPropose").disabled = false;
    current.record = record;
    current.story = JSON.parse(JSON.stringify(story));
    current.expandedScenes.clear();
    Object.values(current.videoTimers).forEach(clearTimeout);
    current.videoTimers = {}; current.videoJobs = {}; current.videoOptions = {}; current.videoLastChecked = {}; current.videoRequestStatus = {};
    current.candidates = {}; current.attempted = new Set(); current.browsing = {};
    const voiceovers = String(record.summary || "").split(/\r?\n/).filter(line => /^\s*[1-9]\d*\.\s+/.test(line) && !/\s\u2014\s/.test(line)).map(line => line.replace(/^\s*\d+\.\s+/, "").trim());
    if (voiceovers.length === current.story.scenes.length && current.story.scenes.every(row => !row.voiceover)) {
      current.story.scenes.forEach((row, i) => { row.voiceover = voiceovers[i]; });
    }
    current.profile = id;
    current.title = String(record.title || "");
    current.summary = String(record.summary || "");
    current.libraryRows = [];
    localStorage.setItem("studio.story_first_resume." + id, record.id);
    render();
    // On reopen, poll existing jobs without generating or charging.
    // Avoid a 12-request database request burst while reopening a storyboard.
    // Only AI-sourced scenes can have paid video jobs; check a bounded three
    // sequentially, with manual status controls available for the remainder.
    const reopenedIdeaId=current.record.id;
    void (async()=>{
      const indexes=current.story.scenes.map((shot,index)=>shot.decision==="ai"?index:null)
        .filter(index=>index!==null).slice(0,3);
      for(const index of indexes){
        if(current.record?.id!==reopenedIdeaId)break;
        await checkSceneVideo(index,true).catch(error=>
          report("Scene "+(index+1)+" video status check: "+error.message,true));
      }
    })();
    // Rehydrate filenames for existing selections by exact record ID; do not rely
    // on the scene keyword search or the latest-100 list after reopen.
    void loadSelectedAssetNames();
    // Per-scene discovery is launched by render() after the complete story is loaded.
    $("storyFirstSaved").value = record.id;
    report("Reopened saved Idea " + (record.candidate_id || record.id) + ". All shot requirements and sourcing choices are preserved.");
    if(record.status==="Approved") void refreshStoryboardHandoffStatus(record.id,id);
  }
  async function refreshStoryboardHandoffStatus(ideaId,profile) {
    try {
      const snapshot=await call("/api/ideas/"+encodeURIComponent(ideaId)+"/storyboard-handoff?profile="+encodeURIComponent(profile),{timeoutMs:8000});
      if(current.record?.id!==ideaId||profileId()!==profile) return;
      if(snapshot?.ok!==true||snapshot.idea_id!==ideaId||snapshot.publishing!==false)
        throw new Error("Production status could not be verified");
      const requestLabel=snapshot.request_number||snapshot.production_request_id||"No Production Request";
      const queue=snapshot.queue_status?("Queue: "+snapshot.queue_status+(snapshot.queue_stage?" / "+snapshot.queue_stage:"")):"No durable queue receipt";
      report("Idea "+(current.record.candidate_id||ideaId)+" · "+requestLabel+" · "+(snapshot.request_status||"Not created")+" · "+queue+(snapshot.approval_recorded?" · Storyboard approval recorded.":" · Approval receipt needs reconciliation."));
    } catch(error) {
      if(current.record?.id===ideaId&&profileId()===profile) report("Approved storyboard preserved. Production status unavailable: "+error.message,true);
    }
  }
  // A confirmed Studio response is the save receipt. Updating the local picker
  // must not require another network request (especially on mobile Safari).
  function rememberSavedIdea(record) {
    const index = current.ideaRecords.findIndex(row => row.id === record.id);
    if (index >= 0) current.ideaRecords[index] = record;
    else current.ideaRecords.unshift(record);
    const picker = $("storyFirstSaved");
    if (picker) {
      let option = Array.from(picker.options).find(row => row.value === record.id);
      if (!option) {
        option = new Option("", record.id);
        picker.add(option);
      }
      option.textContent = record.title + " · Idea " + (record.candidate_id || record.id);
      picker.value = record.id;
    }
    $("storyFirstSavedHint").textContent = "Saved Idea is available to reopen here. Use Refresh saved ideas to check for other changes.";
  }
  function interruptedSave(error) {
    return error?.name === "AbortError" || error?.name === "TypeError"
      || /fetch is aborted|aborted|failed to fetch|network|load failed|timed out|timeout/i.test(String(error?.message || ""));
  }
  // A request may finish its canonical PATCH after the phone loses its response.
  // Only call it saved if a fresh, authorized GET actually matches this payload.
  function savedIdeaMatches(record, submitted) {
    const saved = storyNotesFromRecord(record), expected = submitted.storyboard;
    if (!record?.id || String(record.title || "") !== submitted.title
      || String(record.summary || "") !== submitted.summary
      || saved?.schema !== "story-first.1"
      || saved.profile_id !== submitted.content_profile_id
      || Number(saved.target_seconds) !== Number(expected.target_seconds)
      || !Array.isArray(saved.scenes) || saved.scenes.length !== expected.scenes.length) return false;
    const textKeys = ["time","visual","voiceover","media","decision","candidate_asset_id",
      "assigned_asset_id","generated_master_id","accepted_generated_master_id","selected_origin",
      "ai_prompt","capture_note","scene_label","on_screen_text","on_screen_text_instagram",
      "voiceover_instagram"];
    const boolKeys = ["selected_approved","media_override"];
    const numericKeys = ["music_only_last_seconds"];
    return saved.scenes.every((scene, index) => {
      const wanted = expected.scenes[index];
      return textKeys.every(key => String(scene[key] ?? "") === String(wanted[key] ?? ""))
        && boolKeys.every(key => Boolean(scene[key]) === Boolean(wanted[key]))
        && numericKeys.every(key => Number(scene[key] || 0) === Number(wanted[key] || 0))
        && JSON.stringify(scene.candidate_assets || []) === JSON.stringify(wanted.candidate_assets || [])
        && JSON.stringify(scene.rejected_ai_ids || []) === JSON.stringify(wanted.rejected_ai_ids || []);
    });
  }
  async function save() {
    if (current.busy) throw new Error("Another storyboard action is still running.");
    const saveButton = $("storyFirstSave");
    current.busy = true;
    if (saveButton) {
      saveButton.disabled = true;
      saveButton.textContent = "Saving…";
    }
    report("Saving storyboard…");
    try {
      const story = readForm();
      const id = assertProfile();
      const body = {
        title: current.title,
        summary: current.summary,
        content_profile_id: id,
        storyboard: { ...story, profile_id: id },
      };
      let result;
      if (current.record?.id) {
        const recordId = current.record.id;
        try {
          result = await call("/api/ideas/" + encodeURIComponent(recordId) + "?profile=" + encodeURIComponent(id), {
            method: "PATCH", body: JSON.stringify(body),
          });
        } catch (error) {
          if (!interruptedSave(error)) throw error;
          // A lost PATCH response is ambiguous. Re-read the authoritative Idea
          // without repeating the mutation or risking duplicate side effects.
          let verified = null;
          try {
            const read = await call("/api/ideas/" + encodeURIComponent(recordId) + "?profile=" + encodeURIComponent(id) + "&fresh=1");
            if (read.record?.id === recordId && savedIdeaMatches(read.record, body)) verified = read.record;
          } catch { /* read-back may be unavailable too */ }
          if (!verified) {
            const unresolved = new Error("Save was not confirmed (" +
              (error?.message || "connection interrupted") +
              "). Your changes are still on this screen. Reopen the saved Idea to verify before trying again.");
            unresolved.saveUnconfirmed = true;
            throw unresolved;
          }
          result = { record: verified, verified_after_interruption: true };
        }
      } else {
        try {
          result = await call("/api/ideas?profile=" + encodeURIComponent(id), {
            method: "POST", body: JSON.stringify({ ...body, input_kind: "story-first" }),
          });
        } catch (error) {
          // Report real Worker validation errors; only transport aborts are ambiguous.
          if (!interruptedSave(error)) throw error;
          // Do not repeat an ambiguous create; it may already exist in Studio.
          const unresolved = new Error("New Idea may exist in Studio even though its save response was not confirmed (" +
            (error?.message || "connection interrupted") +
            "). Check Saved Ideas before trying again to avoid creating a duplicate.");
          unresolved.saveUnconfirmed = true;
          throw unresolved;
        }
      }
      if (!result.record?.id) throw new Error("Studio did not return the saved Idea ID.");
      current.record = result.record;
      current.story = JSON.parse(JSON.stringify(storyNotesFromRecord(result.record) || story));
      localStorage.setItem("studio.story_first_resume." + id, result.record.id);
      // A successful canonical write is already the receipt. Keep the saved-Ideas
      // selector current locally; do not issue an abort-prone second network request.
      rememberSavedIdea(result.record);
      report("Saved to Supabase · Idea " + (result.record.candidate_id || result.record.id) +
        (result.verified_after_interruption ? " · Verified after connection interruption." :
          ". You can leave and reopen it from Ideas."));
      return result.record;
    } finally {
      current.busy = false;
      if (saveButton) {
        saveButton.disabled = false;
        saveButton.textContent = current.record ? "Save changes to idea" : "Save idea";
      }
    }
  }
  async function openAssetManager() {
    await save();
    const tab = document.querySelector('[data-page="library"]');
    if (!tab) throw new Error("Asset Manager navigation is not available.");
    tab.click();
  }

  const stopWords = new Set("the and with from into this that there is are of in on at for near city chicago scene image clip photo video downtown morning early bright show showing still a an".split(" "));
  function tokens(value) { return new Set(String(value || "").toLowerCase().split(/[^a-z0-9]+/).filter(x => x.length > 2 && !stopWords.has(x))); }
  function eligible(row) {
    return row && row.content_profile_id === current.profile && !row.do_not_use
      && ["owned","licensed","cleared","public domain"].includes(String(row.rights_status || "").toLowerCase())
      && ["available","ready"].includes(String(row.status || "").toLowerCase())
      && Boolean(row.google_drive_file_id);
  }
  function isClip(row) { return row.media_kind === "video" || String(row.mime_type || "").startsWith("video/"); }
  function rankCandidate(scene, row) {
    if (!eligible(row) || (scene.media === "clip" && !isClip(row))) return null;
    const subject = String(scene.visual || "").toLowerCase();
    const info = [row.name,row.location,row.description].filter(Boolean).join(" ").toLowerCase();
    if (/\bsunrise|dawn|pre-sunrise|early morning\b/.test(subject) && /\bnoon|midday|afternoon|sunset|night\b/.test(info)) return null;
    if (/\bnight|after dark\b/.test(subject) && /\bdaylight|noon|afternoon|sunrise\b/.test(info)) return null;
    const match = [...tokens(scene.visual)].filter(token => tokens(info).has(token));
    const distinctive = match.filter(token => !["view","skyline","river","morning","dawn","sunrise","light"].includes(token));
    if (!distinctive.length && match.length < 2) return null;
    return {row, score: distinctive.length * 3 + match.length, reason: "Metadata: " + match.slice(0,3).join(", ") + " — verify visually"};
  }
  async function discoverLibrary() {
    const id = assertProfile();
    const rows = [];
    let offset = "";
    for (let page = 0; page < 3; page++) {
      const result = await call("/api/library?profile=" + encodeURIComponent(id) + "&limit=100&sort=newest" +
        (offset ? "&offset=" + encodeURIComponent(offset) : ""));
      if (!Array.isArray(result.records)) throw new Error("Asset Manager list was not returned");
      rows.push(...result.records.filter(row => row.content_profile_id === id));
      offset = String(result.offset || "");
      if (!offset) break;
    }
    current.libraryRows = rows;
    if (!current.story) return;
    current.story.scenes.forEach(scene => {
      const hits = rows.map(row => rankCandidate(scene, row)).filter(Boolean)
        .sort((a,b) => b.score - a.score).slice(0,3);
      scene.candidate_assets = hits.map(hit => ({ id: hit.row.id, reason: hit.reason }));
      if (hits.length) scene.candidate_asset_id = hits[0].row.id;
    });
    render();
  }
  async function loadSelectedAssetNames() {
    const snapshot = current.story, profile = current.profile;
    if (!snapshot || !isId(profile)) return;
    const ids = [...new Set(snapshot.scenes.filter(scene => scene.selected_approved)
      .map(scene => scene.assigned_asset_id).filter(isId))]
      .filter(id => !current.selectedAssetNames[id]);
    if (!ids.length) return;
    try {
      const result = await call("/api/library?profile=" + encodeURIComponent(profile) +
        "&ids=" + encodeURIComponent(ids.join(",")));
      if (current.story !== snapshot || current.profile !== profile) return;
      let changed = false;
      for (const asset of result.records || []) {
        if (asset.content_profile_id !== profile || !ids.includes(asset.id)) continue;
        const name = String(asset.name || asset.filename || asset.title || "").trim();
        if (name) { current.selectedAssetNames[asset.id] = name; changed = true; }
      }
      if (changed) render();
    } catch (error) {
      // Cosmetic metadata failure must never overwrite the save confirmation.
      console.warn("Selected media filename lookup unavailable", error);
    }
  }
  function selectedCount() {
    return current.story.scenes.filter(scene => scene.selected_approved === true && isId(scene.assigned_asset_id)
      && scene.state === "media_approved").length;
  }
  function sceneStatus(scene) {
    if (scene.selected_approved && isId(scene.assigned_asset_id)) return "Media Selected";
    if (scene.generated_master_id) return "Awaiting Image Review";
    if (scene.decision === "capture") return "Awaiting Your Media";
    if ((scene.candidate_assets || []).length) return "Candidates Available";
    return "Missing Media";
  }
  async function reopenLatest() {
    const id = assertProfile();
    const data = await call("/api/ideas/" + current.record.id + "?profile=" + encodeURIComponent(id));
    if (!data.record) throw new Error("Saved storyboard could not be reloaded");
    const savedRows = current.libraryRows, uploaded = current.uploadedAssets;
    openRecord(data.record);
    current.libraryRows = savedRows; current.uploadedAssets = uploaded;
    render();
  }
  async function selectAsset(index, asset) {
    readForm();
    if (!eligible(asset)) throw new Error("This asset is not eligible for the selected Content Profile.");
    const scene = current.story.scenes[index];
    if (scene.media === "clip" && !isClip(asset)) throw new Error("This scene requires footage, not a still.");
    const old = { ...scene };
    scene.decision = "library";
    scene.assigned_asset_id = asset.id;
    scene.assigned_asset_name = String(asset.name || asset.filename || asset.title || "").trim();
    scene.selected_approved = true;
    scene.state = "media_approved";
    try { await save(); render(); }
    catch (error) {
      if (!error.saveUnconfirmed) Object.assign(scene, old);
      render(); throw error;
    }
  }
  async function browseAssets(index, query = "") {
    const id = assertProfile();
    const result = await call("/api/library?profile=" + encodeURIComponent(id) + "&limit=100" +
      (query ? "&q=" + encodeURIComponent(query) : ""));
    current.wideResults[index] = (result.records || []).filter(eligible)
      .filter(row => current.story.scenes[index].media !== "clip" || isClip(row));
    render();
  }
  async function uploadFile(index, file, progress) {
    if (!file) return;
    const scene = current.story.scenes[index];
    if (scene.media === "clip" && !String(file.type).startsWith("video/")) throw new Error("A video clip is required.");
    await save();
    const id = assertProfile();
    const body = new FormData();
    body.append("content_profile_id", id);
    body.append("batch_name", current.title.slice(0, 65) + " Scene " + (index + 1));
    body.append("description", "Script a Short Idea " + current.record.id + " scene " + (index + 1) + ": " + scene.visual);
    body.append("files", file, file.name);
    const data = await new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", root + "/api/library?profile=" + encodeURIComponent(id));
      xhr.withCredentials = true;
      xhr.upload.onprogress = e => {
        progress.textContent = e.lengthComputable ? "Uploading " + file.name + ": " +
          Math.round(100 * e.loaded / e.total) + "%" : "Uploading " + file.name + "…";
      };
      xhr.onerror = () => reject(new Error("Upload interrupted; no media selected"));
      xhr.onabort = () => reject(new Error("Upload cancelled; no media selected"));
      xhr.onload = () => {
        let reply = {};
        try { reply = JSON.parse(xhr.responseText || "{}"); } catch {}
        if (xhr.status >= 200 && xhr.status < 300 && reply.ok !== false) resolve(reply);
        else reject(new Error(reply.error || "Media upload failed"));
      };
      xhr.send(body);
    });
    const uploaded = (data.records || data.uploaded || data.assets || [])[0];
    if (!uploaded?.id) throw new Error("Upload sent, but catalog registration was not confirmed. Check Asset Manager.");
    current.uploadedAssets[index] = uploaded;
    current.libraryRows.unshift(uploaded);
    render();
    report("Upload complete. Review the new asset and choose Select This Asset.");
  }
  function candidateCard(parent, index, asset, reason = "") {
    const wrapper = node("div", "story-first-asset");
    const img = node("img", "story-first-asset-preview");
    img.src = root + "/api/media-assets/" + encodeURIComponent(asset.id) + "/preview";
    img.loading = "lazy"; img.alt = asset.name || "Media candidate";
    wrapper.appendChild(img);
    const copy = node("div");
    put(copy, node("strong", "", asset.name || "Media Asset"),
      node("p", "subtle", (isClip(asset) ? "Video clip" : "Image") +
        (reason ? " · " + reason : "")));
    if (isClip(asset)) {
      const link = node("a", "story-first-preview", "Preview video");
      link.href = root + "/api/media-assets/" + encodeURIComponent(asset.id) + "/stream";
      link.target = "_blank"; link.rel = "noopener noreferrer";
      copy.appendChild(link);
    }
    button("Select This Asset", "secondary-button", () => selectAsset(index, asset).catch(e => report(e.message, true)), copy);
    wrapper.appendChild(copy); parent.appendChild(wrapper);
  }
  async function reviewImage(index, accept, override = false) {
    const scene = readForm().scenes[index];
    if (!scene.generated_master_id) throw new Error("No generated image is awaiting review.");
    await save();
    const action = accept ? "accept" : "decline";
    const result = await call("/api/story-first/ideas/" + current.record.id + "/scenes/" + (index + 1) + "/" + action +
      "?profile=" + encodeURIComponent(assertProfile()), {
      method: "POST", body: JSON.stringify({ generated_master_id: scene.generated_master_id,
        content_profile_id: assertProfile(), media_override: override }),
    });
    await reopenLatest();
    report(accept ? "AI image accepted and registered to the exact scene in Drive and Supabase."
      : "AI image declined. You can generate again or supply media.");
    return result;
  }

  function sceneUrl(index, action) {
    if (!isId(current.record?.id)) throw new Error("Save this idea before requesting images.");
    return "/api/story-first/ideas/" + current.record.id + "/scenes/" + (index+1) + "/" + action;
  }
  async function reloadIdea() {
    const profile = assertProfile();
    const result = await call("/api/ideas/" + current.record.id + "?profile=" + encodeURIComponent(profile));
    if (!result.record) throw new Error("Could not verify saved Idea from Studio");
    openRecord(result.record);
  }
  async function generateSceneImage(index) {
    if (current.busy) return;
    const scene = readForm().scenes[index];
    if (!String(scene?.ai_prompt || "").trim()) throw new Error("Add an AI image prompt first.");
    if (!confirm("Generate one AI image for scene " + (index+1) + "? This creates no Production Request.")) return;
    await save();
    current.busy = true;
    report("Generating one image for scene " + (index+1) + "…");
    try {
      await call(sceneUrl(index,"generate") + "?profile=" + encodeURIComponent(assertProfile()), {
        method:"POST", body:JSON.stringify({prompt:scene.ai_prompt,content_profile_id:assertProfile()})
      });
      await reloadIdea();
      report("Image generated. Review and Accept or Decline before it is used.");
    } finally { current.busy = false; }
  }
  // Keep the in-flight state outside the DOM: background library/video
  // refreshes can redraw a scene while its image decision is still saving.
  function syncImageDecisionControls() {
    const pending = current.imageDecision;
    for (const group of document.querySelectorAll("[data-story-image-review]")) {
      const active = pending && group.dataset.storyImageReview === pending.generatedId;
      for (const control of group.querySelectorAll("[data-image-action]")) {
        const action = control.dataset.imageAction;
        control.disabled = Boolean(pending);
        control.textContent = active && pending.action === action
          ? (action === "accept" ? "Accepting Image…" : "Declining Image…")
          : (action === "accept" ? "Accept Image" : "Decline Image");
        control.setAttribute("aria-busy", String(Boolean(active && pending.action === action)));
      }
      const message = group.querySelector("[data-image-review-status]");
      if (message) {
        message.textContent = active ? pending.message : "";
        message.hidden = !active;
        message.classList.remove("error-text");
      }
    }
  }
  async function decideGenerated(index, action) {
    if (current.imageDecision || current.busy) return;
    const scene = current.story?.scenes?.[index];
    if (!scene?.generated_master_id) throw new Error("No pending image is available for review.");
    let mediaOverride = false;
    if (action === "accept" && scene.media === "clip") {
      mediaOverride = confirm("This scene calls for moving footage. Explicitly accept a still image instead?");
      if (!mediaOverride) return;
    }
    const pending = { generatedId: scene.generated_master_id, action,
      message: action === "accept" ? "Saving your selection…" : "Saving your decision…" };
    current.imageDecision = pending;
    syncImageDecisionControls();
    let submitted = false;
    let failure = null;
    try {
      await save();
      current.busy = true;
      pending.message = action === "accept" ? "Registering image in Asset Manager. Please do not tap again." : "Declining the image…";
      syncImageDecisionControls();
      report(pending.message);
      submitted = true;
      await call(sceneUrl(index,action) + "?profile=" + encodeURIComponent(assertProfile()), {
        method:"POST",body:JSON.stringify({generated_master_id:pending.generatedId,
          content_profile_id:assertProfile(),media_override:mediaOverride})
      });
      pending.message = "Verifying saved decision…";
      syncImageDecisionControls();
      await reloadIdea();
      report(action === "accept" ? "Scene " + (index+1) + " image accepted and saved." :
        "Declined. Generate again or supply the media yourself.");
    } catch (error) {
      failure = error;
      // A lost response can follow a successful registration. Never
      // automatically repeat the POST; instruct the operator to reopen first.
      if (submitted) failure = new Error((error?.message || "Image decision was not confirmed") +
        ". Reopen the saved Idea to verify the image decision before retrying.");
      throw failure;
    } finally {
      current.busy = false;
      current.imageDecision = null;
      syncImageDecisionControls();
      if (failure) {
        for (const group of document.querySelectorAll("[data-story-image-review]")) {
          if (group.dataset.storyImageReview !== pending.generatedId) continue;
          const message = group.querySelector("[data-image-review-status]");
          if (message) { message.textContent = failure.message; message.hidden = false; message.classList.add("error-text"); }
        }
      }
    }
  }
  // ElevenLabs video generation is asynchronous; these timers only poll a
  // previously paid job. They never retry or create a second paid generation.
  function videoOptions(index) {
    return current.videoOptions[index] ||= { model_id: "veo-3.1-fast-generate-001",
      duration_secs: 8, aspect_ratio: "9:16", resolution: "720p", generate_audio: false,
      negative_prompt: "", references: { start_frame: null, end_frame: null, images: [], videos: [], audios: [] } };
  }
  function videoJobLabel(job) {
    const labels = {
      none: "No video job", submitting: "Submitting paid request",
      pending: "Queued at ElevenLabs", generating: "Generating video",
      awaiting_review: "Video ready for review", registered: "Video registered; finalize scene",
      accepted: "Video accepted", declined: "Video declined",
      failed: "Generation failed", accepting: "Registration not confirmed — needs recovery",
      submission_uncertain: "Submission uncertain — administrator review required",
      recovering: "Checking original paid video",
      recovery_upload_started: "Original Drive ingest receipt uncertain",
      recovery_polling: "Transferring original clip to Drive",
      recovery_registering: "Verifying original Asset Manager registration",
      recovery_needs_review: "Original video needs registration review",
    };
    return labels[job?.state || "none"] || "Video status: " + String(job?.state || "unknown");
  }
  // Provider video jobs expose states, not a trustworthy percentage complete.
  // Keep an honest *indeterminate* moving indicator next to Refresh Video Status,
  // including after a page reload. Only the existing read-only status route polls.
  function appendVideoJobProgress(index, job, actions) {
    const stage = {
      submitting: "Submitted · verifying the provider request",
      pending: "Queued at ElevenLabs · awaiting generation",
      generating: "Generating video at ElevenLabs",
      accepting: "Registration has not completed — preserve original video",
      recovering: "Checking exact existing video and registration",
      recovery_upload_started: "Original Drive request submitted — checking receipt",
      recovery_polling: "Original video ingest submitted once",
      recovery_registering: "Original file found — confirming registration",
      recovery_needs_review: "Registration requires evidence review",
      awaiting_review: "Complete · your video is ready to review",
      registered: "Registered · finalize your media selection",
    }[job?.state];
    if (!stage) return;
    const active = ["submitting", "pending", "generating", "recovery_polling"].includes(job.state);
    const progress = node("div","story-first-video-progress" + (active ? " is-active" : " is-complete"));
    progress.setAttribute("role","status");
    progress.setAttribute("aria-live","polite");
    progress.appendChild(node("span","story-first-video-progress-caption",stage));
    if (active) {
      progress.appendChild(node("div","story-first-video-progress-track"));
      const time = current.videoLastChecked[index];
      progress.appendChild(node("span","story-first-video-progress-note",
        (time ? "Last checked " + new Date(time).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", second: "2-digit" }) + ". " : "") +
        (["pending", "generating"].includes(job.state)
          ? "Checking this existing job automatically about every 15 seconds. No repeat generation or charge."
          : "Acceptance registration is not automatically retried. Refresh Video Status; if it remains here, an administrator must reconcile the original clip. Do not regenerate.")));
    } else if (["accepting", "recovering", "recovery_upload_started",
      "recovery_registering", "recovery_needs_review"].includes(job.state)) {
      progress.appendChild(node("span","story-first-video-progress-note",
        "Use Recover Existing Video below to verify and resume the original clip. This never requests a second ElevenLabs generation."));
    } else if (job.state === "awaiting_review") {
      progress.appendChild(node("span","story-first-video-progress-note",
        "Generation finished. Play the preview and Accept or Decline; nothing publishes automatically."));
    }
    actions.appendChild(progress);
  }
  async function checkSceneVideo(index, auto = false) {
    if (!isId(current.record?.id)) return;
    const ideaId = current.record.id;
    const result = await call(sceneUrl(index, "video/status") + "?profile=" + encodeURIComponent(assertProfile()));
    if (current.record?.id !== ideaId) return;
    current.videoJobs[index] = result;
    current.videoLastChecked[index] = Date.now();
    if (result.state && result.state !== "none") {
      delete current.videoSubmissionUncertain[videoSceneIdentity(index)];
    }
    render();
    if (current.videoTimers[index]) clearTimeout(current.videoTimers[index]);
    delete current.videoTimers[index];
    if (result.read_only === true || current.record?.status === "Approved") return;
    if (["pending", "generating"].includes(result.state)) {
      current.videoTimers[index] = setTimeout(() => {
        checkSceneVideo(index, true).catch(error => {
          // A status lookup failure must not retry paid generation.
          report("Scene " + (index + 1) + " video status unavailable: " + error.message, true);
        });
      }, 15000);
    } else if (["recovery_polling", "recovery_registering"].includes(result.state)
      && current.videoRecoveryConsent?.[videoSceneIdentity(index)]?.run_id === result.run_id) {
      // The operator approved this exact original run. Keep checking its one
      // durable runner job while this page remains open; never retry its POST.
      current.videoTimers[index] = setTimeout(() => {
        recoverExistingSceneVideo(index, true).catch(error =>
          report("Scene " + (index + 1) + " existing-video recovery: " + error.message, true));
      }, 15000);
    } else if (!auto) {
      report("Scene " + (index + 1) + ": " + videoJobLabel(result));
    }
  }
  async function browseSceneVideoReferences(index, destination, field, kind, role = "subject") {
    const profile = assertProfile();
    destination.replaceChildren(node("p","subtle","Loading profile-owned Asset Manager files…"));
    const res = await call("/api/library?profile=" + encodeURIComponent(profile) + "&limit=100");
    const rows = Array.isArray(res.records) ? res.records : [];
    destination.replaceChildren();
    const search = label(destination,"Search Asset Manager references","","input");
    search.placeholder = "Filter files by name";
    const matches = node("div","story-first-browse-results");
    destination.appendChild(matches);
    const opts = videoOptions(index);
    const show = () => {
      matches.replaceChildren();
      const needle = String(search.value || "").toLowerCase().trim();
      const candidates = rows.filter(row => {
        const mime=String(row.mime_type || "").toLowerCase();
        const type = mime.startsWith("image/") ? "image"
          : mime.startsWith("video/") ? "video"
          : mime.startsWith("audio/") ? "audio" : String(row.media_kind || "").toLowerCase();
        return type===kind && row.google_drive_file_id && !row.do_not_use &&
          ["owned","licensed","cleared","public domain"].includes(String(row.rights_status||"").toLowerCase()) &&
          (!needle || String(row.name||"").toLowerCase().includes(needle));
      }).slice(0,35);
      if (!candidates.length) matches.appendChild(node("p","subtle","No eligible references found in this profile. Upload and classify an original in Asset Manager first."));
      for(const asset of candidates){
        const row=node("div","story-first-asset");
        put(row,node("span","",asset.name||asset.id));
        button("Use reference","secondary-button",()=>{
          const refs=opts.references;
          if(field==="start_frame" || field==="end_frame"){
            refs[field]=asset.id;
            refs.images=[];refs.videos=[];refs.audios=[];
          }else{
            refs.start_frame=null;refs.end_frame=null;
            const list=refs[field];
            if(!list.some(x=>x.asset_id===asset.id)){
              const limit=field==="images"?3:field==="videos"?2:1;
              if(list.length>=limit){report("Only " + limit + " " + kind + " reference(s) allowed in the pilot.",true);return;}
              list.push(field==="images"?{asset_id:asset.id,role}:{asset_id:asset.id});
            }
          }
          render();report("Reference selected. It will be sent to ElevenLabs only after you confirm this video.");
        },row);
        matches.appendChild(row);
      }
    };
    search.addEventListener("input",show);
    show();
  }

  // A browser-wide request lock starts before storyboard save and quote fetch, not
  // just before the paid POST. The Worker independently guards duplicate charges.
  function videoSceneIdentity(index) {
    return String(current.record?.id || "unsaved") + ":" + index;
  }
  function updateVideoRequestProgress(index, message, busyLabel = "Preparing video…") {
    current.videoRequestStatus[index] = message;
    const progress = $("storyFirstVideoProgress-" + index);
    if (progress) {
      const caption = progress.querySelector(".story-first-video-progress-caption");
      if (caption) caption.textContent = message;
      progress.hidden = !message;
      const failed = /No paid generation was started/.test(message);
      progress.classList.toggle("is-active", current.videoRequestBusy);
      progress.classList.toggle("is-complete", !current.videoRequestBusy && !failed);
      progress.classList.toggle("is-error", failed);
      if (failed) progress.scrollIntoView({ block: "center" });
    }
    document.querySelectorAll("[data-story-video-generate]").forEach(control => {
      const sceneIndex = Number(control.dataset.storyVideoGenerate);
      const uncertain = !!current.videoSubmissionUncertain[videoSceneIdentity(sceneIndex)];
      control.disabled = current.videoRequestBusy || uncertain;
      const activeScene = current.videoRequestBusy && sceneIndex === index;
      control.textContent = activeScene ? busyLabel :
        uncertain ? "Check existing video job first" : "Generate video";
      control.setAttribute("aria-busy", String(activeScene));
    });
    report(message);
  }
  // The scene card is a <details> element that status checks rebuild. A cost
  // note inside it disappears. This dialog is attached to the page itself.
  function showVideoCostDialog(index, offer, error) {
    $("storyFirstVideoCostDialog")?.remove();
    const overlay = node("div", "story-first-video-cost-overlay");
    overlay.id = "storyFirstVideoCostDialog";
    const card = node("div", "story-first-video-cost");
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-modal", "true");
    card.setAttribute("aria-label", error ? "AI video unavailable" : "Generate AI video");
    if (error) {
      card.appendChild(node("p", "story-first-video-cost-title", "Video was not started"));
      card.appendChild(node("p", "", "No paid generation was started. " + error));
      button("Close", "primary-button", () => overlay.remove(), card);
    } else {
      const quoted = offer.quote;
      card.appendChild(node("p", "story-first-video-cost-title", "Generate this video"));
      card.appendChild(node("p", "",
        "ElevenLabs does not return a credit cost before this video starts. One " +
        quoted.duration_secs + "-second " + quoted.aspect_ratio + " " +
        quoted.resolution + " " + quoted.model_id +
        (quoted.generate_audio ? " clip with sound" : " clip without sound") +
        (offer.refCount ? ". " + offer.refCount + " reference(s) will be transferred from Asset Manager." : ".") +
        " Confirming charges your ElevenLabs account for this one clip."));
      const costActions = node("div", "story-first-video-cost-actions");
      button("Generate this video", "primary-button", () =>
        submitApprovedSceneVideo(index).catch(e => report(e.message, true)), costActions);
      const cancel = button("Don't generate", "secondary-button", () => {
        current.videoCostOffer = null;
        overlay.remove();
        updateVideoRequestProgress(index, "Scene " + (index + 1) +
          ": Cancelled. No paid generation submitted.");
      }, costActions);
      card.appendChild(costActions);
    }
    overlay.addEventListener("click", event => {
      if (event.target !== overlay) return;
      current.videoCostOffer = null;
      overlay.remove();
    });
    overlay.appendChild(card);
    document.body.appendChild(overlay);
    const actions = [...card.querySelectorAll("button")];
    (actions[actions.length - 1] || actions[0])?.focus();
  }
  async function generateSceneVideo(index) {
    if (current.busy || current.videoRequestBusy ||
      current.videoSubmissionUncertain[videoSceneIdentity(index)]) return;
    const scene = readForm().scenes[index];
    const promptText = String(scene.ai_prompt || "").trim();
    if (promptText.length < 12 || promptText.length > 5000) {
      const message = "Video prompt must contain 12–5,000 characters.";
      updateVideoRequestProgress(index, "Scene " + (index + 1) +
        ": No paid generation was started. " + message);
      showVideoCostDialog(index, null, message);
      throw new Error(message + " No paid generation was submitted.");
    }
    // Synchronously lock every Generate button before ANY network call.
    current.videoCostOffer = null;
    $("storyFirstVideoCostDialog")?.remove();
    current.videoRequestBusy = true;
    const number = index + 1;
    let offered = false;
    updateVideoRequestProgress(index, "Scene " + number + ": Saving storyboard before generation…", "Saving storyboard…");
    try {
      await save();
      const opts = videoOptions(index), profile = assertProfile();
      const request = { prompt: scene.ai_prompt, model_id: opts.model_id,
        duration_secs: opts.duration_secs, aspect_ratio: opts.aspect_ratio, resolution: opts.resolution,
        generate_audio: opts.generate_audio, negative_prompt: opts.negative_prompt,
        references: opts.references, content_profile_id: profile };
      updateVideoRequestProgress(index, "Scene " + number + ": Checking this clip. No paid generation submitted.",
        "Checking clip…");
      const quoted = await call(sceneUrl(index, "video/quote") + "?profile=" + encodeURIComponent(profile), {
        method: "POST", body: JSON.stringify(request),
      });
      const quote = quoted.quote;
      if (!quote?.enabled || !quote.quote_id) {
        throw new Error(quote?.reason || "AI video is unavailable. No paid generation was submitted.");
      }
      const refCount = Object.values(quote.references || {}).flat().filter(Boolean).length;
      current.videoCostOffer = { index, quote, request, profile, refCount };
      current.videoRequestStatus[index] = "Scene " + number +
        ": Confirm generation below. ElevenLabs does not quote credits first. Nothing has been charged.";
      offered = true;
    } catch (error) {
      current.videoCostOffer = null;
      updateVideoRequestProgress(index, "Scene " + number +
        ": No paid generation was started. " + error.message);
      showVideoCostDialog(index, null, error.message);
      throw error;
    } finally {
      current.videoRequestBusy = false;
      updateVideoRequestProgress(index, current.videoRequestStatus[index]);
      if (offered && current.videoCostOffer) showVideoCostDialog(index, current.videoCostOffer, null);
    }
  }
  async function submitApprovedSceneVideo(index) {
    const offer = current.videoCostOffer;
    if (!offer || offer.index !== index || !offer.quote?.quote_id) {
      throw new Error("Confirm this video again before generating. No paid generation was submitted.");
    }
    if (current.busy || current.videoRequestBusy ||
      current.videoSubmissionUncertain[videoSceneIdentity(index)]) return;
    current.videoCostOffer = null;
    $("storyFirstVideoCostDialog")?.remove();
    current.videoRequestBusy = true;
    const number = index + 1;
    let paidPostStarted = false, paidReceiptReceived = false;
    updateVideoRequestProgress(index, "Scene " + number + ": Submitting one approved paid generation. Do not retry.",
      "Submitting one video…");
    try {
      // Even if the transport fails after this point, never allow a second click.
      paidPostStarted = true;
      const result = await call(sceneUrl(index, "video/start") + "?profile=" + encodeURIComponent(offer.profile), {
        method: "POST", body: JSON.stringify({ ...offer.request, quote_id: offer.quote.quote_id,
          approve_paid_generation: true }),
      });
      paidReceiptReceived = true;
      // Keep the button locked even if a subsequent status read temporarily says "none".
      // A confirmed non-none provider job releases this conservative local hold.
      current.videoSubmissionUncertain[videoSceneIdentity(index)] = true;
      current.videoJobs[index] = result;
      updateVideoRequestProgress(index, "Scene " + number + ": Generation receipt received. Checking existing job…",
        "Checking status…");
      render();
      await checkSceneVideo(index, true);
      updateVideoRequestProgress(index, "Scene " + number + ": " +
        videoJobLabel(current.videoJobs[index]) + ". No second generation will be submitted.");
    } catch (error) {
      if (paidPostStarted && !paidReceiptReceived) {
        current.videoSubmissionUncertain[videoSceneIdentity(index)] = true;
        updateVideoRequestProgress(index, "Scene " + number +
          ": Paid submission status is uncertain. Do NOT generate again; select Check Existing Video Job.");
      } else if (paidReceiptReceived) {
        updateVideoRequestProgress(index, "Scene " + number +
          ": Generation was submitted once, but status check failed. Use Refresh Video Status, not Generate.");
      } else {
        updateVideoRequestProgress(index, "Scene " + number +
          ": No paid generation was started. " + error.message);
      }
      throw error;
    } finally {
      current.videoRequestBusy = false;
      updateVideoRequestProgress(index, current.videoRequestStatus[index]);
    }
  }
  async function reconcileUnbilledVideoAttempt(index) {
    if (current.busy || current.videoRequestBusy) return;
    const job = current.videoJobs[index];
    if (!job || job.state !== "submission_uncertain" || !job.run_id)
      throw new Error("Refresh the exact uncertain video job before administrator reconciliation.");
    if (current.record?.id !== "recTgiblVhRnCfNuf" || index !== 0 ||
        assertProfile() !== "recT2rbKX3MF7cVFU") {
      throw new Error("This one-time unbilled reconciliation is limited to Chicago River Idea 2217, Scene 1.");
    }
    const reviewed = confirm(
      "ADMINISTRATOR RECOVERY · IDEA 2217 · SCENE 1" +
      "\n\nElevenLabs seven-day request log showed GET only, no video POST." +
      "\nYou confirmed ZERO video credits were charged and no generated video exists." +
      "\n\nPreserve an immutable audit copy of attempt 1 and mark it UNBILLED / FAILED?" +
      "\nThis action does NOT submit or retry a generation. New billing will require a separate quote and explicit approval."
    );
    if (!reviewed) return;
    current.busy = true;
    report("Archiving the unbilled attempt and reconciling its existing Studio reservation. No provider call.");
    try {
      const result = await call(sceneUrl(index, "video/reconcile-unbilled") +
        "?profile=" + encodeURIComponent(assertProfile()), {
        method:"POST", body:JSON.stringify({
          content_profile_id: assertProfile(),
          expected_run_id: job.run_id,
          acknowledgement:"RECONCILE-UNBILLED-2217-SCENE-1",
          provider_post_absent_confirmed:true,
          no_charge_confirmed:true,
          no_provider_generation_confirmed:true,
        }),
      });
      if (!result.audit_preserved || result.paid_generation_submitted !== false ||
          result.state !== "failed") {
        throw new Error("Reconciliation response was incomplete; refresh status. Do not generate again.");
      }
      current.videoJobs[index] = result;
      delete current.videoSubmissionUncertain[videoSceneIdentity(index)];
      current.videoRequestStatus[index] = "Attempt 1 archived as unbilled; no charge was made. Review a fresh quote before any new video.";
      render();
      report("Unbilled attempt archived with audit evidence. New generation remains separate and requires a new quote and approval.");
    } finally {
      current.busy = false;
    }
  }
  async function decideSceneVideo(index, action) {
    if (current.busy) return;
    const scene = readForm().scenes[index], profile = assertProfile();
    const video = current.videoJobs[index];
    if (!video || (video.state !== "awaiting_review" && video.state !== "registered")) {
      throw new Error("No completed video is awaiting this decision.");
    }
    let mediaOverride = false;
    if (action === "accept" && scene.media === "still") {
      mediaOverride = confirm("This scene requests a STILL. Explicitly use this generated VIDEO clip instead?");
      if (!mediaOverride) return;
    } else if (action === "accept" && !confirm("Accept this AI-generated video into the Drive-backed Asset Manager and this exact scene?")) return;
    let audioAck = false;
    if (action === "accept" && video.generate_audio === true) {
      audioAck = confirm("This AI clip contains a generated soundtrack. Studio narration and music may overlap. Explicitly accept this clip and review its audio mix before publishing?");
      if (!audioAck) return;
    }
    await save();
    current.busy = true;
    try {
      report(action === "accept" ? "Registering video in Drive and Supabase…" : "Declining generated video…");
      await call(sceneUrl(index, "video/" + action) + "?profile=" + encodeURIComponent(profile), {
        method: "POST", body: JSON.stringify({ content_profile_id: profile, media_override: mediaOverride,
          audio_mix_acknowledged: audioAck }),
      });
      await reloadIdea();
      await checkSceneVideo(index, true);
      report(action === "accept" ? "AI video accepted and saved to this scene and Asset Manager." :
        "AI video declined. Another generation requires a new explicit quote and approval.");
    } catch (error) {
      // A Drive/Asset Manager failure can leave the durable R2 job in 'accepting'.
      // Never keep showing the previous 'awaiting_review' Accept button after a 409.
      // This is a read-only status request, never another paid ElevenLabs call.
      try { await checkSceneVideo(index, true); }
      catch (statusError) { console.warn("Could not refresh original video job after accept failure", statusError); }
      throw error;
    } finally { current.busy = false; }
  }
  async function recoverExistingSceneVideo(index, auto = false) {
    if (current.busy || current.videoRequestBusy) return;
    const video = current.videoJobs[index], scene = current.story?.scenes?.[index];
    if (!video?.run_id || !video.recoverable || !scene)
      throw new Error("Refresh Video Status to locate the original paid clip first.");
    const profile = assertProfile();
    const identity = videoSceneIdentity(index);
    current.videoRecoveryConsent ||= {};
    const prior = current.videoRecoveryConsent[identity];
    let mediaOverride = prior?.run_id === video.run_id && prior.media_override === true;
    let audioAcknowledged = prior?.run_id === video.run_id && prior.audio_acknowledged === true;
    if (auto) {
      // Never auto-submit an upload unless a human accepted this exact run in
      // the current session. The server also enforces its durable no-retry CAS.
      if (prior?.run_id !== video.run_id) return;
    } else {
      if (scene.media === "still") {
        mediaOverride = confirm("This scene requests a STILL. Recover the previously accepted VIDEO clip instead?");
        if (!mediaOverride) return;
      } else if (!confirm("Recover and select the EXISTING paid ElevenLabs clip? Studio checks R2, Drive and Asset Manager before any transfer. No second ElevenLabs generation or charge.")) return;
      if (video.generate_audio) {
        audioAcknowledged = confirm("This clip contains generated audio. Confirm you will review its soundtrack against narration and music.");
        if (!audioAcknowledged) return;
      }
      current.videoRecoveryConsent[identity] = {
        run_id:video.run_id, media_override:mediaOverride, audio_acknowledged:audioAcknowledged,
      };
    }
    const originalIdea = current.record.id;
    current.busy = true;
    report("Scene " + (index + 1) + ": reconciling the original MP4 and Drive registration. No new ElevenLabs request.");
    try {
      const result = await call(sceneUrl(index, "video/recover") + "?profile=" + encodeURIComponent(profile), {
        method: "POST", body: JSON.stringify({
          content_profile_id:profile,
          expected_run_id:video.run_id,
          media_override:mediaOverride,
          audio_mix_acknowledged:audioAcknowledged,
        }),
        timeoutMs: 45000,
      });
      if (current.record?.id !== originalIdea) return;
      if (result.paid_generation_submitted !== false)
        throw new Error("Recovery did not confirm the no-generation guarantee. Refresh status.");
      if (result.state === "accepted") {
        delete current.videoRecoveryConsent?.[identity];
        await reloadIdea();
        await checkSceneVideo(index, true);
        report("Scene " + (index + 1) + ": Original video recovered and selected in Asset Manager. No new ElevenLabs charge.");
      } else {
        await checkSceneVideo(index, true);
        report(result.message || ("Scene " + (index + 1) + ": " + videoJobLabel(result)));
      }
    } catch (error) {
      try { await checkSceneVideo(index, true); } catch {}
      throw error;
    } finally {
      current.busy = false;
      // Status refresh re-renders while the request lock is held. Unlock the
      // recovery action before leaving so a later manual retry stays usable.
      render();
    }
  }
  function keyTerms(value) {
    return [...new Set(String(value || "").toLowerCase().replace(/[^a-z0-9 ]+/g," ").split(/\s+/)
      .filter(s=>s.length>=4 && !["with","from","then","this","that","scene","still","video",
        "image","photo","through","looking","view","chicago","downtown","early","quiet"].includes(s)))];
  }
  function eligibility(scene, asset) {
    if (!asset || asset.content_profile_id !== assertProfile() || asset.do_not_use ||
        !asset.google_drive_file_id || !["available","ready"].includes(String(asset.status||"").toLowerCase()) ||
        !["owned","licensed","public domain","cleared"].includes(String(asset.rights_status||"").toLowerCase()))
      return false;
    if (scene.media === "clip" && asset.media_kind !== "video") return false;
    if (scene.media === "still" && asset.media_kind === "video") return false;
    return true;
  }
  function credibleMatches(scene, rows) {
    const requirement = String(scene.visual||"").toLowerCase();
    const terms = keyTerms(scene.visual);
    const mustTime = [
      ["sunrise",["sunrise","dawn","daybreak","morning"]],
      ["sunset",["sunset","dusk","twilight","evening"]],
      ["night",["night","nighttime","after dark"]],
      ["pre-dawn",["dawn","predawn","blue hour","morning"]]
    ].filter(([token])=>requirement.includes(token)).map(([,valid])=>valid);
    return rows.filter(asset=>eligibility(scene,asset)).map(asset=>{
      const metadata=[asset.name,asset.description,asset.location].filter(Boolean).join(" ").toLowerCase();
      if (mustTime.some(group=>!group.some(x=>metadata.includes(x)))) return null;
      if (requirement.includes("sunrise") && /noon|midday|afternoon|sunset/.test(metadata)) return null;
      if (requirement.includes("empty") && /crowded|busy|packed/.test(metadata)) return null;
      const hits=terms.filter(term=>metadata.includes(term));
      if (hits.length<Math.min(2,terms.length)) return null;
      return {...asset,score:hits.length,reason:"Matched: "+hits.slice(0,3).join(", "),
        confidence:hits.length>=3?"Strong keywords":"Review composition"};
    }).filter(Boolean).sort((a,b)=>b.score-a.score).slice(0,3);
  }
  // Operator-entered searches must put visible title/location matches ahead of
  // broad catalog/AI keyword matches. Preserve all eligibility and profile guards.
  function rankSceneBrowseResults(scene, rows, search) {
    const needle = String(search || "").trim().toLowerCase().replace(/\s+/g, " ");
    return rows.filter(row => eligibility(scene, row)).map((row, order) => {
      if (!needle) return { ...row, reason: "Browse result; manually verify visual", _browseRank: 0, _browseOrder: order };
      const name = String(row.name || "").toLowerCase();
      const location = String(row.location || "").toLowerCase();
      const description = String(row.description || "").toLowerCase();
      const terms = needle.split(/\s+/).filter(Boolean);
      const fullText = [name, location, description].join(" ");
      const allTerms = terms.length > 1 && terms.every(term => fullText.includes(term));
      const score = name.includes(needle) ? 100
        : location.includes(needle) ? 80
        : description.includes(needle) ? 60
        : allTerms ? 40 : 10;
      const reason = score === 100 ? "Asset name matches search"
        : score === 80 ? "Location matches search"
        : score === 60 ? "Description matches search"
        : score === 40 ? "Metadata matches search terms"
        : "Catalog keyword match; verify visual";
      return { ...row, reason, _browseRank: score, _browseOrder: order };
    }).sort((a, b) => b._browseRank - a._browseRank || a._browseOrder - b._browseOrder)
      .slice(0, 50);
  }

  async function findSceneAssets(index, search=null, browse=false) {
    const scene=current.story.scenes[index];
    const query=search===null?keyTerms(scene.visual).slice(0,6).join(" "):String(search||"").trim();
    const route="/api/library?profile="+encodeURIComponent(assertProfile())+"&limit="+(browse && query ? "100" : "50")+
      (query?"&q="+encodeURIComponent(query):"");
    const result=await call(route);
    if (!Array.isArray(result.records)) throw new Error("Asset Manager catalog unavailable");
    return browse ? rankSceneBrowseResults(scene, result.records, query) :
      credibleMatches(scene,result.records);
  }
  function discoverScene(index) {
    if (current.attempted.has(index)) return;
    const original=current.story;
    current.attempted.add(index);
    findSceneAssets(index).then(rows=>{
      if(current.story!==original)return;
      current.candidates[index]=rows;
      const shot=current.story.scenes[index];
      shot.candidate_assets=rows.map(a=>({id:a.id,reason:a.reason}));
      if (rows.length && !shot.candidate_asset_id) shot.candidate_asset_id=rows[0].id;
      render();
    }).catch(err=>{
      if(current.story!==original)return;
      current.candidates[index]=[];
      report("Scene "+(index+1)+" search failed: "+err.message,true);render();
    });
  }
  async function selectSceneAsset(index, asset) {
    if (current.busy) throw new Error("A storyboard save is already in progress. Retry when it finishes.");
    const profile = assertProfile();
    if (!current.story?.scenes?.[index] || !eligibility(current.story.scenes[index], asset))
      throw new Error("Media type, ownership, rights or Drive availability is not eligible.");
    // The Worker deliberately rejects selected assets on initial Idea creation.
    // Create the unselected Idea first, then PATCH the approved selection.
    // Never retry an ambiguous POST: save() already handles that boundary.
    if (!current.record?.id) {
      await save();
      if (assertProfile() !== profile) throw new Error("Profile changed while saving. Reopen the saved Idea.");
    }
    const shot = current.story.scenes[index];
    const prior = JSON.parse(JSON.stringify(shot));
    const previousName = current.selectedAssetNames[asset.id];
    shot.assigned_asset_id = asset.id;
    shot.assigned_asset_name = String(asset.name || asset.filename || asset.title || "").trim();
    shot.selected_approved = true;
    shot.decision = "library";
    shot.state = "media_approved";
    shot.media_override = false;
    current.selectedAssetNames[asset.id] = shot.assigned_asset_name;
    try {
      const saved = await save();
      const confirmed = storyNotesFromRecord(saved)?.scenes?.[index];
      if (confirmed?.assigned_asset_id !== asset.id || confirmed?.selected_approved !== true ||
          confirmed?.state !== "media_approved") {
        const error = new Error("Studio did not confirm the selected image. Reopen the saved Idea and verify before retrying.");
        error.saveUnconfirmed = true;
        throw error;
      }
      render();
      report("Scene " + (index + 1) + " selected image saved and verified in Supabase.");
    } catch (err) {
      // Keep search results open on failure instead of silently closing the
      // picker and showing a different suggested thumbnail.
      if (!err.saveUnconfirmed) {
        Object.assign(shot, prior);
        if (previousName === undefined) delete current.selectedAssetNames[asset.id];
        else current.selectedAssetNames[asset.id] = previousName;
      }
      throw err;
    }
  }
  async function uploadScene(index, file) {
    if(!file||current.busy)return;
    if(!/^image\/|^video\//.test(file.type))throw new Error("Select a supported image or video clip.");
    if(file.size>95*1024*1024)throw new Error("For large clips, use Save & Open Asset Manager.");
    await save();
    current.busy=true;current.pendingUpload[index]="Starting upload…";render();
    try {
      const form=new FormData();
      form.append("content_profile_id",assertProfile());form.append("files",file,file.name);
      form.append("batch_name",(current.title+" Scene "+(index+1)).slice(0,110));
      form.append("description",current.story.scenes[index].visual);
      const result=await new Promise((resolve,reject)=>{
        const xhr=new XMLHttpRequest();
        xhr.open("POST",root+"/api/library?profile="+encodeURIComponent(assertProfile()),true);
        xhr.withCredentials=true;
        xhr.upload.onprogress=e=>{if(e.lengthComputable){
          current.pendingUpload[index]=file.name+" · "+Math.round(e.loaded*100/e.total)+"% transferred";
          render();
        }};
        xhr.onerror=()=>reject(new Error("Upload interrupted; nothing was assigned."));
        xhr.onabort=()=>reject(new Error("Upload cancelled; nothing was assigned."));
        xhr.onload=()=>{
          let data={};try{data=JSON.parse(xhr.responseText)}catch{}
          if(xhr.status>=200&&xhr.status<300&&data.ok!==false)resolve(data);
          else reject(new Error(data.error||"Asset Manager upload failed ("+xhr.status+")"));
        };
        xhr.send(form);
      });
      const asset=result.records?.[0];
      if(!isId(asset?.id)||asset.content_profile_id!==assertProfile())
        throw new Error("Upload registered without a verified profile. Find it through Choose Existing Asset.");
      current.candidates[index]=[asset];current.attempted.add(index);
      report("Upload registered. Preview and select "+asset.name+" for this scene.");
    }finally{current.pendingUpload[index]="";current.busy=false;render();}
  }
  // Native details/summary provides keyboard and touch activation without
  // changing scene data. The open set survives background candidate rerenders.
  function sceneDisclosure(index) {
    const card = node("details", "story-first-shot");
    card.open = current.expandedScenes.has(index);
    card.addEventListener("toggle", () => {
      if (!card.isConnected) return; // Ignore late events on discarded cards.
      if (card.open) current.expandedScenes.add(index);
      else current.expandedScenes.delete(index);
    });
    return card;
  }
  function render() {
    const workspace = $("storyFirstWorkspace");
    workspace.hidden = !current.story;
    if (!current.story) return;
    $("storyFirstTitle").value=current.title;
    $("storyFirstSummary").value=current.summary;
    const scenes=current.story.scenes;
    const selected=scenes.filter(row=>row.selected_approved===true && isId(row.assigned_asset_id)).length;
    $("storyFirstProgress").textContent=selected+" of "+scenes.length+
      " scenes have selected media — "+(scenes.length-selected)+" still need attention.";
    const handoff=$("storyFirstProduction");
    const approved=current.record?.status==="Approved";
    const promoted=current.record?.status==="Promoted"||Boolean(current.record?.promoted_content_record_id)||Boolean(current.record?.content_item_links?.length);
    if(handoff){handoff.hidden=selected!==scenes.length||promoted;handoff.disabled=selected!==scenes.length||storyboardHandoffBusy||promoted;
      handoff.textContent=approved?"Resume Production Handoff":"Prepare for Production";
      handoff.title=handoff.disabled?"Select verified media for every scene":approved?"Check and resume the existing approved Production Request without editing media":"Explicitly approve the completed storyboard for Production";}
    if(approved&&!promoted) $("storyFirstProgress").textContent+=" · Approved — use Resume Production Handoff to check the existing request.";
    if(promoted) $("storyFirstProgress").textContent+=" · In Production — follow the existing content in Production or Approval Factory.";
    const list=$("storyFirstShots");
    list.replaceChildren();
    function previewAsset(parent, asset, text) {
      const wrap=node("div","story-first-candidate");
      const img=node("img","story-first-candidate-img");
      const proxyPreview=root+"/api/media-assets/"+encodeURIComponent(asset.id)+"/preview";
      img.src=proxyPreview;
      img.loading="lazy";img.alt="Library preview for "+String(asset.name||"media");
      const desc=node("div","story-first-candidate-desc");
      put(desc,node("strong","",asset.name||"Asset"),
        node("small","",asset.media_kind==="video"?"Video clip":"Still image"));
      if(asset.reason)put(desc,node("small","",asset.reason));
      if(text)put(desc,node("small","",text));
      const open=node("a","story-first-preview","View preview");
      open.href=proxyPreview;open.target="_blank";open.rel="noopener noreferrer";
      put(desc,open);
      const driveId=String(asset.google_drive_file_id||"").trim();
      const hasDriveId=/^[A-Za-z0-9_-]{10,}$/.test(driveId);
      const driveView=hasDriveId?"https://drive.google.com/file/d/"+encodeURIComponent(driveId)+"/view":"";
      const thumbnail=hasDriveId?"https://drive.google.com/thumbnail?id="+encodeURIComponent(driveId)+"&sz=w640":"";
      let attemptedDriveThumbnail=false;
      img.addEventListener("error",()=>{
        if(!attemptedDriveThumbnail && thumbnail){
          attemptedDriveThumbnail=true;
          img.src=thumbnail;
          return;
        }
        img.hidden=true;
        if(!wrap.querySelector(".story-first-preview-unavailable")){
          wrap.insertBefore(node("div","story-first-preview-unavailable","Preview unavailable"),img);
          desc.appendChild(node("small","story-first-preview-warning",
            "Thumbnail could not load. Verify the original in Google Drive before selecting."));
        }
        if(driveView){open.href=driveView;open.textContent="View original in Drive";}
        else {open.href=proxyPreview;open.textContent="Retry preview";}
      });
      img.addEventListener("load",()=>{
        if(attemptedDriveThumbnail && img.naturalWidth>0 && driveView){
          open.href=driveView;open.textContent="View original in Drive";
        }
      });
      const choose = button("Select", "secondary-button", async () => {
        choose.disabled = true;
        choose.textContent = "Saving selection…";
        desc.querySelector(".story-first-select-error")?.remove();
        try {
          await selectSceneAsset(asset._index, asset);
        } catch (error) {
          const message = "Scene " + (asset._index + 1) + " image not selected: " + error.message;
          report(message, true);
          const inline = node("p", "form-message error-text story-first-select-error", message);
          inline.setAttribute("role", "alert");
          desc.appendChild(inline);
        } finally {
          choose.disabled = false;
          choose.textContent = "Select";
        }
      }, desc);
      put(wrap,img,desc);parent.appendChild(wrap);
    }
    // All editorial controls remain the same inputs and save to the same canonical storyboard.
    // Only their presentation changes: a compact icon/label column with a full-width editor.
    function sceneIcon(kind) {
      const ns="http://www.w3.org/2000/svg";
      const svg=document.createElementNS(ns,"svg");
      svg.setAttribute("viewBox","0 0 24 24");
      svg.setAttribute("fill","none");
      svg.setAttribute("stroke","currentColor");
      svg.setAttribute("stroke-width","1.8");
      svg.setAttribute("stroke-linecap","round");
      svg.setAttribute("stroke-linejoin","round");
      svg.setAttribute("aria-hidden","true");
      svg.classList.add("story-first-field-icon");
      // Desktop mouse hover has a native SVG tooltip; on touch, the
      // adjacent visible field label provides the same meaning.
      const help={
        timing:"Scene timing: the start and end of this shot, in seconds.",
        visual:"Required visual: the shot this story needs, independent of the media library.",
        voice:"Voiceover: the narration spoken during this shot.",
        media:"Preferred media: choose a still image or a real video clip.",
        sourcing:"Media sourcing: choose library media, AI imagery, or your own upload."
      };
      const title=document.createElementNS(ns,"title");
      title.textContent=help[kind]||"Scene field";
      svg.appendChild(title);
      const shapes={
        timing:[["circle",{cx:"12",cy:"12",r:"9"}],["path",{d:"M12 7v5l3 2"}]],
        visual:[["rect",{x:"3",y:"3",width:"18",height:"18",rx:"2"}],["circle",{cx:"8.5",cy:"8.5",r:"1.5"}],["path",{d:"m21 15-5-5L5 21"}]],
        voice:[["rect",{x:"9",y:"2",width:"6",height:"12",rx:"3"}],["path",{d:"M5 10a7 7 0 0 0 14 0M12 17v5m-4 0h8"}]],
        media:[["path",{d:"m12 2 9 5-9 5-9-5 9-5M3 12l9 5 9-5M3 17l9 5 9-5"}]],
        sourcing:[["rect",{x:"3",y:"4",width:"18",height:"16",rx:"2"}],["path",{d:"M3 10h18m-12 0v10"}]],
      };
      (shapes[kind]||shapes.visual).forEach(([tag,attributes])=>{
        const item=document.createElementNS(ns,tag);
        Object.entries(attributes).forEach(([key,value])=>item.setAttribute(key,value));
        svg.appendChild(item);
      });
      return svg;
    }
    function sceneField(parent,kind,title,value,type="textarea") {
      const field=label(parent,title,value,type);
      const row=field.parentElement;
      row.classList.add("story-first-scene-field","story-first-scene-field--"+kind);
      row.prepend(sceneIcon(kind));
      if(kind==="visual") {
        const heading=row.querySelector("span");
        heading.textContent="Required visual";
        heading.appendChild(node("small","story-first-field-hint","Do not change just to fit library media"));
      }
      if(field.tagName==="TEXTAREA") {
        field.rows=3;
        const grow=()=>{
          field.style.height="auto";
          field.style.height=Math.min(Math.max(field.scrollHeight,88),260)+"px";
        };
        field.addEventListener("input",grow);
      }
      return field;
    }
    scenes.forEach((shot,index)=>{
      const card=sceneDisclosure(index);
      const statusText=shot.selected_approved&&isId(shot.assigned_asset_id)?"Media Selected":
        ["pending","generating","accepting","registered","submission_uncertain"].includes(current.videoJobs[index]?.state)
          ? videoJobLabel(current.videoJobs[index]) :
        current.videoJobs[index]?.state === "accepted" ? "Acceptance Needs Reconciliation" :
        current.videoJobs[index]?.state==="awaiting_review" ? "Awaiting Video Review" :
        current.pendingUpload[index]?"Uploading Media":
        shot.generated_master_id?"Awaiting Image Review":
        shot.decision==="capture"?"Awaiting Your Media":
        current.candidates[index]?.length?"Candidates Available":
        shot.decision==="ai"?"Awaiting AI Generation":"Missing Media";
      const statusClass=shot.selected_approved&&isId(shot.assigned_asset_id)?"is-ready":
        current.videoJobs[index]?.state === "awaiting_review" ? "is-review" :
        current.pendingUpload[index]?"is-uploading":
        shot.generated_master_id?"is-review":
        current.candidates[index]?.length?"is-candidates":"is-pending";
      const hero=node("summary","story-first-shot-hero");
      hero.title="Expand or collapse Scene "+(index+1)+" details";
      const thumb=node("div","story-first-shot-thumbnail");
      let previewUrl="",previewNote="Visual not selected";
      if(shot.selected_approved&&isId(shot.assigned_asset_id)) {
        previewUrl=root+"/api/media-assets/"+encodeURIComponent(shot.assigned_asset_id)+"/preview";
        previewNote="Selected scene media";
      }else if(shot.generated_master_id&&!shot.rejected_ai_ids?.includes(shot.generated_master_id)){
        previewUrl=root+sceneUrl(index,"preview/"+encodeURIComponent(shot.generated_master_id));
        previewNote="AI image · awaiting review";
      }else if(current.candidates[index]?.[0]?.id) {
        previewUrl=root+"/api/media-assets/"+encodeURIComponent(current.candidates[index][0].id)+"/preview";
        previewNote="Library suggestion · not selected";
      }
      if(previewUrl){
        const preview=node("img","story-first-shot-thumbnail-image");
        preview.src=previewUrl;preview.loading="lazy";preview.alt=previewNote;
        preview.onerror=()=>{preview.remove();thumb.classList.add("story-first-shot-thumbnail--empty");};
        thumb.appendChild(preview);
      }else{
        thumb.classList.add("story-first-shot-thumbnail--empty");
      }
      thumb.appendChild(node("span","story-first-thumbnail-note",previewNote));
      const heroCopy=node("div","story-first-shot-hero-copy");
      const topLine=node("div","story-first-shot-title-line");
      // Card hero shows only the scene number. Timing, visual, and voiceover are
      // already rendered in the fields below — never dump them into the title.
      const title=node("h3","story-first-shot-title","Scene "+(index+1));
      const timeBadge=node("span","story-first-time-pill",clock(shot.time));
      put(topLine,title,timeBadge);
      const statusBadge=node("span","story-first-status-chip "+statusClass,statusText);
      statusBadge.setAttribute("role","status");
      put(heroCopy,topLine,statusBadge);
      const caret=node("span","story-first-shot-caret","⌄");
      caret.setAttribute("aria-hidden","true");
      put(hero,thumb,heroCopy,caret);
      card.appendChild(hero);
      const time=sceneField(card,"timing","Scene timing (start-end seconds)",shot.time,"input");
      time.maxLength=24;
      time.oninput=()=>{shot.time=time.value;markEditing();};
      const visual=sceneField(card,"visual","Required visual — do not change just to fit library media",shot.visual);
      visual.maxLength=8000;
      visual.oninput=()=>{shot.visual=visual.value;current.attempted.delete(index);delete current.candidates[index];markEditing();};
      const voice=sceneField(card,"voice","Voiceover / narration",shot.voiceover||"");
      voice.maxLength=4000;
      voice.oninput=()=>{shot.voiceover=voice.value;markEditing();};
      if (shot.on_screen_text || shot.on_screen_text_instagram) {
        const overlay=sceneField(card,"overlay","Required on-screen text",shot.on_screen_text||"");
        overlay.maxLength=1000;
        overlay.oninput=()=>{shot.on_screen_text=overlay.value;markEditing();};
      }
      if (shot.on_screen_text_instagram) {
        const overlayIg=sceneField(card,"overlay","Instagram on-screen text alternative",shot.on_screen_text_instagram);
        overlayIg.maxLength=1000;
        overlayIg.oninput=()=>{shot.on_screen_text_instagram=overlayIg.value;markEditing();};
      }
      if (shot.voiceover_instagram) {
        const voiceIg=sceneField(card,"voice","Instagram-specific voiceover alternative",shot.voiceover_instagram);
        voiceIg.maxLength=4000;
        voiceIg.oninput=()=>{shot.voiceover_instagram=voiceIg.value;markEditing();};
      }
      if (shot.music_only_last_seconds) {
        card.appendChild(node("p","subtle","Keep the final "+shot.music_only_last_seconds+
          " seconds of this scene narration-free, with music only."));
      }
      const media=sceneField(card,"media","Preferred media","", "select");
      [["still","Still image"],["clip","Real video clip"],["still_or_clip","Still or clip"]]
        .forEach(([key,text])=>media.add(new Option(text,key)));
      media.value=shot.media==="video"?"clip":shot.media||"still_or_clip";
      media.addEventListener("change",()=>{shot.media=media.value;current.attempted.delete(index);
        delete current.candidates[index];render();markEditing();});
      if(shot.selected_approved && isId(shot.assigned_asset_id)){
        const selectedArea=node("div","story-first-selected");
        const chosen={id:shot.assigned_asset_id,name:"Selected media for scene "+(index+1)};
        const img=node("img","story-first-candidate-img");
        img.src=root+"/api/media-assets/"+encodeURIComponent(chosen.id)+"/preview";
        img.alt="Selected media for this scene";img.loading="lazy";
        const assetLists = [current.libraryRows, current.wideResults[index], current.candidates[index], [current.uploadedAssets[index]]];
        const selectedAsset = assetLists.flat().find(asset => asset && asset.id === chosen.id);
        const selectedName = String(selectedAsset?.name || selectedAsset?.filename || selectedAsset?.title ||
          current.selectedAssetNames[chosen.id] || shot.assigned_asset_name || "").trim();
        put(selectedArea,img,node("p","subtle","Selected Media Asset: "+(selectedName || "Selected asset")));
        button("Change selected media","secondary-button",()=>{
          shot.selected_approved=false;shot.assigned_asset_id=null;shot.assigned_asset_name="";shot.media_override=false;
          render();markEditing();
        },selectedArea);
        card.appendChild(selectedArea);
      }
      const mode=sceneField(card,"sourcing","Media sourcing","", "select");
      [["unassigned","Choose a source"],["library","Choose library asset"],
       ["ai","Generate AI Image or Video"],["capture","I'll Supply the Media"]]
        .forEach(([key,text])=>mode.add(new Option(text,key)));
      mode.value=["library","ai","capture"].includes(shot.decision)?shot.decision:"unassigned";
      const actions=node("div","story-first-shot-detail");
      function renderAssets(area, assets, titleText) {
        area.appendChild(node("p","story-first-asset-heading",titleText));
        if(!assets?.length){area.appendChild(node("p","subtle","No credible recommendations. The required scene remains unchanged."));return;}
        assets.slice(0,3).forEach(asset=>previewAsset(area,{...asset,_index:index}));
      }
      function renderActions(){
        actions.replaceChildren();
        if(current.pendingUpload[index])actions.appendChild(node("p","story-first-upload-progress",
          current.pendingUpload[index]));
        const videoJob = current.videoJobs[index];
        if (shot.selected_approved && isId(shot.assigned_asset_id)) {
          actions.appendChild(node("p", "subtle", "Media selected and saved. Choose Change selected media before generating anything new."));
          return;
        }
        if (videoJob && !["none", "declined", "failed"].includes(videoJob.state)) {
          actions.appendChild(node("p", "story-first-asset-heading", videoJobLabel(videoJob)));
          if (videoJob.message || videoJob.error) {
            actions.appendChild(node("p", "form-message", videoJob.message || videoJob.error));
          }
          if (videoJob.state === "submission_uncertain" &&
              current.record?.id === "recTgiblVhRnCfNuf" && index === 0 &&
              assertProfile() === "recT2rbKX3MF7cVFU") {
            actions.appendChild(node("p", "subtle",
              "Administrator recovery for this exact POC only: use after verifying the ElevenLabs request log has no paid POST, no video was generated, and no credits were charged. The original reservation will be archived."));
            const reconcile = button("Reconcile No-Charge Attempt (Admin)", "secondary-button", () =>
              reconcileUnbilledVideoAttempt(index).catch(e => report(e.message, true)), actions);
            reconcile.disabled = current.busy || current.videoRequestBusy || !videoJob.run_id;
          }
          if (videoJob.state === "awaiting_review" && videoJob.preview_url) {
            const preview = node("video", "story-first-generated-preview");
            preview.src = root + videoJob.preview_url;
            preview.controls = true; preview.playsInline = true; preview.preload = "metadata";
            preview.setAttribute("aria-label", "AI-generated video awaiting explicit review");
            actions.appendChild(preview);
            button("Accept Video", "primary-button", () =>
              decideSceneVideo(index, "accept").catch(e => report(e.message, true)), actions);
            button("Decline Video", "secondary-button", () =>
              decideSceneVideo(index, "decline").catch(e => report(e.message, true)), actions);
          } else if (videoJob.state === "registered") {
            button("Finalize Video Selection", "primary-button", () =>
              decideSceneVideo(index, "accept").catch(e => report(e.message, true)), actions);
          }
          // Render progress NEXT TO the scene's status control, not in the
          // distant page-level notice. It follows every read-only poll state.
          if (videoJob.recoverable) {
            if (videoJob.preview_url) {
              const original = node("video", "story-first-generated-preview");
              original.src = root + videoJob.preview_url;
              original.controls = true; original.playsInline = true;
              original.preload = "metadata";
              original.setAttribute("aria-label", "Original already-paid video clip");
              actions.appendChild(original);
            }
            actions.appendChild(node("p", "form-message",
              "The original paid video remains in Studio. Recover Existing Video checks for its exact Drive file and Asset Manager record before resuming registration. No new ElevenLabs charge."));
            const recovery = button("Recover Existing Video", "primary-button", () =>
              recoverExistingSceneVideo(index).catch(e => report(e.message, true)), actions);
            recovery.disabled = current.busy || current.videoRequestBusy || !videoJob.run_id;
          } else if (videoJob.state === "accepted") {
            actions.appendChild(node("p", "form-message",
              "The video job says accepted, but the scene has not confirmed its selection. Refresh the saved storyboard and reconcile the existing asset; do not regenerate."));
          }
          appendVideoJobProgress(index, videoJob, actions);
          button("Refresh Video Status", "secondary-button", () =>
            checkSceneVideo(index).catch(e => report(e.message, true)), actions);
          return;
        }
        if(shot.generated_master_id && !shot.rejected_ai_ids?.includes(shot.generated_master_id)){
          const img=node("img","story-first-generated-preview");
          img.src=root+sceneUrl(index,"preview/"+encodeURIComponent(shot.generated_master_id));
          img.alt="AI-generated scene image, awaiting explicit review";
          actions.appendChild(node("p","story-first-asset-heading","AI image awaiting your decision"));
          actions.appendChild(img);
          const review = node("div","story-first-image-review-controls");
          review.dataset.storyImageReview = shot.generated_master_id;
          const accept = button("Accept Image","primary-button",()=>decideGenerated(index,"accept").catch(e=>report(e.message,true)),review);
          const decline = button("Decline Image","secondary-button",()=>decideGenerated(index,"decline").catch(e=>report(e.message,true)),review);
          accept.dataset.imageAction = "accept";
          decline.dataset.imageAction = "decline";
          const progress = node("p","story-first-upload-progress");
          progress.dataset.imageReviewStatus = "";
          progress.setAttribute("role","status");
          progress.setAttribute("aria-live","polite");
          progress.hidden = true;
          review.appendChild(progress);
          actions.appendChild(review);
          syncImageDecisionControls();
        }else if(mode.value==="ai"){
          const prompt=label(actions,"Editable AI scene prompt (image or video)",shot.ai_prompt||shot.visual);
          prompt.maxLength=8000;prompt.rows=3;
          prompt.oninput=()=>{shot.ai_prompt=prompt.value;markEditing();};
          if(shot.media==="clip")actions.appendChild(node("p","subtle",
            "The AI Image button creates a still. Use Generate video below for real moving footage, or explicitly override the clip requirement when accepting an AI still."));
          button("Generate this AI image","secondary-button",()=>generateSceneImage(index).catch(e=>report(e.message,true)),actions);
          const opts=videoOptions(index);
          const model=label(actions,"ElevenLabs video model","","select");
          [["veo-3.1-fast-generate-001","Google Veo 3.1 Fast"],
           ["veo-3.1-generate-001","Google Veo 3.1 (quality)"],
           ["bytedance-seedance-v2.5","Seedance 2.5 (separate API approval)"]]
            .forEach(([id,label])=>model.add(new Option(label,id)));
          model.value=opts.model_id;
          model.onchange=()=>{
            opts.model_id=model.value;
            const seedance=opts.model_id==="bytedance-seedance-v2.5";
            if(!seedance){opts.duration_secs=[4,6,8].includes(opts.duration_secs)?opts.duration_secs:8;
              opts.aspect_ratio=["9:16","16:9"].includes(opts.aspect_ratio)?opts.aspect_ratio:"9:16";
              opts.resolution=["720p","1080p"].includes(opts.resolution)?opts.resolution:"720p";
              opts.references.videos=[];opts.references.audios=[];
            } else {opts.resolution="720p";opts.negative_prompt="";}
            renderActions();
          };
          const duration=label(actions,"AI video length","","select");
          const seedance=opts.model_id==="bytedance-seedance-v2.5";
          const durations=seedance ? Array.from({length:27},(_,i)=>i+4) : [4,6,8];
          durations.forEach(n=>duration.add(new Option(n+" seconds",String(n))));
          duration.value=String(opts.duration_secs);
          duration.onchange=()=>{opts.duration_secs=Number(duration.value);};
          const ratio=label(actions,"AI video aspect ratio","","select");
          const ratios=seedance ? [["9:16","9:16 Vertical"],["16:9","16:9 Horizontal"],
            ["4:3","4:3"],["3:4","3:4"],["1:1","1:1"],["21:9","21:9 Wide"]]
            : [["9:16","9:16 Vertical"],["16:9","16:9 Horizontal"]];
          ratios.forEach(([value,label])=>ratio.add(new Option(label,value)));
          ratio.value=opts.aspect_ratio;
          ratio.onchange=()=>{opts.aspect_ratio=ratio.value;};
          const resolution=label(actions,"Output resolution","","select");
          const sizes=seedance?["480p","720p"]:["720p","1080p"];
          sizes.forEach(value=>resolution.add(new Option(value,value)));
          resolution.value=opts.resolution;
          resolution.onchange=()=>{opts.resolution=resolution.value;};
          const sound=label(actions,"Generated audio","","select");
          [["false","Off — Studio narration/music"],["true","On — review for narration conflicts"]]
            .forEach(([value,label])=>sound.add(new Option(label,value)));
          sound.value=String(opts.generate_audio);
          sound.onchange=()=>{opts.generate_audio=sound.value==="true";};
          if(!seedance){
            const negative=label(actions,"Negative prompt (optional, Veo only)",opts.negative_prompt||"");
            negative.maxLength=280;negative.rows=2;
            negative.oninput=()=>{opts.negative_prompt=negative.value;};
          }
          const refPanel=node("div","story-first-browse");
          refPanel.appendChild(node("p","story-first-asset-heading","Optional references · verified Asset Manager originals"));
          refPanel.appendChild(node("p","subtle",
            "Start/end frames cannot be combined with free-form references. References are transferred to ElevenLabs only after explicit approval."));
          const refs=opts.references;
          const refsList=[
            ["start_frame","image","Start frame"],["end_frame","image","End frame"],
            ["images","image","Reference image"],...(seedance?[
              ["videos","video","Reference video"],["audios","audio","Reference audio"]
            ]:[])
          ];
          for(const [field,kind,labelText] of refsList){
            const row=node("div","story-first-reference-row");
            const pieces=field==="start_frame"||field==="end_frame"
              ? (refs[field]?[{asset_id:refs[field]}]:[]) : refs[field];
            row.appendChild(node("span","subtle",labelText+": "+(pieces.map(x=>x.asset_id).join(", ")||"none")));
            for(const piece of pieces){
              button("Remove","secondary-button",()=>{
                if(field==="start_frame"||field==="end_frame")refs[field]=null;
                else refs[field]=refs[field].filter(x=>x.asset_id!==piece.asset_id);
                renderActions();
              },row);
            }
            let roleChoice=null;
            if(field==="images" && !seedance){
              roleChoice=label(row,"Reference role","","select");
              [["subject","Subject"],["style","Style"]].forEach(([value,label])=>
                roleChoice.add(new Option(label,value)));
            }
            button("Choose from Asset Manager","secondary-button",()=>{
              const picker=node("div","story-first-browse-results");
              row.appendChild(picker);
              browseSceneVideoReferences(index,picker,field,kind,roleChoice?.value||"subject")
                .catch(e=>report(e.message,true));
            },row);
            refPanel.appendChild(row);
          }
          actions.appendChild(refPanel);
          actions.appendChild(node("p","subtle",
            "Model-specific settings. Native sound is optional and may conflict with Studio narration. References are sent only after you confirm this video."));
          const generateButton = button("Generate video","secondary-button",()=>
            generateSceneVideo(index).catch(e=>report(e.message,true)),actions);
          generateButton.dataset.storyVideoGenerate = String(index);
          const uncertain = !!current.videoSubmissionUncertain[videoSceneIdentity(index)];
          generateButton.disabled = current.videoRequestBusy || uncertain;
          generateButton.setAttribute("aria-busy", String(current.videoRequestBusy));
          if (current.videoRequestBusy) generateButton.textContent = "Preparing video…";
          else if (uncertain) generateButton.textContent = "Check existing video job first";
          const progressMessage = current.videoRequestStatus[index] || (uncertain ?
            "Paid submission may have reached ElevenLabs. Check the existing job; do not resubmit." : "");
          const costFailed = /No paid generation was started/.test(progressMessage);
          const videoProgress = node("div","story-first-video-progress" +
            (current.videoRequestBusy ? " is-active" : costFailed ? " is-error" : " is-complete"));
          videoProgress.id = "storyFirstVideoProgress-" + index;
          videoProgress.hidden = !progressMessage;
          videoProgress.setAttribute("role","status");
          videoProgress.setAttribute("aria-live","polite");
          videoProgress.appendChild(node("span","story-first-video-progress-caption",progressMessage));
          videoProgress.appendChild(node("div","story-first-video-progress-track"));
          actions.appendChild(videoProgress);
          if (!videoJob) button("Check Existing Video Job","secondary-button",()=>
            checkSceneVideo(index).catch(e=>report(e.message,true)),actions);
          else if (videoJob.state==="failed") actions.appendChild(node("p","form-message error-text",
            "Previous video failed. A new attempt requires a fresh confirmation. " + (videoJob.error||"")));
          else if (videoJob.state==="declined") actions.appendChild(node("p","subtle",
            "Previous clip declined. A new paid generation requires fresh approval."));
          button("I'll Supply the Media","secondary-button",()=>{
            shot.decision="capture";mode.value="capture";renderActions();markEditing();
          },actions);
        }else if(mode.value==="capture"){
          const capture=label(actions,"My photography / footage instructions",shot.capture_note||shot.visual);
          capture.maxLength=4000;
          capture.oninput=()=>{shot.capture_note=capture.value;markEditing();};
          actions.appendChild(node("p","subtle","Awaiting Your Media. You can leave and return to the saved storyboard."));
          button("Generate Again","secondary-button",()=>{
            shot.decision="ai";mode.value="ai";renderActions();markEditing();
          },actions);
        }else if(!shot.selected_approved){
          actions.appendChild(node("p","subtle","Media needed for this scene. Studio will not substitute an unrelated image."));
          button("Generate AI Image or Video","secondary-button",()=>{
            shot.decision="ai";mode.value="ai";renderActions();markEditing();
          },actions);
          button("I'll Supply the Media","secondary-button",()=>{
            shot.decision="capture";mode.value="capture";renderActions();markEditing();
          },actions);
        }
        const libraryArea=node("div","story-first-library-results");
        const recommendations=current.candidates[index];
        if(recommendations===undefined){
          libraryArea.appendChild(node("p","subtle","Searching the profile library for scene-specific matches…"));
        }else{
          renderAssets(libraryArea,recommendations,"Available library matches (up to 3)");
        }
        actions.appendChild(libraryArea);
        button("Choose Existing Asset","secondary-button",()=>{
          const browse=node("div","story-first-browse");
          const search=label(browse,"Search eligible assets in this profile","","input");
          search.placeholder="Name or location; leave blank to browse";
          const results=node("div","story-first-browse-results");
          button("Search Library","secondary-button",async()=>{
            results.replaceChildren(node("p","subtle","Searching…"));
            try{
              const matches=await findSceneAssets(index,search.value,true);
              results.replaceChildren();
              if(!matches.length){results.appendChild(node("p","subtle","No eligible assets found."));return;}
              results.appendChild(node("p","subtle",matches.length+" eligible library result(s) — name and location matches first; catalog keyword matches after. Verify the visual before selecting."));
              matches.forEach(asset=>previewAsset(results,{...asset,_index:index}));
            }catch(e){results.replaceChildren(node("p","form-message error-text",e.message));}
          },browse);
          browse.appendChild(results);
          libraryArea.appendChild(browse);
        },actions);
        const upload=node("input");
        upload.type="file";upload.accept=shot.media==="clip"?"video/*,.mp4,.mov,.m4v":
          shot.media==="still"?"image/*,.heic,.heif": "image/*,video/*,.heic,.heif,.mp4,.mov";
        upload.hidden=true;
        upload.addEventListener("change",()=>uploadScene(index,upload.files?.[0]).catch(e=>report(e.message,true)));
        actions.appendChild(upload);
        button("Upload Image / Clip Here","secondary-button",()=>upload.click(),actions);
        button("Save & open Asset Manager","secondary-button",()=>openAssetManager().catch(e=>report(e.message,true)),actions);
      }
      mode.addEventListener("change",()=>{shot.decision=mode.value;renderActions();markEditing();});
      card.appendChild(actions);renderActions();list.appendChild(card);
    });
    const saveButton = $("storyFirstSave");
    if (saveButton && !current.busy) saveButton.textContent = current.record ? "Save changes to idea" : "Save idea";
    scenes.forEach((_,i)=>discoverScene(i));
  }
  // Reject the whole AI storyboard, not individual image candidates. This is a
  // local discard only: persisted Ideas, Drive assets and Production are untouched.
  function rejectPlan() {
    if (!current.story) return;
    if (current.busy) {
      report("Finish the current save, image review or upload before rejecting this plan.", true);
      return;
    }
    const saved = Boolean(current.record?.id);
    const warning = saved
      ? "Reject this plan and start a NEW storyboard? The previously saved Idea will remain saved in Studio and can be reopened. No assets or production records will be deleted."
      : "Reject the entire unsaved Producer Plan and start over? All proposed scenes, narration and media choices will be discarded.";
    if (!window.confirm(warning)) return;
    // Increment the revision so a late AI response cannot resurrect the rejected plan.
    current.planRevision += 1;
    current.proposing = false;
    const id = current.profile || profileId();
    const brief = String($("storyFirstSummary")?.value || current.summary ||
      $("scriptedShortPrompt")?.value || $("storyFirstBrief")?.value || "").trim();
    current.record = null;
    current.story = null;
    current.title = "";
    current.summary = "";
    current.candidates = {};
    current.attempted = new Set();
    current.browsing = {};
    current.pendingUpload = {};
    current.generatedAssets = {};
    current.libraryRows = [];
    current.wideResults = {};
    current.uploadedAssets = {};
    current.selectedAssetNames = {};
    current.expandedScenes.clear();
    if (isId(id)) localStorage.removeItem("studio.story_first_resume." + id);
    const picker = $("storyFirstSaved");
    if (picker) picker.value = "";
    $("storyFirstShots").replaceChildren();
    $("storyFirstWorkspace").hidden = true;
    if ($("scriptedShortResult")) $("scriptedShortResult").hidden = true;
    if ($("storyFirstPropose")) $("storyFirstPropose").disabled = false;
    if ($("scriptedShortPropose")) $("scriptedShortPropose").disabled = false;
    $("storyFirstBrief").value = brief;
    const prompt = $("scriptedShortPrompt");
    if (prompt) {
      prompt.value = brief;
      prompt.dispatchEvent(new Event("input", { bubbles: true }));
    }
    const message = saved
      ? "Plan rejected. Start a new storyboard above. The saved Idea remains available to reopen; nothing in Production or Asset Manager was changed."
      : "Plan rejected. Edit your original brief above and generate a completely new storyboard. No production or assets were changed.";
    report(message);
    const mainMessage = $("scriptedShortMessage");
    if (mainMessage) {
      mainMessage.textContent = message;
      mainMessage.className = "form-message success";
    }
    prompt?.scrollIntoView({ behavior: "smooth", block: "center" });
    prompt?.focus({ preventScroll: true });
  }

  async function propose(e) {
    e?.preventDefault?.();
    const id = profileId();
    const prompt = String($("storyFirstBrief").value || "").trim();
    if (!isId(id)) throw new Error("Choose a city profile first.");
    if (prompt.length < 12) throw new Error("Describe the story to create, not just a location.");
    if (current.proposing || current.busy) throw new Error("A storyboard action is already running.");
    const generation = ++current.planRevision;
    current.proposing = true;
    report("Writing the story first, before checking available assets…");
    $("storyFirstPropose").disabled = true;
    if ($("scriptedShortPropose")) $("scriptedShortPropose").disabled = true;
    try {
      const proposal = await call("/api/scripted-short/propose?profile=" + encodeURIComponent(id), {
        method: "POST", body: JSON.stringify({ prompt, creative_first: true, content_profile_id: id }),
      });
      if (generation !== current.planRevision || profileId() !== id) return;
      const rows = proposal.timeline?.segments || [];
      if (rows.length < 2) throw new Error("The Producer did not return a complete shot list.");
      current.profile = id;
      current.record = null;
      current.candidates = {};
      current.attempted = new Set();
      current.browsing = {};
      current.pendingUpload = {};
      current.generatedAssets = {};
      current.libraryRows = [];
      current.wideResults = {};
      current.uploadedAssets = {};
      current.selectedAssetNames = {};
    current.expandedScenes.clear();
      if ($("storyFirstSaved")) $("storyFirstSaved").value = "";
      current.title = proposal.suggested_title || "Story-first short";
      current.summary = prompt;
      const proposedScenes = rows.map((r, i) => {
        const visual = String(r.suggested_visual || "").trim();
        const voiceover = String(r.voiceover_text || "").trim();
        if (visual.length < 12 || voiceover.length < 8) {
          throw new Error("Scene " + (i + 1) + " is missing a specific visual or spoken narration. The storyboard was not applied.");
        }
        if (/you still need (a |an |the )?(photo|image|clip)|not in the library yet|save .{3,80} for last|this beat of|close detail that proves the point of|hero frame of .{3,120} with clean space for a title/i.test(visual + " " + voiceover)) {
          throw new Error("Studio returned planning or media-selection text instead of scene visuals and narration. The storyboard was not applied.");
        }
        const media = /\b(video clip|real (?:video|footage)|moving (?:shot|footage)|timelapse|time[- ]lapse|drone (?:flight|shot)|train passing|clip of)\b/i.test(visual)
          ? "clip"
          : /\b(still (?:image|photo)|photograph|static frame)\b/i.test(visual) ? "still" : "still_or_clip";
        return {
          n: i + 1,
          time: Math.round(Number(r.start_seconds || 0)) + "-" + Math.round(Number(r.end_seconds || 0)),
          visual,
          voiceover,
          scene_label: String(r.scene_label || ""),
          on_screen_text: String(r.on_screen_text || ""),
          on_screen_text_instagram: String(r.on_screen_text_instagram || ""),
          voiceover_instagram: String(r.voiceover_instagram || ""),
          music_only_last_seconds: Number(r.music_only_last_seconds || 0),
          media,
          state: "missing", decision: "unassigned", candidate_assets: [],
          candidate_asset_id: r.candidate_asset_id || null, assigned_asset_id: null,
          selected_approved: false, rejected_ai_ids: [],
          ai_prompt: "Vertical 9:16 realistic documentary city image: " + visual + ". Authentic architecture and natural light; no text or logo.",
        };
      });
      const previousScenes = Array.isArray(current.story?.scenes) ? current.story.scenes : [];
      const scenes = proposedScenes.map((scene, index) => {
        const prior = previousScenes[index];
        if (!prior) return scene;
        const priorVisual = String(prior.visual || "").trim();
        const priorVoice = String(prior.voiceover || "").trim();
        const priorOk = priorVisual.length >= 12 && priorVoice.length >= 8
          && !/you still need (a |an |the )?(photo|image|clip)|not in the library yet|this beat of/i.test(priorVisual + " " + priorVoice);
        const keep = priorOk && (prior.selected_approved === true
          || prior.decision === "library" || prior.decision === "ai" || prior.decision === "capture"
          || prior.media_override === true);
        return keep ? { ...prior, n: index + 1, time: scene.time || prior.time } : scene;
      });
      current.story = {
        schema: "story-first.1", profile_id: id, target_seconds: Number(proposal.duration_seconds || 30),
        status: "awaiting_shots", publications_blocked: true, scenes,
      };
      sealStoryTimeline(current.story);
      render();
      // Per-scene discovery follows story authoring and never changes its visual requirements.
      report("Story and timed visuals written first. Choose Media sourcing on each scene, then review recommendations or generate/supply your own. Save partial progress anytime.");
    } catch (error) {
      // An obsolete response must not overwrite the new blank-state message.
      if (generation === current.planRevision) throw error;
    } finally {
      if (generation === current.planRevision) {
        current.proposing = false;
        $("storyFirstPropose").disabled = false;
        if ($("scriptedShortPropose")) $("scriptedShortPropose").disabled = false;
      }
    }
  }
  $("scriptedShortStoryFirstJump")?.addEventListener("click", () => {
    const entry = $("scriptedShortPrompt");
    if (String(entry?.value || "").trim()) $("storyFirstBrief").value = entry.value;
    panel.scrollIntoView({ behavior: "smooth", block: "start" });
    $("storyFirstBrief").focus();
  });
  $("storyFirstNewForm").addEventListener("submit", e => propose(e).catch(err => report(err.message, true)));
  $("storyFirstSave").addEventListener("click", () => save().catch(err => report(err.message, true)));
  $("storyFirstRejectPlan").addEventListener("click", rejectPlan);
  $("storyFirstRejectPlanBottom").addEventListener("click", rejectPlan);
  $("storyFirstRefresh").addEventListener("click", () => refresh().catch(err => report(err.message, true)));
  $("storyFirstOpenId").addEventListener("click", async () => {
    const recordId = String($("storyFirstRecordId").value || "").trim();
    if (!isId(recordId)) { report("Enter a Studio Idea record ID beginning with rec.", true); return; }
    try {
      const id = profileId();
      const result = await call("/api/ideas/" + encodeURIComponent(recordId) + "?profile=" + encodeURIComponent(id));
      if (!result.record) throw new Error("Idea record was not returned.");
      openRecord(result.record);
    } catch (e) { report(e.message || "Could not reopen this idea.", true); }
  });
  $("storyFirstSaved").addEventListener("change", e => {
    const record = current.ideaRecords.find(row => row.id === e.target.value);
    if (record) try { openRecord(record); } catch (err) { report(err.message, true); }
  });
  $("storyFirstTitle").addEventListener("input", markEditing);
  $("storyFirstSummary").addEventListener("input", markEditing);
  const switchProfile = () => {
    const id = profileId();
    if (!isId(id) || current.profile === id) return;
    storyScopeGeneration++; storyRefreshFlight=null;
    current.planRevision += 1;
    current.proposing = false;
    if ($("scriptedShortPropose")) $("scriptedShortPropose").disabled = false;
    if ($("storyFirstPropose")) $("storyFirstPropose").disabled = false;
    current.profile = id;
    current.record = null;
    current.story = null;
    current.selectedAssetNames = {};
    Object.values(current.videoTimers).forEach(clearTimeout);
    current.videoTimers={};current.videoJobs={};current.videoOptions={};
    current.expandedScenes.clear();
    $("storyFirstWorkspace").hidden = true;
    $("storyFirstSaved").replaceChildren(new Option("Choose a saved storyboard…", ""));
  };
  window.StudioStoryFirstProfileChanged = switchProfile;
  window.StudioEnterStoryFirst = () => {
    if (!document.getElementById("page-ideas")?.classList.contains("active")) return;
    switchProfile();
    refresh().then(() => {
      const resume = localStorage.getItem("studio.story_first_resume." + profileId());
      const record = current.ideaRecords.find(row => row.id === resume);
      if (record && current.record?.id !== record.id) openRecord(record);
    }).catch(error => report(error.message, true));
  };
  $("storyFirstProduction")?.addEventListener("click", async () => {
    if (storyboardHandoffBusy || current.busy) return;
    storyboardHandoffBusy = true;
    const handoffButton = $("storyFirstProduction");
    handoffButton.disabled = true;
    try {
      const targetProfile = assertProfile();
      const caps = await call("/api/production-mode/capabilities", { timeoutMs: 8000 });
      if (caps?.ok !== true) throw new Error("Production routing could not be verified. Try again.");
      if (assertProfile() !== targetProfile) throw new Error("Profile changed. Reopen the storyboard.");
      const automatic = caps.storyboard_auto_handoff_enabled === true;
      if (!automatic && caps.ordinary_editor_boundary_enabled === true)
        throw new Error("Automatic storyboard handoff is not available for this account. No Production request was submitted.");
      let record;
      const existingId=current.record?.id;
      // An approved storyboard cannot be PATCHed. Read its canonical state first,
      // and reconcile the existing handoff through the same idempotent route.
      if(isId(existingId)) {
        const fresh=await call("/api/ideas/"+encodeURIComponent(existingId)+"?profile="+encodeURIComponent(targetProfile)+"&fresh=1");
        if(fresh.record?.id!==existingId||current.record?.id!==existingId||assertProfile()!==targetProfile)
          throw new Error("Storyboard changed. Reopen the saved Idea.");
        if(fresh.record.status==="Approved") {
          if(!automatic) throw new Error("Approved storyboard requires the existing automatic handoff. No media was changed.");
          current.record=fresh.record;
          const savedStory=storyNotesFromRecord(fresh.record);
          if(!savedStory?.scenes?.length) throw new Error("Approved storyboard could not be verified.");
          current.story=JSON.parse(JSON.stringify(savedStory));
          record=fresh.record;
          render();
        } else if(fresh.record.status==="Promoted"||fresh.record.promoted_content_record_id||fresh.record.content_item_links?.length) {
          report("Storyboard already handed off. Check Production or Approval Factory.");
          return;
        }
      }
      if(!record) record=await save();
      if (assertProfile() !== targetProfile || current.record?.id !== record.id)
        throw new Error("Storyboard changed. Reopen the saved Idea.");
      if (automatic) {
        if (record.production_mode !== "automatic" || record.production_source !== "script_a_short")
          throw new Error("Saved storyboard routing is not verified. Reconcile the Idea before submitting.");
        const count = current.story?.scenes?.length || 0;
        if (!count || selectedCount() !== count)
          throw new Error("All scenes need selected media before approval.");
        const resuming=record.status==="Approved";
        if (!confirm(resuming?"Resume the existing approved storyboard handoff? No selected media will be changed and no duplicate Production Request will be created.":"Approve this completed storyboard for automatic Production? Studio will prepare it for Approval Factory. Final human approval is still required before normal publishing.")) return;
        report("Submitting approved storyboard for automatic Production…");
        const receipt = await call("/api/ideas/" + encodeURIComponent(record.id) + "/storyboard-handoff?profile=" +
          encodeURIComponent(targetProfile), {
          method: "POST", body: JSON.stringify({ approve_storyboard: true }),
        });
        if (receipt?.ok !== true || receipt.idea_id !== record.id || receipt.publishing !== false ||
            !(receipt.already_promoted === true || (receipt.queued === true && isId(receipt.production_request_id))))
          throw new Error(receipt?.already_accepted===true?"The existing approved Production Request was preserved but its queue is "+(receipt.job_status||"unverified")+". Technical reconciliation is required; no new request was created.":"Automatic handoff was not confirmed. Check the saved Idea and Factory before retrying.");
        if (assertProfile() !== targetProfile || current.record?.id !== record.id) return;
        if(receipt.already_promoted!==true) {
          current.record={...record,status:"Approved"};
          rememberSavedIdea(current.record);
          render();
        }
        report(receipt.already_promoted === true
          ? "Storyboard already handed off. Check Production or Approval Factory."
          : "Storyboard handoff accepted"+(receipt.job_status?" · "+receipt.job_status:"")+". Check Production and Approval Factory for progress.");
        if(receipt.already_promoted!==true) void refreshStoryboardHandoffStatus(record.id,targetProfile);
        return;
      }
      // Legacy route only while the ordinary editor boundary is explicitly off.
      const expectedScenes = current.story.scenes.length;
      if (selectedCount() !== expectedScenes) throw new Error("All scenes need selected media before Production.");
      if (!confirm("Create an editable Production Request for this completed storyboard? Rendering and publishing remain under normal review controls.")) return;
      report("Saving storyboard media into Production…");
      const result = await call("/api/ideas/" + encodeURIComponent(record.id) + "/production-request?profile=" +
        encodeURIComponent(assertProfile()), {
        method: "POST", body: JSON.stringify({ content_profile_id: assertProfile(), input_kind: "story-first" }),
      });
      const productionRecord = result.record || result.production_request;
      if (!productionRecord?.id) throw new Error("Production Request was not confirmed.");
      const productionId = String(productionRecord.production_request_id || "").trim();
      const verifiedIds = Array.isArray(result.storyboard_asset_ids)
        ? result.storyboard_asset_ids.map(id => String(id || "").trim()).filter(Boolean)
        : (Array.isArray(productionRecord.studio_master_media_asset_ids)
          ? productionRecord.studio_master_media_asset_ids.map(id => String(id || "").trim()).filter(Boolean)
          : []);
      const expectedIds = current.story.scenes.map(scene => String(scene.assigned_asset_id || "").trim());
      const persistedCount = Number(productionRecord.studio_master_asset_count || verifiedIds.length || 0);
      if (persistedCount !== expectedScenes) {
        throw new Error("Production draft did not keep all " + expectedScenes +
          " selected scene assets (found " + persistedCount + "). Retry Send to Production; nothing was rendered or published.");
      }
      if (verifiedIds.length === expectedScenes &&
        verifiedIds.some((id, index) => id !== expectedIds[index])) {
        throw new Error("Production draft media order does not match the storyboard. Retry Send to Production.");
      }
      report((result.created === false ? "Existing Production draft verified" : "Editable Production draft created") +
        (productionId ? " · " + productionId : "") +
        " · " + persistedCount + " scene assets confirmed. Opening Production…");
      // Open the exact request. Clicking the Production nav alone only shows the landing page.
      if (typeof window.StudioOpenProductionRequestById === "function") {
        await window.StudioOpenProductionRequestById(productionRecord.id);
      } else {
        const productionNav = document.querySelector('button.nav-item[data-page="content"]');
        if (productionNav) productionNav.click();
        else throw new Error("Production Request verified, but the Production editor could not be opened automatically.");
      }
      report((result.created === false ? "Opened existing Production draft" : "Opened new Production draft") +
        (productionId ? " · " + productionId : "") +
        " with " + persistedCount + " confirmed scene assets. No rendering or publishing was initiated.");
    } catch (error) { report(error.message, true); }
    finally {
      storyboardHandoffBusy = false;
      if (handoffButton) handoffButton.disabled = !current.story?.scenes?.length ||
        selectedCount() !== current.story.scenes.length;
    }
  });
  // Script a Short is the only user-facing idea-first entry point.
  // Capture before the legacy submit handler to keep all other Ideas flows unchanged.
  const originalShortForm = $("scriptedShortForm");
  if (originalShortForm) originalShortForm.addEventListener("submit", event => {
    event.preventDefault();
    event.stopImmediatePropagation();
    $("storyFirstBrief").value = String($("scriptedShortPrompt")?.value || "").trim();
    if ($("scriptedShortResult")) $("scriptedShortResult").hidden = true;
    propose().catch(error => report(error.message, true));
  }, true);
  const originalShortPanel = $("scriptedShortPanel");
  if (originalShortPanel && panel.parentElement !== originalShortPanel)
    originalShortPanel.appendChild(panel);
  $("storyFirstNewForm").hidden = true;
  if ($("scriptedShortStoryFirstJump")) $("scriptedShortStoryFirstJump").hidden = true;
  if ($("scriptedShortPropose")) $("scriptedShortPropose").textContent = "Generate Script & Storyboard";
  switchProfile();
  window.StudioEnterStoryFirst();
})();
