const SERVICE = "chicagoshining-r2-upload";
const VERSION = "1.3.9-exact-preview-fence";
const LEGACY_SECRET_SHA256 = "206163e803094104e8de49871a138636b2978653a9935feea94f85e2454d666e";
const ALLOWED_PREFIXES = ["publish/", "studio/previews/"];
// Authenticated Studio post-publish release may delete pointed-at production keys.
// Still no silent bucket TTL — deletes require x-pipeline-secret + x-lifecycle-confirm.
const CLEANUP_PREFIXES = [
  "publish/",
  "studio/previews/",
  "publish/platform-output-157/",
  "publish/item12-lifecycle-proof/",
];
const CLEANUP_DENY_PREFIXES = ["studio/previews/branding/"];
// Exact owner-approved historical keys only (issue #3498). Protect them
// from ordinary upload, multipart completion and cleanup while the canonical
// acquisition fence is developed. Never grant deletion via this list.
const HISTORICAL_FENCE3498 = new Set([
  "05b7cc036881e25fdf5470a960bee0ea858f04b812371a8fa14cfd03b3995fe8",
  "45818ff623865c9794aaf1f4de1b6291071537d1b01cee960f47aa13d27ba566",
  "68a83e74b0ff26de166c8c569398bb1e6ae7a617fe4415b1d61e8dd2076190f5",
]);
const HISTORICAL_FENCE6124 = new Set([
  "27f8b20651d5b60f9ccbe7a7d8873eb20266b2e62c97efd7bdd753f61f0b3235",
  "258f15ec474cdc9e97bc559f274939b8a6a554200e4ff4dc966941a3be02cf00",
]);
const HISTORICAL_FENCE6124_TWENTY = new Set([
  "0173cb75e31402fac7ec70c43afd5ca784de4d2937f624db31be181e9a9d7c77",
  "142eee26741fa1ad93542cf51da5d748c50e01f21241a0292ad7f466a3107f8d",
  "258d59b80dc04dc78038f70c968f3b82990161f0c8a6a917f0b8bf04d5ffe4be",
  "3487e5f829bc347e322bf85c064d3872af4e126169359294835a2a1cd0ca7f90",
  "3a2afe743e11659f7db6fdab3ac73c8d4b3a8bd799ca732a17880a32ca0997e2",
  "3c9fa391ccd8bea3aecb89c9c6ef84c197a3fa1cca9a55eff0d602855b920d5c",
  "3f74224402c84ee9df325f8af7339e3572a9ef38bdcf35ea105900cc0dd11c5d",
  "4b7465d867405da4f166271a686134563b1a5ef7d485982df0d8935410e0869c",
  "53ec2a31fc41d0a4f141905ca385e0c5bddba969ba910b410a693784943880d0",
  "5d5f2cbee788267f2cd90aa568f64803193b9294ae19f17bc2926ed9441d9586",
  "6d8b29cdb81497664070aa676ca1468aeec111b3d40d415d51c5337730dfffa8",
  "71ea4bc4773f63f7bbbb663d82d62c76f286fa8c925a1bf00879a894368e0169",
  "7cd5f90a28899b3918fbf9c3c1e062371972b3e7057b0da4818853fbf6267de1",
  "904b7c42a6431437e799f8de3c7967ee0bb58f9176639161ae131e11f7f15a17",
  "90fb751f19dfa909230ad3bce20b3038b6516ac77c89ee7756cef028ba355a8b",
  "b4fef5e122aa2361521d779cee499c037fd9044dfbe08a1f66daaa3979bc2ebc",
  "c0276a2e2379872608b0dbf5e1383ab229f1fbcd03bb236abbb5db9a44bbba32",
  "dc344fbe8dbd64c830f0ba63cda4f312109ec3caedf5e1addc79ce386d4f7d0e",
  "f7ad387888a385d40cab659fa016aba155d7de7956bb4667b9a148bec84b7acc",
  "fae041f06c7ac454ef1fd0655cd81b686104661ab96f7e1b548e4159f57ed972",
]);
const HISTORICAL_FENCE6124_STANDING = new Set([
  "2e749542a50d5f692e2dafa5c9fd30b32bf2781940f2a929c5cad8b161a0c034",
  "825fe2ea8bb64d05d98efe74304e12423b8b93632836778e3fb8a8106189a4b5",
  "8272d3870c9e2ad5f87a8c4a26f2e0a3d1370ba66abe094aecb381f482f1b0df",
  "b7b180a9a02f6d23fbad4fd0a115584e805f7eff45974c823b0d54e47d6a4155",
  "bba10746fea9103ac0bf0e0d19a04b1db1583a8ba30e8910ff4936bbe8c76121",
  "bc237095b0e30eca4ff0c15bbc588bbbe0114e4a4b73190868338e906ae0b462",
  "01bd4622dfaa70415575dba5893f6e73b0b124583b35142056d932eff5d7f88d",
  "0916f34a93eb06408152c5dc0239f7a38eee5c0c4a89d7bcc6203d4f5585781a",
  "0a11e98afe3a078ba8d4a836eef479c219dec7d834d76fa4509aa3802686cfcc",
  "0fb4bf026e2592d913bc89f4d2afbe0d25b0be82f6c80a2b63fc5d895597300e",
  "15dc242ea198e4a6a2cfaf1d90af88815611068220a5fc69c2a5fd000fb26cb3",
  "182bff0b1e24f396b01a49e5128f6505b4db6e4d329d2a9933bbbed09cbb026f",
  "18568650a8e8bf38f465145e3dbf089e7390b8e9d59c4649c32d3b0e84400143",
  "20545d300abca15e5146bf3f569e1abf8f3e192bdd5b8c8b3deae948ea7d4e07",
  "29b242491b3291a0f67a9e0a8c55d7a9990a3b88b49be653fb811ad3c1088a3a",
  "2e6c0a7a74f88bc99c14e2208ddb0d0be92f8f0cc600a38f63e896c708f6e4ce",
  "35124a2eb73f1788f88cda7d2d687ef25f281844f27652195598292a48618842",
  "35d6b6869d80ee73f4ce5f44dd1207c2a393e20f78d8c1c772dab76111a31c41",
  "3d26f29dbc4a7ea2e63a820f06b6d194df850665468b15fd9c85cc94c58f3aca",
  "3fc2cc06483958a33022417fe8d62e33511c4feabc13608eb7b48cc98e8345c5",
  "4d10fafb05bbb56da9dae5f74a7ae1ba7a60caf4afa157a621a581fd5a67e392",
  "5490fbd9c7077fc0a4e1a09aba9b25eb9db4f6f00e048fdea4556486fb92cb25",
  "5e7186a5708b8b691490f201b8e92e37c7fa85ae08f8f7c1a1233c4ca2247494",
  "6ef0e228992eeb0fa84fb376800d9f882fe5548f1822db36324dfdfdc7f70bda",
  "7b134b0dceadb3abdb8e860346914bc3382524966a3339e041b4478eaf882695",
  "80c4cd2508883270064e7a2519e1c44a6cbd60ec2e8a4f85fa4ad966a44679ac",
  "8eddc3e59ab3e997b79ea719c83af96f764e810c9bfa76ba19e5072429d2c262",
  "9d9d6c9e57ede469777d6014e6e4d15e558611725297f90b07c1ddfc54321224",
  "a1c26be734683e2b941f70832a15e5f1d6bde0b3b81dd95dc00b44afd1588612",
  "b5f77349b89d94eec7036d3dffc4b57886e5b1f62178f9592550db1b30bb0316",
  "bb58b0526a15f5debe3e8eb7e48664f7833aef4907e775b549ee79cc54c631fc",
  "bce14a9121c122fba67bb63cdec86bca22cae19b5b15ed1ed1474263b8a9e9c5",
  "be83ee7a5e1ef9ea70392445177a842977ccc7c7e124d5374870a68c10db901d",
  "bff3626baa03d9c0c66a51b82cab67bb33f6196ef1da5b4d16050d0d7e008b65",
  "c38429b8e6ab441a3cc01c472d806bc0223cf580ab9e4423919bbb9aa49d6917",
  "c9eea445ffb6cc15b4fc0d2c6767c9b67fbead10ef0714c594a8e3442d1db4a7",
  "d6e626334c03ab4339f0635466ce26aaae03f88ad68fbd574e99579ae2884e9a",
  "dcadcef6535d1bb7cb9d284c0560a68f51cff20d571c18f7623dc5e0bd2313f2",
  "de6e823f2317fd5b46ebccb0b470ce8a72323c3eb3fca10d0dd866d8434c6581",
  "e3265bcadb738b58ab7ed4f4d8056a5d31dd616af4ddf35b2f1dcb4b225a3f23",
  "e379e3e3f0d8970aeb9683d9d28926703e724c3d2a2848dc115c43674d180bff",
  "e58d628bdd4f67d4b87b6b185b13ad95d83b229c6d8c1774beb1f6e212b74505",
  "e85acfe9a9340d365ade0b0c3f71c01f4a325c2142fa81308a8521e87f55280e",
  "e8d3aaef0861ea4938723b27784f109f46dfcf1e00dffb9c473eaa50c1c2c19c",
  "e951f02d984de5e9f43b94f1766f8bf3775d38a61e51eedbbf43326c8e01d8fd",
  "f3742f08c2d2208e20d4db1e190e0ff50915ad6c057e86b82e1ca860b7dca32c",
  "f4bfd6af17614a2898e6b981d236e2428545417d8b751af733237bf2e4598b0d",
]);
async function historicalFence3498(key) {
  if (!key.startsWith("studio/previews/")) return false;
  const digest=await sha256Hex(key);
  return HISTORICAL_FENCE3498.has(digest) || HISTORICAL_FENCE6124.has(digest) || HISTORICAL_FENCE6124_TWENTY.has(digest) || HISTORICAL_FENCE6124_STANDING.has(digest);
}
const MAX_UPLOAD_BYTES = 250 * 1024 * 1024;
const MAX_LIST = 100;
const MAX_DELETE = 20;
const PUBLISH_TTL_POLICY =
  "Publish and studio/previews objects are retained until authenticated post-publish cleanup deletes keys pointed at by a released Platform Output. Incomplete multipart uploads abort after 7 days by R2 default. Branding keys are never deleted.";

