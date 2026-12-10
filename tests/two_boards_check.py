"""PPCA-138 browser check + screenshots for the two boards (Matchup Board and Soccer Hub). Local only; reads published data copies.
Usage: TB_URL=http://127.0.0.1:8138 TB_BASE=http://127.0.0.1:8139 TB_DATA=/path/to/bl-data-copy TB_SHOTS=/path python3 tests/two_boards_check.py
TB_BASE (optional) is a server of the unchanged origin/main used to tell new console errors from ones that already exist."""
import os, sys, re
from playwright.sync_api import sync_playwright
URL = os.environ.get("TB_URL", "http://127.0.0.1:8138"); BASE = os.environ.get("TB_BASE"); DATA = os.environ.get("TB_DATA", "/tmp/p138/bldata/") ; OUT = os.environ.get("TB_SHOTS", "/tmp/tbshots"); os.makedirs(OUT, exist_ok=True)
fails = []; URLS = set()
def check(ok, msg):
    print(("ok   - " if ok else "FAIL - ") + msg); (fails.append(msg) if not ok else None)

def route(r):
    u = r.request.url.split("?")[0].replace("https://betlab.sportslabshq.com/data/", ""); f = os.path.join(DATA, u)
    if os.path.exists(f): r.fulfill(path=f, headers={"Access-Control-Allow-Origin": "*", "Content-Type": "application/json"})
    else: r.fulfill(status=404, body="")

def open_page(p, base, page, vp):
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"]); ctx = b.new_context(viewport=vp, device_scale_factor=1, has_touch=vp["width"] < 500); pg = ctx.new_page()
    errs = []; pg.urls = set(); pg.on("pageerror", lambda e: errs.append("pageerror " + str(e)[:160]))
    # local-only noise: cross-origin calls (the site's own analytics, the live-score feed) are blocked from 127.0.0.1 and published files missing from the local data copy answer 404.
    # Those are tracked by URL and compared with the unchanged pages below; everything else is a real error.
    pg.on("console", lambda m: errs.append("console " + m.text[:160]) if m.type == "error" and "CORS policy" not in m.text and "Failed to load resource" not in m.text else None)
    pg.on("response", lambda r: pg.urls.add(re.sub(r"[?&]t=\d+", "", r.url)) if r.status >= 400 else None); pg.on("requestfailed", lambda r: pg.urls.add(re.sub(r"[?&]t=\d+", "", r.url)))
    pg.route("https://betlab.sportslabshq.com/data/**", route)
    pg.goto(base + "/" + page, wait_until="load"); return b, pg, errs

def controls(pg, sel):
    return pg.evaluate("""(sel)=>{const lum=c=>{const m=c.match(/[\\d.]+/g).map(Number);return (0.2126*m[0]+0.7152*m[1]+0.0722*m[2])/255};const bad=[];document.querySelectorAll(sel).forEach(e=>{if(!e.offsetParent)return;const c=getComputedStyle(e);if(lum(c.backgroundColor)>0.78&&!(c.backgroundColor.startsWith('rgba')&&/, 0\\)$/.test(c.backgroundColor)))bad.push((e.id||e.className||e.tagName)+' '+c.backgroundColor);if(['BUTTON','SELECT','INPUT'].includes(e.tagName)&&c.webkitAppearance!=='none'&&c.appearance!=='none')bad.push((e.id||e.className||e.tagName)+' appearance '+c.appearance)});return bad}""", sel)

def overflow(pg): return pg.evaluate("document.documentElement.scrollWidth-window.innerWidth")

