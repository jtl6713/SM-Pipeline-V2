"""Read-only Chromium acceptance of the deployed Studio Ideas drawer (#3334).

A Cloudflare Access service identity is used, never a simulated owner login.
All outbound non-GET/HEAD requests and cross-origin requests are blocked.
This does not certify a positive upload, selection save or owner session.
"""
import json
import os
import re
from pathlib import Path
from urllib.parse import urlsplit, parse_qs

from playwright.sync_api import sync_playwright, expect

ORIGIN = "https://studio.chicagoshining.com"
TARGETS = [
    ("chicago", 2523, "Geneva", r"chicago"),
    ("la", 2533, "San Pedro", r"los angeles|\bLA\b"),
    ("miami", 2543, "Miami Springs", r"miami"),
    ("nyc", 2553, "City Island", r"new york|\bNYC\b"),
]
EVIDENCE = Path(os.environ.get("QA_EVIDENCE", "/tmp/3334-browser-evidence.json"))

def need(value, code):
    if not value:
        raise RuntimeError(code)

def response_for(response, idea_id, explicit=False):
    u = urlsplit(response.url)
    q = parse_qs(u.query)
    return (
        f"{u.scheme}://{u.netloc}" == ORIGIN
        and u.path == f"/api/ideas/{idea_id}/library-suggestions"
        and q.get("candidate_only") == ["1"]
        and bool(q.get("q")) == explicit
        and response.request.method == "GET"
    )