export default {
  async fetch(request, env) {
    try {
      if (request.method === "OPTIONS") return corsResponse(null, 204);
      const url = new URL(request.url);

      if (url.pathname === "/health") {
        return json({
          ok: true,
          service: SERVICE,
          version: VERSION,
          bucket_configured: Boolean(resolveBucket(env)),
          exact_render_preview_read_v1: true,
          managed_render_preview_conditional_put_v1: true,
          managed_render_preview_atomic_multipart_v1: true,
          managed_render_preview_native_sha256_v1: true,
          accepted_methods: ["GET", "PUT", "POST", "DELETE"],
          multipart_actions: ["mpu-create", "mpu-part", "mpu-complete", "mpu-abort"],
          cleanup_prefixes: CLEANUP_PREFIXES,
          historical_write_fence_3498: {version:1, key_count:HISTORICAL_FENCE3498.size, deletion_authority:false},
          historical_write_fence_6124: {version:1,key_count:HISTORICAL_FENCE6124.size,deletion_authority:false},
          historical_write_fence_6124_twenty: {version:1,key_count:HISTORICAL_FENCE6124_TWENTY.size,deletion_authority:false},
          historical_write_fence_6124_standing: {version:1,key_count:HISTORICAL_FENCE6124_STANDING.size,deletion_authority:false},
          ttl_policy: PUBLISH_TTL_POLICY,
        });
      }

      const authorized = await isAuthorized(request, env);
      if (!authorized) return json({ ok: false, error: "Forbidden" }, 403);

      const bucket = resolveBucket(env);
      if (!bucket) return json({ ok: false, error: "R2 bucket binding missing" }, 500);

      if (request.method === "GET" && url.pathname === "/internal/render-preview") {
        return await readRenderPreview(bucket, url);
      }

      if (request.method === "GET" && url.pathname === "/internal/story-audio") {
        return await readStoryAudio(bucket, url);
      }

      if (request.method === "GET" && url.pathname === "/lifecycle/report") {
        return json(await reportPrefix(bucket, url.searchParams.get("prefix") || "", url.searchParams.get("cursor") || ""));
      }

      if (request.method === "GET" && url.pathname === "/lifecycle/object") {
        return json(await headObject(bucket, url.searchParams.get("key") || ""));
      }

      if (request.method === "DELETE" && url.pathname === "/lifecycle/object") {
        return json(
          await deleteObjects(bucket, request, [url.searchParams.get("key") || ""].filter(Boolean), url.searchParams)
        );
      }

      if (request.method === "DELETE" && url.pathname === "/lifecycle/objects") {
        const body = await readJson(request);
        const keys = Array.isArray(body.keys) ? body.keys.map((value) => String(value || "")) : [];
        return json(await deleteObjects(bucket, request, keys, url.searchParams));
      }

      const action = String(url.searchParams.get("action") || "").trim();
      // Cover PUT and every multipart mutation, including in-flight uploads
      // completing after this version is deployed. GET inventory stays available.
      if ((request.method === "PUT" || request.method === "POST") &&
          await historicalFence3498(normalizeKey(url.searchParams.get("key") || ""))) {
        return json({ok:false,error:"Historical object is fenced for owner-approved review"},409);
      }
      const normalizedKey = normalizeKey(url.searchParams.get("key") || "");
      if (managedRenderPreviewKey(normalizedKey) && ["mpu-create","mpu-part","mpu-complete","mpu-abort"].includes(action)) {
        return await managedMultipart(bucket,request,url,normalizedKey,action);
      }
      if (request.method === "POST" && action === "mpu-create") {
        return json(await mpuCreate(bucket, request, url));
      }
      if (request.method === "PUT" && action === "mpu-part") {
        return json(await mpuPart(bucket, request, url));
      }
      if (request.method === "POST" && action === "mpu-complete") {
        return json(await mpuComplete(bucket, request, url));
      }
      if (request.method === "POST" && action === "mpu-abort") {
        return json(await mpuAbort(bucket, url));
      }

      if (request.method === "PUT") {
        const result = await putObject(bucket, request, url);
        const status = result.ok ? 200 : result.error === "Upload too large" ? 413 : result.error === "Render preview already exists" ? 412 : 400;
        return json(result, status);
      }

      return json({ ok: false, error: "Method not allowed" }, 405);
    } catch (error) {
      return json({ ok: false, error: error instanceof Error ? error.message : "Unexpected error" }, 500);
    }
  },
};