def run_board(p, tag, vp):
    b, pg, errs = open_page(p, URL, "matchup-board.html", vp); pg.wait_for_selector("#gms [data-tb-game]", timeout=30000); pg.wait_for_timeout(1500)
    shot = lambda n, full=False: (pg.evaluate("window.scrollTo(0,0)"), pg.wait_for_timeout(300), pg.screenshot(path="%s/board-%s-%s.png" % (OUT, tag, n), full_page=full))
    # --- one board per match
    r = pg.evaluate("(()=>{const up=ALL.filter(g=>g.st.board=='up').map(g=>g.id),lv=ALL.filter(g=>g.st.board=='live').map(g=>g.id);return {up:up.length,lv:lv.length,both:up.filter(x=>lv.includes(x)).length,all:ALL.length,dup:ALL.length-new Set(ALL.map(g=>g.id)).size}})()")
    check(r["both"] == 0 and r["dup"] == 0 and r["up"] + r["lv"] == r["all"], tag + ": every match is on exactly one board %s" % r)
    check(pg.evaluate("ALL.filter(g=>g.st.board=='up').every(g=>new Date(g.time)>Date.now()||g.st.k!='pre')"), tag + ": Upcoming holds only not-yet-started matches")
    check(pg.evaluate("ALL.filter(g=>g.st.board=='live').every(g=>new Date(g.time)<=Date.now()||g.st.k!='pre')"), tag + ": Live & Results holds only started matches")
    check(pg.locator("#tbseg button").count() == 2 and pg.locator("#tbseg button.on").inner_text().startswith("Upcoming"), tag + ": Upcoming is the default board when matches are upcoming")
    check(pg.locator("#gms .tb-dh").count() >= 1, tag + ": date headers above the matches")
    check(pg.locator("#tb-chg").count() == 1 and pg.locator("#tb-chg").get_attribute("open") is None, tag + ": 'What changed since the last update' panel, collapsed by default")
    pg.locator("#tb-chg > summary").click(); pg.wait_for_timeout(300)
    check(pg.locator("#tb-chg .tb-ci").count() >= 1, tag + ": changes panel lists moved / new entries with reasons (%d)" % pg.locator("#tb-chg .tb-ci").count())
    check(pg.locator("#tb-removed").count() == 1 and pg.locator("#tb-removed").get_attribute("open") is None, tag + ": 'Removed since last update' is collapsed")
    check(pg.locator("#tb-chg .tb-w").first.inner_text().strip() != "", tag + ": each change has a reason")
    bad = controls(pg, ".tb-seg button,.tb-bar button,.tb-bar select,.tb-bar input,.pills button,.tabs button"); check(not bad, tag + ": no white or browser-default controls %s" % bad[:4])
    check(overflow(pg) <= 1, tag + ": no horizontal overflow (%s px)" % overflow(pg))
    shot("1-upcoming"); pg.locator("#tb-chg").scroll_into_view_if_needed(); pg.evaluate("window.scrollBy(0,-90)"); pg.wait_for_timeout(200); pg.screenshot(path="%s/board-%s-3-changes-open.png" % (OUT, tag))
    pg.locator("#tb-removed > summary").click(); pg.wait_for_timeout(200); pg.locator("#tb-removed").scroll_into_view_if_needed(); pg.screenshot(path="%s/board-%s-3b-removed-open.png" % (OUT, tag)); pg.locator("#tb-removed > summary").click()
    pg.locator("#tb-chg > summary").click()
    # --- filters
    n0 = pg.locator("#gms [data-tb-game]").count()
    pg.select_option("#comp", index=2); pg.wait_for_timeout(300); n1 = pg.locator("#gms [data-tb-game]").count()
    check(0 < n1 < n0, tag + ": competition filter narrows the matches (%d -> %d)" % (n0, n1))
    check(pg.locator("#frst").is_visible(), tag + ": Reset appears once a filter is on")
    pg.fill("#fq", "zzzz"); pg.wait_for_timeout(500); check(pg.locator("#gms [data-tb-game]").count() == 0 and "fit these filters" in pg.inner_text("#v"), tag + ": team search with no hit shows a clear empty message")
    pg.click("#frst"); pg.wait_for_timeout(300); check(pg.locator("#gms [data-tb-game]").count() == n0 and pg.input_value("#fq") == "", tag + ": Reset restores everything (%d matches)" % n0)
    pg.fill("#fq", "bayern" if False else "lyon"); pg.wait_for_timeout(500)
    pg.fill("#fq", ""); pg.wait_for_timeout(300)
    pg.click("#fhl"); pg.wait_for_timeout(300); nh = pg.locator("#gms [data-tb-game]").count(); check(pg.locator("#fhl").get_attribute("aria-pressed") == "true" and nh <= n0, tag + ": Highlighted-only pill works (%d matches)" % nh); pg.click("#frst")
    # --- date selector + pills
    ds = pg.locator("#dsel option").all_inner_texts(); check(len(ds) >= 3, tag + ": date selector lists upcoming dates %s" % ds[:3])
    pg.locator("#pills button", has_text="Later").click(); pg.wait_for_timeout(500); check(pg.locator("#gms .tb-dh").count() >= 2, tag + ": Later groups matches under several date headers (%d)" % pg.locator("#gms .tb-dh").count()); shot("2-upcoming-later")
    # --- market + player table open profile
    pg.locator("#pills button").nth(1).click(); pg.wait_for_timeout(500)
    # --- Live & Results
    pg.click("[data-tb-board=live]"); pg.wait_for_selector("#v .frz table", timeout=20000); pg.wait_for_timeout(800)
    txt = pg.inner_text("#gms"); check(re.search(r"Live", txt) and re.search(r"FT", txt) and "Graded" in txt, tag + ": Live & Results shows Live, FT and Graded badges")
    check(pg.locator("#fstat button").count() == 4, tag + ": Live / Final / Graded status pills")
    check(pg.locator("#pills button").all_inner_texts()[0].startswith("Today") and "Yesterday" in pg.inner_text("#pills"), tag + ": Live & Results has Today / Yesterday / Earlier pills")
    check(pg.locator("details.res").count() == 1 and pg.locator("details.res").get_attribute("open") is None and pg.evaluate("document.getElementById('res').getBoundingClientRect().top>document.getElementById('v').getBoundingClientRect().top"), tag + ": Results collapsed at the bottom")
    check(overflow(pg) <= 1, tag + ": Live & Results has no horizontal overflow (%s px)" % overflow(pg)); shot("4-live-results")
    pg.click("#fstat [data-tb-status=graded]"); pg.wait_for_timeout(400); gt = pg.locator("#gms .tb-gm").all_inner_texts(); check(len(gt) >= 1 and all("Graded" in t for t in gt), tag + ": Graded filter keeps only graded matches (%d)" % len(gt)); shot("4b-live-graded")
    pg.click("#fstat [data-tb-status=live]"); pg.wait_for_timeout(400); lt = pg.locator("#gms .tb-gm").all_inner_texts(); check(len(lt) >= 1 and all("Live" in t for t in lt), tag + ": Live filter keeps only live matches (%d)" % len(lt))
    pg.click("#fstat [data-tb-status=all]")
    pg.select_option("#dsel", index=2); pg.wait_for_timeout(2500); check(pg.locator("#gms .tb-dh").count() >= 1 and "Today" not in pg.locator("#gms .tb-dh").first.inner_text(), tag + ": date selector opens an earlier day")
    pg.locator("#pills button").nth(0).click(); pg.wait_for_timeout(800)
    # --- filters persist across boards
    pg.select_option("#comp", index=1); lg = pg.input_value("#comp"); pg.click("[data-tb-board=up]"); pg.wait_for_timeout(600)
    check(pg.input_value("#comp") == lg or lg not in pg.locator("#comp option").evaluate_all("o=>o.map(x=>x.value)"), tag + ": competition filter carries over to the other board"); pg.click("#frst")
    # --- profile open (existing Soccer Hub modal)
    pg.click("[data-tb-board=live]"); pg.wait_for_selector("#v [data-tb-player]", timeout=20000)
    nm = pg.locator("#v [data-tb-player]").first.inner_text(); pg.locator("#v [data-tb-player]").first.click(); pg.wait_for_timeout(6000)
    fr = pg.frame_locator("#tb-emb iframe"); t = fr.locator("#sl-modal-root .sl-m-title").inner_text(); check(nm.split()[0] in t or t.strip() != "", tag + ": player name opens the Soccer Hub profile (%s)" % t)
    check(fr.locator("#sl-modal-root").inner_text().count("SEASON") >= 1 or "syncing" in fr.locator("#sl-modal-root").inner_text(), tag + ": profile shows its data")
    check(fr.locator("#sl-modal-root [data-soc-close]").count() >= 1, tag + ": profile has its close button")
    pg.screenshot(path="%s/board-%s-6-profile-open.png" % (OUT, tag))
    fr.locator("[data-soc-close]").first.click(); pg.wait_for_timeout(800); check(pg.locator("#tb-emb.open").count() == 0, tag + ": closing the profile returns to the board")
    # --- game open
    pg.locator("#gms [data-tb-game]").first.click(); pg.wait_for_timeout(500); check(pg.locator("#tb-gp-bg.open .tb-gp").count() == 1, tag + ": match bubble opens the match detail"); pg.screenshot(path="%s/board-%s-5-game-open.png" % (OUT, tag))
    if pg.locator("#tb-gp-bg [data-tb-player]").count(): 
        pg.locator("#tb-gp-bg [data-tb-player]").first.click(); pg.wait_for_timeout(5000); check(pg.frame_locator("#tb-emb iframe").locator("#sl-modal-root .sl-m-title").count() == 1, tag + ": player names inside the match detail open the profile"); pg.frame_locator("#tb-emb iframe").locator("[data-soc-close]").first.click(); pg.wait_for_timeout(600)
    pg.locator("[data-tb-full]").click(); pg.wait_for_timeout(8000); ok = pg.frame_locator("#tb-emb iframe").locator("#sl-modal-root .sl-m-title").count() == 1
    check(ok, tag + ": 'Open full match view' shows the hub's match view"); pg.screenshot(path="%s/board-%s-7-fullmatch.png" % (OUT, tag))
    pg.frame_locator("#tb-emb iframe").locator("[data-soc-close]").first.click(); pg.wait_for_timeout(600)
    pg.click("[data-tb-gclose]") if pg.locator("[data-tb-gclose]").count() else None
    check(not errs, tag + ": no page errors / console errors %s" % errs[:3]); b.close(); URLS.update(pg.urls); return errs

