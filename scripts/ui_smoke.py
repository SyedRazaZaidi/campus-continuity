"""Exercise the local app in Chromium. Run with the optional Playwright package."""
from os import environ
from shutil import which
from playwright.sync_api import sync_playwright, expect

URL = environ.get("CAMPUS_TEST_URL", "http://127.0.0.1:3000").rstrip("/")
expect.set_options(timeout=30000)


def run():
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(
            executable_path=environ.get("CHROMIUM_PATH") or which("chromium"),
            args=["--enable-unsafe-swiftshader", "--disable-gpu-compositing"],
        )
        page = browser.new_page(viewport={"width": 1366, "height": 720})
        errors = []
        page.on("pageerror", lambda exc: errors.append(str(exc)))

        def button(name):
            return page.get_by_role("button", name=name, exact=True)

        page.goto(URL)
        button("Start guided demo").click()
        expect(page.locator(".scene-ready.in-player")).to_be_visible()
        expect(page.locator(".map-labels button")).to_have_count(7)
        button("Expand map").click()
        expect(button("Close expanded map")).to_be_visible()
        expect(page.locator(".player-header")).to_be_hidden()
        bounds = page.locator(".twin-stage").bounding_box()
        assert bounds["width"] >= 1350 and bounds["height"] > 650, bounds
        page.keyboard.press("Escape")
        expect(page.locator(".player-header")).to_be_visible()
        button("Focus view").click()
        button("Play all").click()
        expect(page.locator(".flow-packet")).to_have_count(9)
        button("Pause").click()
        page.locator('[data-node="access"]').click()
        expect(page.locator(".signal-role")).to_contain_text("step-free")
        button("Close role").click()
        page.keyboard.press("ArrowRight")
        expect(page.locator(".signal-detail")).to_contain_text("Facilities")
        expect(page.locator(".flow-packet")).to_have_count(1)
        page.keyboard.press("Escape")
        expect(button("Focus view")).to_be_visible()
        button("Next: Lift outage").click()
        button("Campus map").click()
        button("Step-free access").click()
        page.locator(".twin-marker").filter(has_text="Meridian").click()
        expect(page.locator(".atlas-room")).to_contain_text("No step-free route")
        button("Zoom to room").click()
        button("Show campus").click()
        button("Next: Revision").click()
        button("Next: Result").click()
        button("See room assignments").click()
        for room, seats in [("Cedar Hall", "70"), ("Grove Hall", "50")]:
            meter = page.get_by_role("meter", name=room + " seating at 10:30")
            expect(meter).to_have_attribute("aria-valuenow", seats)
        print("Guided replay, network, map and final plan passed.", flush=True)

        nav = page.get_by_role("navigation", name="Main navigation")
        nav.get_by_role("link", name="Scenarios").click()
        page.locator(".case-card").filter(has_text="Infrastructure cascade").click()
        page.get_by_text("Advanced settings", exact=True).click()
        page.get_by_label("Reasoning method").select_option("tot")
        page.get_by_label("Execution engine").select_option("rules")
        button("Continue to simulation").click()
        button("Run simulation").click()
        button("See result").click()
        expect(page.get_by_text("80 of 80", exact=True)).to_be_visible()
        nav.get_by_role("link", name="Analytics").click()
        expect(page.locator(".analytics-kpis")).to_contain_text("216")
        nav.get_by_role("link", name="Experiment Lab").click()
        button("Load recorded example").click()
        button("A/B difference").click()
        expect(page.locator(".twin-marker").filter(has_text="+46")).to_have_count(1)
        print("New rule run, analytics and paired experiment passed.", flush=True)
        page.set_viewport_size({"width": 390, "height": 840})
        for route in ("", "incidents", "operations", "agents", "experiments", "analytics", "runs", "protocols"):
            page.goto(f"{URL}/{route}")
            page.get_by_role("heading", level=1).wait_for()
            assert page.evaluate("document.documentElement.scrollWidth === innerWidth"), route
        assert not errors, errors
        browser.close()
        print("Eight mobile routes passed.")


if __name__ == "__main__":
    run()