function resolveBucket(env) {
  return env.PUBLISH_BUCKET || env.STUDIO_MEDIA || env.MEDIA_BUCKET || env.BUCKET || null;
}

async function isAuthorized(request, env) {
  const supplied = String(request.headers.get("x-pipeline-secret") || "").trim();
  if (!supplied) return false;
  const configured = [env.R2_UPLOAD_WORKER_SECRET, env.PIPELINE_SECRET, env.UPLOAD_SECRET]
    .map((value) => String(value || "").trim())
    .filter(Boolean);
  if (configured.some((value) => safeEqual(supplied, value))) return true;
  return safeEqual(await sha256Hex(supplied), LEGACY_SECRET_SHA256);
}

function normalizeKey(value) {
  return String(value || "")
    .trim()
    .replace(/^\/+/, "")
    .replace(/\/{2,}/g, "/");
}

function prefixAllowed(key, prefixes) {
  return prefixes.some((prefix) => key === prefix.slice(0, -1) || key.startsWith(prefix));
}

function cleanupKeyAllowed(key) {
  if (!prefixAllowed(key, CLEANUP_PREFIXES)) return false;
  if (prefixAllowed(key, CLEANUP_DENY_PREFIXES)) return false;
  return true;
}

function inferContentType(key) {
  const lower = key.toLowerCase();
  if (lower.endsWith(".mp4")) return "video/mp4";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".txt") || lower.endsWith(".json")) return "text/plain; charset=UTF-8";
  return "application/octet-stream";
}