def run():
    credentials = {
        "CF-Access-Client-Id": os.environ.get("CF_ACCESS_CLIENT_ID", ""),
        "CF-Access-Client-Secret": os.environ.get("CF_ACCESS_CLIENT_SECRET", ""),
    }
    need(all(credentials.values()), "access_service_credentials_missing")
    result = {"ok": False, "mode": "live Chromium read-only; service identity", "results": [], "stage": "start", "bootstrap_http": {}, "page_errors": 0, "blocked_write_count": 0, "route_errors": 0}
    blocked_writes = []
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True)
            context = browser.new_context(service_workers="block", viewport={"width": 1440, "height": 1000})
            def route_readonly(route):
                request = route.request
                u = urlsplit(request.url)
                if request.method not in ("GET", "HEAD"):
                    blocked_writes.append(request.method)
                    result["blocked_write_count"] = len(blocked_writes)
                    return route.abort()
                if f"{u.scheme}://{u.netloc}" != ORIGIN:
                    return route.abort()
                # Fetch only this exact HTTPS origin. Never forward access credentials
                # through a redirect, even if the server suggests another origin.
                headers = {**request.headers, **credentials}
                try:
                    response = route.fetch(headers=headers, max_redirects=0, max_retries=0, timeout=25000)
                except Exception:
                    result["route_errors"] += 1
                    return route.abort()
                # Only fixed, non-sensitive route categories and HTTP codes.
                kind = ("root" if u.path == "/" else "profiles" if u.path == "/api/profiles"
                        else "api_other" if u.path.startswith("/api/") else "static")
                key = f"{kind}:{response.status}"
                result["bootstrap_http"][key] = result["bootstrap_http"].get(key, 0) + 1
                if 300 <= response.status < 400:
                    # Let the browser follow only exact same-origin redirects.
                    # The route handler checks origin and method again before fetch.
                    from urllib.parse import urljoin
                    dest = urlsplit(urljoin(request.url, response.headers.get("location", "")))
                    if f"{dest.scheme}://{dest.netloc}" != ORIGIN or not response.headers.get("location"):
                        return route.abort()
                route.fulfill(response=response)
            context.route("**/*", route_readonly)
            # Preflight the actual service identity, not a synthetic owner login.
            result["stage"] = "profiles_preflight"
            preflight = context.request.get(ORIGIN + "/api/profiles", headers=credentials, max_redirects=0, timeout=25000)
            result["profile_preflight_http"] = preflight.status
            need(preflight.ok, "service_profile_read_failed")
            try:
                profiles = preflight.json()
            except Exception:
                raise RuntimeError("service_profile_response_not_json")
            need(isinstance(profiles.get("records"), list) and len(profiles["records"]) >= 4, "service_profile_inventory_incomplete")
            result["profile_preflight_count"] = len(profiles["records"])
            page = context.new_page()
            def count_page_error(_error):
                result["page_errors"] += 1
            page.on("pageerror", count_page_error)
            page.set_default_timeout(25000)
            result["stage"] = "navigate_studio"
            response = page.goto(ORIGIN + "/", wait_until="domcontentloaded")
            need(response is not None and response.ok, "studio_page_unavailable")
            selector = page.locator("#studioProfileSelect")
            result["stage"] = "profile_selector_present"
            expect(selector).to_have_count(1, timeout=30000)
            result["stage"] = "profile_selector_bootstrap"
            expect(selector).to_be_enabled(timeout=90000)
            result["stage"] = "ideas_navigation"
            page.locator('[data-page="ideas"]').click()
            for profile, number, query, pattern in TARGETS:
                result["stage"] = "profile_selection"
                evidence = {"profile": profile, "candidate": number, "pass": False}
                result["results"].append(evidence)
                options = selector.locator("option").evaluate_all(
                    "(opts) => opts.map(o => ({value:o.value,label:o.textContent}))"
                )
                matches = [o for o in options if o["value"] and re.search(pattern, o["label"], re.I)]
                need(len(matches) == 1, "profile_option_not_unique")
                selector.select_option(value=matches[0]["value"])
                result["stage"] = "current_section"
                section = page.locator('[data-idea-section-toggle="current"]')
                expect(section).to_be_visible(timeout=60000)
                if section.get_attribute("aria-expanded") == "false":
                    section.click()
                row = page.locator("#ideasList tr[data-idea-row]").filter(
                    has=page.locator(".title-cell").filter(has_text=re.compile(rf"^{number}\s*[–-]"))
                )
                result["stage"] = "candidate_row"
                expect(row).to_have_count(1, timeout=60000)
                idea_id = row.get_attribute("data-idea-row")
                need(bool(re.fullmatch(r"rec[A-Za-z0-9]+", idea_id or "")), "candidate_record_invalid")
                result["stage"] = "open_manage"
                row.get_by_role("button", name="Manage", exact=True).click()
                expect(page.locator("#ideaDetailCandidate")).to_have_text(f"#{number}")
                expect(page.locator("#ideaDetailStatus")).to_contain_text("On Hold", ignore_case=True)
                result["stage"] = "manage_controls"
                for control in ("useExistingLibraryButton", "watchIdeaPhotosButton", "matchIdeaPhotosButton"):
                    expect(page.locator("#" + control)).to_be_visible()
                    expect(page.locator("#" + control)).to_be_enabled()
                expect(page.locator("#ideaDirectUploadInput")).to_be_enabled()
                expect(page.locator("#ideaProductionModeHint")).to_contain_text("newly acquired media")
                timeline = page.locator("#createIdeaTimelineButton")
                need(not timeline.is_visible() or timeline.is_disabled(), "timeline_not_gated")
                result["stage"] = "suggested_search"
                with page.expect_response(lambda r: response_for(r, idea_id)) as pending:
                    page.locator("#useExistingLibraryButton").click()
                need(pending.value.ok, "suggested_search_http_failed")
                expect(page.locator("#ideaLibraryPicker")).to_be_visible()
                expect(page.locator("#ideaLibraryContinueButton")).to_have_text("Save selection to Idea")
                result["stage"] = "explicit_search"
                with page.expect_response(lambda r: response_for(r, idea_id, True)) as pending:
                    page.locator("#ideaLibrarySearch").fill(query)
                search = pending.value
                need(search.ok, "explicit_search_http_failed")
                data = search.json()
                need(data.get("ok") is True and data.get("idea_id") == idea_id, "search_identity_mismatch")
                items = data.get("suggested", []) + data.get("matches", [])
                need(all(isinstance(x.get("candidate_media_new"), bool) for x in items), "missing_acquisition_eligibility")
                expect(page.locator("#ideaLibraryPickerHint")).to_contain_text(query)
                result["stage"] = "acquisition_restriction"
                restricted = next((x for x in items if not x["candidate_media_new"] and re.fullmatch(r"rec[A-Za-z0-9]+", x.get("id", ""))), None)
                if restricted:
                    card = page.locator(f'[data-library-id="{restricted["id"]}"]')
                    expect(card).to_be_visible()
                    if card.get_attribute("data-selected") == "false":
                        card.click()
                        expect(card).to_have_attribute("data-selected", "false")
                        expect(page.locator("#ideaManageMessage")).to_contain_text("requires newly acquired media")
                        evidence["restricted_click_rejected"] = True
                result["stage"] = "find_images_now"
                with page.expect_response(lambda r: response_for(r, idea_id)) as pending:
                    page.locator("#matchIdeaPhotosButton").click()
                need(pending.value.ok, "find_images_http_failed")
                expect(page.locator("#matchIdeaPhotosButton")).to_be_enabled()
                page.locator("#closeIdeaDrawer").click()
                row.get_by_role("button", name="Manage", exact=True).click()
                expect(page.locator("#ideaDetailCandidate")).to_have_text(f"#{number}")
                expect(page.locator("#ideaDetailStatus")).to_contain_text("On Hold", ignore_case=True)
                page.locator("#closeIdeaDrawer").click()
                evidence.update(pass_=True, search_results=len(items), eligible_new=sum(x["candidate_media_new"] for x in items), reopen=True)
                evidence["pass"] = evidence.pop("pass_")
            result["stage"] = "read_only_fence"
            need(not blocked_writes, "unexpected_browser_mutation_blocked")
            result["ok"] = len(result["results"]) == 4 and all(x["pass"] for x in result["results"])
            result["stage"] = "complete"
            context.close()
            browser.close()
    except Exception as error:
        # Never print Playwright exception text, response bodies, cookies or headers.
        result["failure_type"] = type(error).__name__
        if isinstance(error, RuntimeError) and re.fullmatch(r"[a-z_]+", str(error)):
            result["failure_code"] = str(error)
    finally:
        EVIDENCE.write_text(json.dumps(result, indent=2), encoding="utf-8")
        print(json.dumps(result, indent=2))
    return result["ok"]

if __name__ == "__main__":
    raise SystemExit(0 if run() else 1)