def run_hub(p, tag, vp):
    b, pg, errs = open_page(p, URL, "index.html", vp); pg.wait_for_selector("#tbh-gms [data-tb-game]", timeout=30000); pg.wait_for_timeout(1500)
    r = pg.evaluate("(()=>{const up=ALL.filter(g=>g.st.board=='up').map(g=>g.id),lv=ALL.filter(g=>g.st.board=='live').map(g=>g.id);return {up:up.length,lv:lv.length,both:up.filter(x=>lv.includes(x)).length,all:ALL.length}})()") if False else None
    check(pg.locator("#tbh-seg button.on").inner_text().startswith("Upcoming"), tag + ": hub opens on Upcoming")
    check(pg.locator("#tbh-gms .tb-dh").count() >= 1, tag + ": hub: date headers")
    bad = controls(pg, "#tbh .tb-seg button,#tbh .tb-bar button,#tbh .tb-bar select,#tbh .tb-bar input,#tbh .pills button"); check(not bad, tag + ": hub: no white or browser-default controls %s" % bad[:4])
    check(overflow(pg) <= 1, tag + ": hub: no horizontal overflow (%s px)" % overflow(pg))
    pg.locator("#tbh").scroll_into_view_if_needed(); pg.screenshot(path="%s/hub-%s-1-upcoming.png" % (OUT, tag))
    pg.locator("#tb-chg > summary").click(); pg.wait_for_selector("#tb-chg .tb-ci", timeout=40000); pg.wait_for_timeout(500); check(pg.locator("#tb-chg .tb-ci").count() >= 1, tag + ": hub: changes panel loads on open")
    pg.locator("#tbh").scroll_into_view_if_needed(); pg.screenshot(path="%s/hub-%s-3-changes-open.png" % (OUT, tag)); pg.locator("#tb-chg > summary").click()
    pg.locator("#tbh-pills button", has_text="Later").click(); pg.wait_for_timeout(400); check(pg.locator("#tbh-gms .tb-dh").count() >= 2, tag + ": hub: Later groups several dates"); pg.locator("#tbh-pills button").first.click()
    pg.click("[data-tbh-board=live]"); pg.wait_for_timeout(1000); txt = pg.inner_text("#tbh-gms"); check("Live" in txt and "FT" in txt, tag + ": hub: Live & Results shows Live and FT badges (%s)" % txt[:80].replace("\n", " "))
    check(pg.locator("#tbh-stat button").count() == 4, tag + ": hub: status pills")
    pg.locator("#tbh").scroll_into_view_if_needed(); pg.screenshot(path="%s/hub-%s-4-live-results.png" % (OUT, tag))
    pg.select_option("#tbh-comp", index=1); pg.wait_for_timeout(300); check(pg.locator("#tbh-rst").is_visible(), tag + ": hub: Reset shows"); pg.click("#tbh-rst"); pg.wait_for_timeout(300)
    pg.locator("#tbh-gms [data-tb-game]").first.click(); pg.wait_for_selector("#sl-modal-root.open .sl-modal", timeout=8000); pg.wait_for_timeout(500)
    check(pg.locator("#sl-modal-root .tb-kp .tb-bd").count() == 1, tag + ": hub: match bubble opens the hub's match view with its status"); pg.screenshot(path="%s/hub-%s-5-game-open.png" % (OUT, tag))
    if pg.locator("#sl-modal-root [data-soc-player]").count():
        pg.locator("#sl-modal-root [data-soc-player]").first.click(); pg.wait_for_timeout(600); check("SEASON" in pg.inner_text("#sl-modal-root") or "syncing" in pg.inner_text("#sl-modal-root"), tag + ": hub: player name opens the profile"); pg.screenshot(path="%s/hub-%s-6-profile-open.png" % (OUT, tag))
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    check(not errs, tag + ": hub: no page errors / console errors %s" % errs[:3]); b.close(); URLS.update(pg.urls); return errs

BASEURLS = set()
with sync_playwright() as p:
    new = {}
    for tag, vp in (("1280", {"width": 1280, "height": 900}), ("390", {"width": 390, "height": 844})):
        new[("board", tag)] = run_board(p, tag, vp); new[("hub", tag)] = run_hub(p, tag, vp)
    if BASE:   # console errors that already exist on the unchanged pages (local-only: the site's own analytics call is cross-origin here)
        for page, nm in (("matchup-board.html", "board"), ("index.html", "hub")):
            b, pg, base_errs = open_page(p, BASE, page, {"width": 1280, "height": 900}); pg.wait_for_timeout(6000); b.close(); BASEURLS.update(u.replace(BASE, URL) for u in pg.urls)
            print("unchanged %s: %d page errors, %d failing local URLs" % (nm, len(base_errs), len(pg.urls)))
        newu = {u for u in URLS if u not in BASEURLS and "api.sportslabshq.com" not in u and "espn.com" not in u}
        check(not newu, "no failing request that the unchanged pages do not also have %s" % sorted(newu)[:4])
print("\n%d failure(s)" % len(fails)); sys.exit(1 if fails else 0)