function outputIdFromKey(key) {
  const nested = key.match(/^publish\/platform-output-(\d+)\//);
  if (nested) return nested[1];
  const flat = key.match(/^publish\/platform-output-(\d+)\.[A-Za-z0-9]+$/);
  return flat ? flat[1] : "";
}

function finalFileIdFromKey(key) {
  const nested = key.match(/^publish\/platform-output-\d+\/([^/]+)\.[A-Za-z0-9]+$/);
  return nested ? nested[1] : "";
}

function objectRecord(object) {
  const uploaded = object.uploaded ? new Date(object.uploaded).toISOString() : "";
  const ageMs = object.uploaded ? Date.now() - new Date(object.uploaded).getTime() : 0;
  return {
    key: object.key,
    size: object.size,
    uploaded,
    age_days: Number((ageMs / 86400000).toFixed(2)),
    etag: object.httpEtag || object.etag || "",
    custom_metadata: object.customMetadata || {},
    output_id: (object.customMetadata || {}).outputId || outputIdFromKey(object.key),
    final_file_id: (object.customMetadata || {}).finalFileId || finalFileIdFromKey(object.key),
    retain_class: (object.customMetadata || {}).retainClass || (object.key.startsWith("studio/previews/") ? "preview" : "publish"),
    cleanup_allowed: cleanupKeyAllowed(object.key),
  };
}

async function reportPrefix(bucket, rawPrefix, cursor = "") {
  const prefix = normalizeKey(rawPrefix);
  if (!prefix) return { ok: false, error: "Missing prefix" };
  if (!prefixAllowed(prefix, ALLOWED_PREFIXES)) return { ok: false, error: "Prefix not allowed" };
  // Opaque provider cursor, never used as a key or deletion authority.
  if (typeof cursor !== "string" || cursor.length > 4096 || /[\x00-\x1f\x7f]/.test(cursor)) {
    return { ok: false, error: "Invalid inventory cursor" };
  }
  const listed = await bucket.list({
    prefix,
    limit: MAX_LIST,
    ...(cursor ? {cursor} : {}),
    include: ["customMetadata", "httpMetadata"],
  });
  if (listed.truncated && (typeof listed.cursor !== "string" || !listed.cursor || listed.cursor === cursor || listed.cursor.length > 4096)) {
    return { ok: false, error: "Inventory continuation unverified" };
  }
  const objects = (listed.objects || []).map(objectRecord);
  return {
    ok: true,
    service: SERVICE,
    version: VERSION,
    prefix,
    truncated: Boolean(listed.truncated),
    next_cursor: listed.truncated ? listed.cursor : null,
    count: objects.length,
    ttl_policy: PUBLISH_TTL_POLICY,
    objects,
  };
}

async function readRenderPreview(bucket, url) {
  // Authenticated, exact revision-specific video only. Stream the conditional
  // object read; the caller independently hashes every byte. No arbitrary
  // bucket reads, public cache, mutation, or unbounded Worker buffering.
  const key = url.searchParams.get("key") || "";
  const size = url.searchParams.get("size") || "";
  if (!/^studio\/previews\/(?:rec[A-Za-z0-9]{14}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/jobs\/job-[A-Za-z0-9_-]{1,116}\.mp4$/.test(key)
      || /[\r\n]/.test(key) || !/^[1-9][0-9]{0,9}$/.test(size) || /[\r\n]/.test(size) || Number(size) > 2147483648
      || url.searchParams.getAll("key").length !== 1 || url.searchParams.getAll("size").length !== 1) {
    return json({ok:false,error:"Invalid render preview identity"},400);
  }
  const head = await bucket.head(key);
  if (!head) return json({ok:false,error:"Not found",key},404);
  if (head.key !== key || head.size !== Number(size) || !head.etag
      || head.httpMetadata?.contentType !== "video/mp4") {
    return json({ok:false,error:"Render preview metadata conflict"},409);
  }
  const object = await bucket.get(key,{onlyIf:{etagMatches:head.etag}});
  if (!object || !object.body || object.key !== key || object.size !== head.size
      || object.etag !== head.etag || object.httpMetadata?.contentType !== "video/mp4") {
    return json({ok:false,error:"Render preview changed during read"},409);
  }
  const native = managedRenderPreviewKey(key) ? nativePreviewReceipt(object,key) : null;
  if (native && (head.version !== native.version ||
      !/^[A-Za-z0-9_.:-]{1,200}$/.test(native.version))) {
    await object.body.cancel().catch(()=>{});
    return json({ok:false,error:"Render preview native version conflict"},409);
  }
  return new Response(object.body,{headers:{
    ...(native ? {"X-Render-Preview-Sha256":native.sha256,"X-Render-Preview-Version":native.version} : {}),
    "Content-Type":"video/mp4",
    "Content-Length":String(head.size),
    "Cache-Control":"private, no-store",
    "X-Content-Type-Options":"nosniff"
  }});
}

async function readStoryAudio(bucket, url) {
  // Shared-secret authentication has already passed. Never expose arbitrary
  // bucket objects or bytes that do not match a persisted narration receipt.
  const key = url.searchParams.get("key") || "";
  const expected = url.searchParams.get("sha256") || "";
  if (!/^studio\/previews\/story-voiceover\/rec[A-Za-z0-9]{14}\/[a-f0-9]{64}\.mp3$/.test(key)
      || !/^[a-f0-9]{64}$/.test(expected)) {
    return json({ok:false,error:"Invalid Story audio identity"},400);
  }
  const head = await bucket.head(key);
  if (!head) return json({ok:false,error:"Story audio not found"},404);
  if (head.size <= 0 || head.size > 8 * 1024 * 1024) {
    return json({ok:false,error:"Story audio exceeds bounded size"},413);
  }
  const object = await bucket.get(key,{onlyIf:{etagMatches:head.etag}});
  if (!object || !object.body || object.size !== head.size) {
    return json({ok:false,error:"Story audio changed during read"},409);
  }
  const bytes = await object.arrayBuffer();
  const actual = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)))
    .map(value=>value.toString(16).padStart(2,"0")).join("");
  if (bytes.byteLength !== head.size || actual !== expected) {
    return json({ok:false,error:"Story audio checksum mismatch"},409);
  }
  return new Response(bytes,{headers:{
    "Content-Type":"audio/mpeg",
    "Content-Length":String(bytes.byteLength),
    "Cache-Control":"private, no-store",
    "X-Content-Type-Options":"nosniff"
  }});
}

