"""Cross-repo Chromium smoke test. Run with sibling mcretro.net and EK-1 checkouts."""
import json
import os
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect

su = Path(__file__).resolve().parents[1]
ek = su.parent / 'EK-1'
site = su.parent / 'mcretro.net'
sb = site / 'projects/sb-1'


class Handler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def recording(route):
    # Keep the production URL allowlist intact and serve only the four demo clips.
    name = urlparse(route.request.url).path.rsplit('/', 1)[-1]
    root = site / 'chirp/soundborb'
    if name in ('clips.json', 'tags.json'):
        path = root / name
    else:
        assert name in [f'beep-boop-00{i}.mp3' for i in range(1, 5)]
        path = root / 'audio' / name
    route.fulfill(path=path, headers={'Access-Control-Allow-Origin': '*'})


def run(browser, base, width):
    context = browser.new_context(viewport={'width': width, 'height': 812}, has_touch=width<500)
    context.route('https://mcretro.net/**', recording)
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    status = page.locator('#mms [role=status]')

    def click(label):
        before = urlparse(page.url).path
        if label in ('Try a Bird Jam','Export project'):
            page.locator('#mms button').filter(has_text=label).first.click()
        else:
            page.locator('#mms [title*="'+label+'"]').first.click()
        if label not in ("Play / Stop","Bird Keyboard","Export project"):
            page.wait_for_url(lambda url: urlparse(url).path != before)
        expect(page.locator('#mms:not([inert])')).to_be_visible()
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth+1')

    page.goto(base+'/projects/sb-1/')
    expect(page.locator('#sb-pads .sb-pad')).to_have_count(12)
    expect(page.locator('#sb-volume')).to_have_value('100')
    page.click('#mms .memory')
    click('Try a Bird Jam')
    expect(status).to_contain_text('Press Play')
    expect(page.locator('#master')).to_have_value('100')
    expect(page.locator('#openBank')).to_be_hidden()
    expect(page.locator('.mms-guide')).to_contain_text('4 pads · 11 hits')
    if width > 820:
        fields = page.locator('.track-controls :is(input,select):visible').evaluate_all(
            'els => els.map(e => e.getBoundingClientRect().bottom)')
        assert max(fields)-min(fields)<1, fields
        guide = page.locator('.mms-guide button').bounding_box()
        memory = page.locator('#open').bounding_box()
        assert abs(guide['y'] - memory['y']) < 1, (guide, memory)
        assert abs(guide['height'] - memory['height']) < 1, (guide, memory)
    page.fill('#tempo', '116')
    page.locator('#tempo').blur()
    if width < 500:
        assert page.locator('#matrix').bounding_box()['y'] < 550
    page.locator('.mms-guide button').click()
    page.wait_for_url('**/projects/ek-1/**')
    expect(page.locator('#mms:not([inert])')).to_be_visible()
    assert page.locator('#keys').bounding_box()['y'] < 700
    expect(page.locator('#volume')).to_have_value('100')
    expect(page.locator('#backingVolume')).to_have_value('100')
    page.locator('#volume').evaluate("e=>{e.value=61;e.dispatchEvent(new Event('input',{bubbles:true}))}")
    click('Play / Stop')
    expect(page.locator('#mms .extras button').first).to_contain_text('Stop beat')
    expect(status).to_contain_text('Playing backing')
    page.wait_for_function("EK1.state.transport==='midi' && EK1.state.midiNotes===11 && EK1.outputPeak()>0.00001")
    click('Bird Keyboard')
    assert page.evaluate("EK1.state.engine==='soundfont' && EK1.state.transport==='midi'")
    click('Choose Sounds')
    page.locator('#sb-pads .sb-pad').nth(0).click()
    page.locator('#sb-clips [data-id="beep-boop-001"]').click()
    page.click('#sb-assign')
    # The guide and nameplate must commit to the same local project.
    page.locator('.mms-guide button').click()
    page.wait_for_url('**/projects/su-1/**')
    expect(page.locator('#mms:not([inert])')).to_be_visible()
    expect(page.locator('#trackName')).to_have_value('#001 Beep Boop')
    expect(page.locator('#tempo')).to_have_value('116')
    assert len(page.evaluate('StepUpDiagnostics.audibleTracks')) == 4
    click('Edit Sounds')
    expect(page.locator('#sb-pads .sb-pad').first).to_have_attribute('data-clip-id','beep-boop-001')
    click('Play on Keyboard')
    expect(page.locator('#volume')).to_have_value('61')
    click('Bird Keyboard')
    page.wait_for_function("EK1.state.soundfont && EK1.state.engine==='soundfont'")
    assert page.evaluate("EK1.state.engine==='soundfont'")
    click('Edit Beat')
    page.click('#mms .memory')
    with page.expect_download() as download:
        click('Export project')
    path = download.value.path()
    project = json.loads(path.read_text())
    assert len(project['pattern']['tracks'][0]['events']) == 4
    original = page.url
    page.locator('#mms input[type=file]').set_input_files(path)
    page.wait_for_url(lambda url: url != original)
    expect(status).to_contain_text('Press Play')
    expect(page.locator('#tempo')).to_have_value('116')
    stale = context.new_page()
    stale.goto(page.url)
    expect(stale.locator('#mms [role=status]')).to_contain_text('Press Play')
    page.fill('#tempo','117')
    page.locator('#tempo').blur()
    expect(page.locator('#mms .message')).to_have_text('Saved locally')
    stale.fill('#tempo','118')
    stale.locator('#tempo').blur()
    expect(stale.locator('#mms [role=status]')).to_contain_text('another tab')
    stale.close()
    page.reload()
    expect(page.locator('#tempo')).to_have_value('117')
    # Example adds to a live bank, without losing the kit or duplicating hits.
    page.click('#example')
    expect(page.locator('#status')).to_contain_text('applied to your samples')
    expect(page.locator('#tempo')).to_have_value('117')
    hits = page.locator('.step[aria-pressed=true]')
    count = hits.count()
    assert count > 11
    page.click('#example')
    expect(hits).to_have_count(count)
    page.click('#mms .memory')
    with page.expect_download() as download:
        click('Export project')
    updated = json.loads(download.value.path().read_text())
    for old, new in zip(project['pattern']['tracks'], updated['pattern']['tracks'], strict=True):
        assert all(event in new['events'] for event in old['events'])
        assert {**new, 'events': old['events']} == old
        if old['type'] == 'midi':
            assert old == new
    page.keyboard.press('Escape')
    click('Edit Sounds')
    expect(page.locator('#sb-pads .sb-pad:disabled')).to_have_count(0)
    expect(page.locator('#sb-bank-note')).not_to_contain_text('Only 4')
    expect(page.locator('.quick-start li')).to_have_count(3)

    # A standalone MIDI demo still owns its eight rows on return to SB-1.
    page.goto(base+'/projects/su-1/')
    page.click('#example')
    expect(hits).to_have_count(31)
    click('Edit Sounds')
    expect(page.locator('#sb-pads .sb-pad:disabled')).to_have_count(8)
    expect(page.locator('#sb-target option:disabled')).to_have_count(8)
    expect(page.locator('#sb-target')).to_have_value('8')
    page.click('#sb-randomise')
    expect(page.locator('#sb-bank-note')).to_contain_text('8 pads are reserved')
    expect(page.locator('#sb-pads [data-clip-id]')).to_have_count(4)
    page.select_option('#sb-target', '11')
    page.click('#sb-assign')
    expect(page.locator('#sb-target')).to_have_value('8')
    for directory in (su, ek):
        page.goto(base+'/'+directory.name+'/index.html')
        assert not page.locator('#mms').count()
        assert page.evaluate('!!(window.StepUpDiagnostics || window.EK1)')
    assert not errors, errors
    context.close()
    print('PASS six handoffs, backing, pad swap, portable project, conflict and standalone',width)


with TemporaryDirectory() as folder, sync_playwright() as pw:
    root = Path(folder)
    dest = root / 'projects/sb-1'
    dest.mkdir(parents=True)
    for path in sb.iterdir():
        if path.suffix in ('.css','.js','.html'):
            (dest/path.name).symlink_to(path)
    for name in ('studio.css','studio.js'):
        assert (su/name).read_bytes()==(ek/name).read_bytes()==(sb/name).read_bytes()
    for directory in (su,ek):
        (root/directory.name).symlink_to(directory)
    (root/'chirp').symlink_to(site/'chirp')
    (root/'projects/su-1').symlink_to(su)
    (root/'projects/ek-1').symlink_to(ek)
    with ThreadingHTTPServer(('127.0.0.1',0),partial(Handler,directory=folder)) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        browser = pw.chromium.launch(executable_path=os.getenv('CHROMIUM'))
        for width in (375,1280):
            run(browser,'http://127.0.0.1:'+str(server.server_port),width)
        browser.close()
        server.shutdown()
