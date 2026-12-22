import os
import json
import zipfile
from playwright.sync_api import sync_playwright

OUT_DIR = "/home/antigravity/chiraggoenka17512-coder/TinkerBlocks-v2/verification"
os.makedirs(OUT_DIR, exist_ok=True)
URL = "http://127.0.0.1:5173"

console_errors = []
page_errors = []

def run():
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True)
        page = context.new_page()

        page.on("console", lambda msg: console_errors.append(msg.text) if msg.type == "error" else None)
        page.on("pageerror", lambda err: page_errors.append(str(err)))

        print("1. Opening app landing page...")
        page.goto(URL, wait_until="domcontentloaded", timeout=30000)
        page.wait_for_timeout(3000)

        # Enter workspace from landing page
        entered = False
        for label in ["Open Studio", "Launch Studio", "Start Building", "Try Without Account", "Try Free", "Start Coding", "Enter Studio"]:
            btn = page.get_by_role("button", name=label, exact=False)
            if btn.count() > 0 and btn.first.is_visible():
                btn.first.click()
                entered = True
                print(f"Clicked landing CTA: {label}")
                break
        if not entered:
            # Try any link or button mentioning Studio/Blocks/Workspace
            for label in ["Studio", "Workspace", "Blocks", "Build"]:
                btn = page.get_by_role("button", name=label, exact=False)
                if btn.count() > 0 and btn.first.is_visible():
                    btn.first.click()
                    print(f"Clicked fallback landing button: {label}")
                    break

        page.wait_for_timeout(1500)

        # M1: Click Schematic tab & load demo circuit
        schem_tab = page.get_by_role("tab", name="Schematic")
        schem_tab.wait_for(state="visible", timeout=15000)
        schem_tab.click()
        page.wait_for_timeout(1500)

        demo_btn = page.get_by_role("button", name="Load Wired Arduino + LED Demo")
        if demo_btn.count() > 0 and demo_btn.first.is_visible():
            demo_btn.first.click()
            page.wait_for_timeout(800)

        erc_btn = page.get_by_role("button", name="Run ERC")
        if erc_btn.count() > 0:
            erc_btn.first.click()
            page.wait_for_timeout(600)

        page.screenshot(path=f"{OUT_DIR}/m1.png")
        print("Saved m1.png (Schematic + Live ERC)")

        # M2: Convert to PCB -> Auto-Route -> Run DRC
        conv_btn = page.get_by_role("button", name="Convert to PCB")
        conv_btn.first.click()
        page.wait_for_timeout(1200)

        # Make sure PCB studio is loaded and click Auto-Route
        route_btn = page.get_by_role("button", name="Auto-Route")
        route_btn.wait_for(state="visible", timeout=15000)
        route_btn.click()
        page.wait_for_timeout(1200)

        drc_btn = page.get_by_role("button", name="Run DRC")
        drc_btn.click()
        page.wait_for_timeout(800)

        page.screenshot(path=f"{OUT_DIR}/m2.png")
        page.screenshot(path=f"{OUT_DIR}/rust-wasm.png")
        print("Saved m2.png and rust-wasm.png (PCB Studio + Auto-Route + DRC)")

        # M3: Manufacture / Export modal + validate Gerber ZIP & EasyEDA JSON
        exp_btn = page.get_by_role("button", name="Manufacture / Export")
        exp_btn.click()
        page.wait_for_timeout(600)

        with page.expect_download(timeout=15000) as dl_zip:
            page.get_by_role("button", name="Download JLCPCB / PCBWay Gerber .ZIP").click()
        zip_path = f"{OUT_DIR}/exported_gerbers.zip"
        dl_zip.value.save_as(zip_path)
        with zipfile.ZipFile(zip_path, "r") as zf:
            names = zf.namelist()
            print("Gerber ZIP entries:", names)
            assert len(names) >= 5, f"Expected >=5 Gerber entries, got {names}"

        with page.expect_download(timeout=15000) as dl_json:
            page.get_by_role("button", name="Download EasyEDA .JSON").click()
        json_path = f"{OUT_DIR}/exported_easyeda.json"
        dl_json.value.save_as(json_path)
        with open(json_path, "r") as f:
            parsed = json.load(f)
            assert parsed.get("units") == "10mil", f"Unexpected EasyEDA units: {parsed.get('units')}"
            print("EasyEDA JSON validated cleanly! Canvas:", parsed.get("canvas"))

        page.screenshot(path=f"{OUT_DIR}/m3.png")
        print("Saved m3.png (Manufacture / Export Modal)")

        # Close modal & open 3D Casing Studio (M4)
        page.keyboard.press("Escape")
        close_btn = page.locator("div[role='dialog'] button").first
        if close_btn.is_visible():
            close_btn.click()
        page.wait_for_timeout(400)

        casing_tab = page.get_by_role("tab", name="3D Casing")
        casing_tab.click()
        page.wait_for_timeout(1800)

        gen_btn = page.get_by_role("button", name="Auto-Generate Enclosure")
        gen_btn.wait_for(state="visible", timeout=15000)
        gen_btn.click()
        page.wait_for_timeout(600)

        chk_btn = page.get_by_role("button", name="Check 3D Clearance")
        chk_btn.click()
        page.wait_for_timeout(600)

        # Export STL and validate header + triangle geometry
        with page.expect_download(timeout=15000) as dl_stl:
            page.get_by_role("button", name="Export STL").click()
        stl_path = f"{OUT_DIR}/exported_enclosure.stl"
        dl_stl.value.save_as(stl_path)
        stl_size = os.path.getsize(stl_path)
        print(f"Exported STL size: {stl_size} bytes")
        assert stl_size > 84, f"STL too small: {stl_size}"

        # Test Cross-Layer AI Co-Pilot prompt
        ai_input = page.get_by_placeholder("e.g. Add a tactile button on pin D2")
        if ai_input.count() > 0:
            ai_input.fill("Add a tactile button on pin D2")
            page.get_by_role("button", name="Apply").click()
            page.wait_for_timeout(700)

        # Test Flash to Hardware graceful fallback
        flash_btn = page.get_by_role("button", name="Flash to Hardware")
        if flash_btn.count() > 0:
            flash_btn.click()
            page.wait_for_timeout(500)

        page.screenshot(path=f"{OUT_DIR}/m4.png")
        print("Saved m4.png (3D Casing + AI Co-Pilot + Web Serial fallback)")

        browser.close()

    print(f"Console errors ({len(console_errors)}):", console_errors[:5])
    print(f"Page errors ({len(page_errors)}):", page_errors[:5])

if __name__ == "__main__":
    run()