async function headObject(bucket, rawKey) {
  const key = normalizeKey(rawKey);
  if (!key) return { ok: false, error: "Missing key" };
  if (!prefixAllowed(key, ALLOWED_PREFIXES)) return { ok: false, error: "Key prefix not allowed" };
  const object = await bucket.head(key);
  if (!object) return { ok: false, error: "Not found", key };
  const native = managedRenderPreviewKey(key) ? nativePreviewReceipt(object,key) : null;
  return { ok: true, object: {...objectRecord(object), ...(native ? {native_preview_receipt:native} : {})} };
}

async function deleteObjects(bucket, request, rawKeys, searchParams) {
  const dryRun = String(searchParams.get("dry_run") || "") === "true";
  const confirm = String(request.headers.get("x-lifecycle-confirm") || "");
  if (!dryRun && confirm !== "DELETE") {
    return { ok: false, error: "Missing x-lifecycle-confirm: DELETE" };
  }
  const keys = [...new Set(rawKeys.map(normalizeKey).filter(Boolean))];
  if (!keys.length) return { ok: false, error: "Missing keys" };
  if (keys.length > MAX_DELETE) return { ok: false, error: `Refusing more than ${MAX_DELETE} keys` };
  const denied = keys.filter((key) => !cleanupKeyAllowed(key));
  if (denied.length) {
    return { ok: false, error: "Key not in cleanup allowlist", denied, deleted: [] };
  }
  const deleted = [];
  if (!dryRun) {
    for (const key of keys) {
      if (await historicalFence3498(key)) return {ok:false,error:"Historical object is fenced for owner-approved review",deleted:[]};
    }
    for (const key of keys) {
      await bucket.delete(key);
      deleted.push(key);
    }
  }
  return {
    ok: true,
    dry_run: dryRun,
    requested: keys,
    deleted,
    would_delete: dryRun ? keys : [],
  };
}

function objectHttpMetadata(key, contentType) {
  return {
    contentType,
    cacheControl: key.startsWith("publish/") ? "public, max-age=31536000, immutable" : "public, max-age=300",
  };
}

function objectCustomMetadata(request, key) {
  const outputId = String(request.headers.get("x-output-id") || outputIdFromKey(key) || "");
  const finalFileId = String(request.headers.get("x-final-file-id") || finalFileIdFromKey(key) || "");
  const retainClass = String(request.headers.get("x-retain-class") || (key.startsWith("studio/previews/") ? "preview" : "publish"));
  return { outputId, finalFileId, retainClass };
}

