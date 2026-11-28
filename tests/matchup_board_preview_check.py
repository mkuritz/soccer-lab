"""Browser check + screenshots for the Soccer Hub Matchup Board history preview (local only).
Usage: MB_URL=http://127.0.0.1:8765/matchup-board.html MB_SHOTS=/path/to/dir python3 tests/matchup_board_preview_check.py
Needs playwright + a chrome binary (CHROME=/usr/bin/google-chrome). The page reads the board/history from /bl/data and fixtures from /data when served on localhost."""
import os, sys, re
from playwright.sync_api import sync_playwright
URL = os.environ.get("MB_URL", "http://127.0.0.1:8765/matchup-board.html"); OUT = os.environ.get("MB_SHOTS", "/tmp/mbshots"); os.makedirs(OUT, exist_ok=True)
fails = []
def check(ok, msg):
    print(("ok   - " if ok else "FAIL - ") + msg); (fails.append(msg) if not ok else None)

def run(p, name, ctx_args):
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"]); ctx = b.new_context(**ctx_args); pg = ctx.new_page()
    errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(URL, wait_until="load"); pg.wait_for_selector("#v table, #v .note1, #v .mut", timeout=20000); pg.wait_for_timeout(1500)
    txt = lambda: pg.inner_text("#v")
    # --- Today (default): started matches stay visible, frozen, with status + hit/miss badges; one empty message at most
    check(txt().count("No upcoming") + txt().count("No matches") <= 1, name + ": empty message is never doubled")
    check(pg.locator("#v .strip .mt").count() >= 1, name + ": match status strip shown for today")
    check(pg.locator("#v .frz table.ft").count() == 2, name + ": frozen Best + Worst tables for started matches")
    check(pg.locator("#v .frz .bd.hit, #v .frz .bd.miss").count() >= 1, name + ": hit/miss badges on finished matches")
    check(pg.locator("#v .bd.live, #v .bd.ft").count() >= 1, name + ": Live/FT badges")
    check("frozen at kickoff" in txt(), name + ": grades labelled frozen")
    pg.screenshot(path="%s/%s-today.png" % (OUT, name), full_page=True)
    # --- Results section: one collapsible, counter per grade
    check(pg.locator("details.res").count() == 1, name + ": exactly one collapsible results section")
    check(pg.locator("details.res").get_attribute("open") is None, name + ": results collapsed by default")
    pg.click("details.res > summary"); pg.wait_for_timeout(200)
    check(pg.locator("details.res .rc").count() == 12, name + ": 12 grade counters")
    check(pg.locator("details.res .rc .wl").first.inner_text().strip() != "", name + ": counter shows hits-misses")
    pg.click("details.res >> text=All saved days"); pg.wait_for_timeout(100)
    pg.mouse.move(0, 0); pg.wait_for_timeout(500)   # let sl.css button transitions settle before shooting
    pg.locator("details.res").scroll_into_view_if_needed(); pg.screenshot(path="%s/%s-today-results-open.png" % (OUT, name), full_page=True)
    pg.locator("details.res").screenshot(path="%s/%s-results-section.png" % (OUT, name))
    pg.click("details.res >> text=This day"); pg.wait_for_timeout(100)
    check(pg.locator("details.res .sc button.on").inner_text() == "This day", name + ": This-day scope toggle works and keeps the section open")
    check(pg.locator("details.res").get_attribute("open") is not None, name + ": results stay open across redraws")
    # --- Past day tab
    past = [t for t in pg.locator("#days button.past").all()]
    check(len(past) >= 1, name + ": past-day tab exists")
    if past:
        past[0].click(); pg.wait_for_selector("#v table.ft", timeout=10000); pg.wait_for_timeout(300)
        check("No upcoming" not in txt(), name + ": past day shows no 'upcoming' message")
        check(pg.locator("#v .frz .bd.hit, #v .frz .bd.miss").count() >= 1, name + ": past day rows carry hit/miss")
        check(pg.locator("#v .bd.live").count() == 0, name + ": past day has nothing live")
        pg.mouse.move(0, 0); pg.wait_for_timeout(500); pg.screenshot(path="%s/%s-pastday.png" % (OUT, name), full_page=True)
    # --- no horizontal page overflow on mobile (tables scroll inside .wrap)
    ow = pg.evaluate("document.documentElement.scrollWidth - window.innerWidth"); check(ow <= 2 or name == "desktop", name + ": no page-level horizontal overflow (%dpx)" % ow)
    check(not errs, name + ": no page errors %s" % errs[:2]); b.close()

with sync_playwright() as p:
    run(p, "desktop", dict(viewport={"width": 1366, "height": 900}))
    run(p, "mobile", dict(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, user_agent="Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148"))
def empty_state(p):
    # history not published yet (404): page must still work and show the empty message exactly ONCE (was twice before)
    b = p.chromium.launch(executable_path=os.environ.get("CHROME", "/usr/bin/google-chrome"), args=["--no-sandbox"]); pg = b.new_page(viewport={"width": 1100, "height": 800})
    pg.route("**/soccer_matchup_history/**", lambda r: r.fulfill(status=404, body="nope"))
    pg.goto(URL, wait_until="load"); pg.wait_for_selector("#v table", timeout=20000)
    pg.evaluate("day = today; draw()"); pg.wait_for_timeout(200); t = pg.inner_text("#v")
    check(t.count("No upcoming or started matches for this day") == 1, "no-history: empty message appears exactly once")
    check(pg.locator("details.res").count() == 1 and "no graded results saved yet" in pg.inner_text("details.res"), "no-history: results section degrades gracefully")
    b.close()

with sync_playwright() as p:
    empty_state(p)
print("FAILED: %d" % len(fails) if fails else "ALL CHECKS PASSED"); sys.exit(1 if fails else 0)