// Managed multipart uploads never complete directly at the final key.
// Stage under a unique private-by-convention namespace, then use the same
// provider atomic condition as direct PUT. FixedLengthStream supplies a
// known length without buffering the whole video in Worker memory.
const STAGE_PREFIX = "_studio-render-staging/v1/";
const MAX_MANAGED_BYTES = 1024 * 1024 * 1024;
function stageIdentity(key, uploadId) {
  if (typeof uploadId !== "string" || uploadId.length > 4096) return null;
  const match = /^stage-v1:([0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}):(.+)$/.exec(uploadId);
  if (!match || /[\x00-\x1f\x7f]/.test(uploadId)) return null;
  return {key: STAGE_PREFIX + key + "/" + match[1], uploadId: match[2]};
}
async function managedMultipart(bucket, request, url, key, action) {
  if (action === "mpu-create" && request.method === "POST") {
    if (await bucket.head(key)) return json({ok:false,error:"Render preview already exists",key},412);
    const token = crypto.randomUUID();
    const stageKey = STAGE_PREFIX + key + "/" + token;
    const upload = await bucket.createMultipartUpload(stageKey, {
      httpMetadata:{contentType:"video/mp4",cacheControl:"private, no-store"},
      customMetadata:{managedRenderTarget:key, managedRenderStage:token},
    });
    return json({ok:true,key,uploadId:"stage-v1:"+token+":"+upload.uploadId,content_type:"video/mp4"});
  }
  const supplied = url.searchParams.get("uploadId") || "";
  const stage = stageIdentity(key,supplied);
  if (!stage) {
    // Old uploads may be aborted, but can never complete on a final key.
    if (action === "mpu-abort" && request.method === "POST" && supplied && supplied.length <= 4096) {
      await bucket.resumeMultipartUpload(key,supplied).abort();
      return json({ok:true,key,uploadId:supplied,aborted:true});
    }
    return json({ok:false,error:"Managed multipart staging identity required"},409);
  }
  const upload = bucket.resumeMultipartUpload(stage.key,stage.uploadId);
  if (action === "mpu-abort" && request.method === "POST") {
    // No final-object deletion authority; abort only the exact staging upload.
    await upload.abort();
    return json({ok:true,key,uploadId:supplied,aborted:true});
  }
  if (action === "mpu-part" && request.method === "PUT") {
    const part = Number(url.searchParams.get("partNumber")||"0");
    const length = Number(request.headers.get("content-length")||"0");
    if (!Number.isInteger(part)||part<1||part>10000||length>MAX_UPLOAD_BYTES)
      return json({ok:false,error:"Invalid managed multipart part"},400);
    const result = await upload.uploadPart(part,request.body);
    return json({ok:true,key,uploadId:supplied,partNumber:part,etag:result.etag});
  }
  if (action !== "mpu-complete" || request.method !== "POST")
    return json({ok:false,error:"Method not allowed"},405);
  const input = await readJson(request);
  const parts = input.parts;
  // Optional for compatibility during protected Runner rollout. Missing
  // checksums cannot become housekeeping proof; malformed ones never write.
  const expectedSha = input.sha256;
  if (expectedSha !== undefined && !validPreviewSha(expectedSha))
    return json({ok:false,error:"Invalid render preview SHA256"},400);
  if (!Array.isArray(parts)||!parts.length||parts.length>10000||
      parts.some((p,i)=>!p||p.partNumber!==i+1||typeof p.etag!=="string"||!p.etag||p.etag.length>256))
    return json({ok:false,error:"Invalid managed multipart manifest"},400);
  // A response lost after staging completion may be reconciled from that
  // exact stage object; it still cannot overwrite the final object.
  let staged = await bucket.head(stage.key);
  if (!staged) {
    await upload.complete(parts);
    staged = await bucket.head(stage.key);
  }
  if (!staged||staged.key!==stage.key||!staged.etag||
      !Number.isSafeInteger(staged.size)||staged.size<=0||staged.size>MAX_MANAGED_BYTES||
      staged.customMetadata?.managedRenderTarget!==key||
      staged.customMetadata?.managedRenderStage!==stage.key.slice(-36)||
      staged.httpMetadata?.contentType!=="video/mp4")
    return json({ok:false,error:"Managed staged object unverified"},409);
  const object = await bucket.get(stage.key,{onlyIf:{etagMatches:staged.etag}});
  if (!object||!object.body||object.key!==stage.key||object.etag!==staged.etag||object.size!==staged.size)
    return json({ok:false,error:"Managed staged object changed"},409);
  const stream = new FixedLengthStream(staged.size);
  // Pipe and commit concurrently; on failure cancel the reader via the
  // stream, preserving the final object's atomic create-only semantics.
  const controller = new AbortController();
  const piping = object.body.pipeTo(stream.writable,{signal:controller.signal});
  // Attach a rejection handler immediately; the R2 operation may outlive the pipe.
  piping.catch(()=>{});
  let committed;
  try {
    committed = await bucket.put(key,stream.readable,{
      onlyIf:new Headers({"If-None-Match":"*"}),
      ...(expectedSha !== undefined ? {sha256:expectedSha} : {}),
      httpMetadata:objectHttpMetadata(key,"video/mp4"),
      customMetadata:{uploadedBy:SERVICE,retainClass:"preview"},
    });
    if (!committed) {
      controller.abort();
      await stream.readable.cancel().catch(()=>{});
      await piping.catch(()=>{});
      await bucket.delete(stage.key);
      return json({ok:false,error:"Render preview already exists",key},412);
    }
    await piping;
  } catch (error) {
    controller.abort();
    await stream.readable.cancel().catch(()=>{});
    await piping.catch(()=>{});
    throw error;
  }
  const native = expectedSha === undefined ? null : nativePreviewReceipt(committed,key,expectedSha,staged.size);
  if (expectedSha !== undefined && !native)
    return json({ok:false,error:"Render preview native receipt unverified",key},409);
  // Delete only our unique staging object after final commit. A lost cleanup
  // response cannot authorize a rewrite of the final object.
  await bucket.delete(stage.key);
  return json({ok:true,key,uploadId:supplied,public_url:"https://media.chicagoshining.com/"+key,parts:parts.length,
    ...(native ? {native_preview_receipt:native} : {})});
}

async function mpuCreate(bucket, request, url) {
  const key = normalizeKey(url.searchParams.get("key") || "");
  if (!key) return { ok: false, error: "Missing key" };
  if (!prefixAllowed(key, ALLOWED_PREFIXES)) return { ok: false, error: "Key prefix not allowed" };
  if (typeof bucket.createMultipartUpload !== "function") {
    return { ok: false, error: "Multipart upload is not available on this bucket binding" };
  }
  const contentType = request.headers.get("content-type") || inferContentType(key);
  const customMetadata = {
    uploadedBy: SERVICE,
    uploadedAt: new Date().toISOString(),
    ...objectCustomMetadata(request, key),
  };
  const upload = await bucket.createMultipartUpload(key, {
    httpMetadata: objectHttpMetadata(key, contentType),
    customMetadata,
  });
  return {
    ok: true,
    key,
    uploadId: upload.uploadId,
    content_type: contentType,
    custom_metadata: objectCustomMetadata(request, key),
  };
}

async function mpuPart(bucket, request, url) {
  const key = normalizeKey(url.searchParams.get("key") || "");
  const uploadId = String(url.searchParams.get("uploadId") || "").trim();
  const partNumber = Number(url.searchParams.get("partNumber") || "0");
  if (!key) return { ok: false, error: "Missing key" };
  if (!prefixAllowed(key, ALLOWED_PREFIXES)) return { ok: false, error: "Key prefix not allowed" };
  if (!uploadId) return { ok: false, error: "Missing uploadId" };
  if (!Number.isInteger(partNumber) || partNumber < 1) return { ok: false, error: "Invalid partNumber" };
  const contentLength = Number(request.headers.get("content-length") || "0");
  if (contentLength > MAX_UPLOAD_BYTES) return { ok: false, error: "Upload too large" };
  const upload = bucket.resumeMultipartUpload(key, uploadId);
  const uploaded = await upload.uploadPart(partNumber, request.body);
  return {
    ok: true,
    key,
    uploadId,
    partNumber,
    etag: uploaded.etag,
  };
}

async function mpuComplete(bucket, request, url) {
  const key = normalizeKey(url.searchParams.get("key") || "");
  const uploadId = String(url.searchParams.get("uploadId") || "").trim();
  if (!key) return { ok: false, error: "Missing key" };
  if (!prefixAllowed(key, ALLOWED_PREFIXES)) return { ok: false, error: "Key prefix not allowed" };
  if (!uploadId) return { ok: false, error: "Missing uploadId" };
  const body = await readJson(request);
  const parts = Array.isArray(body.parts) ? body.parts : [];
  const normalized = parts
    .map((part) => ({
      partNumber: Number(part?.partNumber || part?.part_number || 0),
      etag: String(part?.etag || ""),
    }))
    .filter((part) => Number.isInteger(part.partNumber) && part.partNumber > 0 && part.etag);
  if (!normalized.length) return { ok: false, error: "Missing parts" };
  const upload = bucket.resumeMultipartUpload(key, uploadId);
  await upload.complete(normalized);
  return {
    ok: true,
    key,
    uploadId,
    public_url: `https://media.chicagoshining.com/${key}`,
    parts: normalized.length,
  };
}

async function mpuAbort(bucket, url) {
  const key = normalizeKey(url.searchParams.get("key") || "");
  const uploadId = String(url.searchParams.get("uploadId") || "").trim();
  if (!key) return { ok: false, error: "Missing key" };
  if (!prefixAllowed(key, ALLOWED_PREFIXES)) return { ok: false, error: "Key prefix not allowed" };
  if (!uploadId) return { ok: false, error: "Missing uploadId" };
  const upload = bucket.resumeMultipartUpload(key, uploadId);
  await upload.abort();
  return { ok: true, key, uploadId, aborted: true };
}

// Only managed render job keys are immutable on the direct PUT path.
// Other upload namespaces keep their established behavior. A Worker binding
// multipart complete has no conditional option; do not claim that it is
// protected by this direct PUT fence.
function managedRenderPreviewKey(key) {
  return /^studio\/previews\/(?:rec[A-Za-z0-9]{14}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/jobs\/job-[0-9]{14}-[a-f0-9]{8}-[a-f0-9]{32}\.mp4$/.test(key)
    && !/[\r\n]/.test(key);
}

// Only provider-validated native checksum and immutable version count.
// ETag, caller metadata and the expected digest alone never establish proof.
function validPreviewSha(value) {
  return typeof value==="string" && /^[a-f0-9]{64}$/.test(value);
}
function nativePreviewReceipt(object,key,expectedSha,expectedSize) {
  const checksum=object?.checksums?.sha256;
  if (!(checksum instanceof ArrayBuffer)||checksum.byteLength!==32||
      object.key!==key||typeof object.version!=="string"||!object.version||
      object.version.length>200||/[\x00-\x1f\x7f]/.test(object.version)||
      !Number.isSafeInteger(object.size)||object.size<=0)return null;
  const sha256=Array.from(new Uint8Array(checksum),n=>n.toString(16).padStart(2,"0")).join("");
  if ((expectedSha!==undefined&&sha256!==expectedSha)||
      (expectedSize!==undefined&&object.size!==expectedSize))return null;
  return {schema:"studio.r2-native-preview.1",key,version:object.version,sha256,size_bytes:object.size};
}

async function putObject(bucket, request, url) {
  const key = normalizeKey(url.searchParams.get("key") || "");
  if (!key) return { ok: false, error: "Missing key" };
  if (!prefixAllowed(key, ALLOWED_PREFIXES)) return { ok: false, error: "Key prefix not allowed" };
  const contentLength = Number(request.headers.get("content-length") || "0");
  if (contentLength > MAX_UPLOAD_BYTES) return { ok: false, error: "Upload too large" };
  const contentType = request.headers.get("content-type") || inferContentType(key);
  const outputId = String(request.headers.get("x-output-id") || outputIdFromKey(key) || "");
  const finalFileId = String(request.headers.get("x-final-file-id") || finalFileIdFromKey(key) || "");
  const retainClass = String(request.headers.get("x-retain-class") || (key.startsWith("studio/previews/") ? "preview" : "publish"));
  const createOnly = managedRenderPreviewKey(key);
  const expectedSha = createOnly ? request.headers.get("x-render-preview-sha256") : null;
  if (expectedSha !== null && (!validPreviewSha(expectedSha)||!Number.isSafeInteger(contentLength)||contentLength<=0))
    return {ok:false,error:"Invalid render preview SHA256 or length"};
  const committed = await bucket.put(key, request.body, {
    ...(expectedSha !== null ? {sha256:expectedSha} : {}),
    ...(createOnly ? {onlyIf: new Headers({"If-None-Match":"*"})} : {}),
    httpMetadata: {
      contentType,
      cacheControl: key.startsWith("publish/") ? "public, max-age=31536000, immutable" : "public, max-age=300",
    },
    customMetadata: {
      uploadedBy: SERVICE,
      uploadedAt: new Date().toISOString(),
      outputId,
      finalFileId,
      retainClass,
    },
  });
  if (createOnly && !committed) return {ok:false,error:"Render preview already exists",key};
  const native = expectedSha===null ? null : nativePreviewReceipt(committed,key,expectedSha,contentLength);
  if (expectedSha!==null && !native)return {ok:false,error:"Render preview native receipt unverified",key};
  return {
    ok: true,
    key,
    public_url: `https://media.chicagoshining.com/${key}`,
    content_type: contentType,
    custom_metadata: { outputId, finalFileId, retainClass },
    ...(native ? {native_preview_receipt:native} : {}),
  };
}

async function readJson(request) {
  const text = await request.text();
  if (!text) return {};
  return JSON.parse(text);
}

function json(body, status = 200) {
  if (body && body.ok === false && status === 200) {
    if (body.error === "Not found") status = 404;
    else if (body.error === "Forbidden" || String(body.error || "").includes("allowlist")) status = 403;
    else if (String(body.error || "").includes("Missing")) status = 400;
    else status = 400;
  }
  return corsResponse(JSON.stringify(body), status, {
    "Content-Type": "application/json; charset=UTF-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  });
}

function corsResponse(body, status = 200, headers = {}) {
  return new Response(body, {
    status,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, PUT, POST, DELETE, OPTIONS",
      "Access-Control-Allow-Headers":
        "content-type, x-pipeline-secret, x-lifecycle-confirm, x-output-id, x-final-file-id, x-retain-class, x-render-preview-sha256",
      ...headers,
    },
  });
}

async function sha256Hex(value) {
  const data = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a, b) {
  const left = String(a || "");
  const right = String(b || "");
  if (left.length !== right.length) return false;
  let out = 0;
  for (let i = 0; i < left.length; i += 1) out |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return out === 0;
}
